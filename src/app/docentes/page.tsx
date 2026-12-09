'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Award,
  BookOpen,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  DollarSign,
  Download,
  ExternalLink,
  FileSearch,
  GitBranch,
  Handshake,
  Languages,
  Library,
  MapPin,
  Presentation,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { OFFICIAL_UNISIMON_FACULTIES } from '@/lib/unisimonFaculties';
import { useAuth } from '@/contexts/AuthContext';
import type {
  AffiliationAnchorKind,
  AffiliationPurityTier,
  DocenteAffiliationPurity,
} from '@/lib/docentesRelationalEngine';
import { readInstantClientCache, writeInstantClientCache } from '@/lib/clientFastCache';
import { readInitialUrlParam, syncParamsToUrl } from '@/lib/useUrlSyncedState';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';
import {
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  Label,
  METRIK_CHART_AXIS_TICK,
  METRIK_CHART_COLORS,
  METRIK_CHART_TOOLTIP_STYLE,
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tabs,
  TabsContent,
  TabsTrigger,
  cn,
  toast,
  type MetrikBadgeTone,
  type MetrikChipFilterItem,
  type MetrikCrossFilterRow,
  type MetrikKpiItem,
  type MetrikSegmentItem,
  type MetrikSegmentTone,
} from '@/components/ui/metrik-patterns';

/* ─── Types ──────────────────────────────────────────────────────────────── */

type DocenteTabValue = 'directorio' | 'analitica';
type SheetSectionValue = 'resumen' | 'apc' | 'traducciones' | 'libros' | 'acompanamiento';

const ALLOWED_TABS: readonly DocenteTabValue[] = ['directorio', 'analitica'] as const;

const ALLOWED_SERVICES = [
  'all',
  'con_actividad',
  'con_inversion',
  'apc',
  'traducciones',
  'libros',
  'mentorias',
  'certificados',
  'jornadas',
  'similitud',
  'con_h_index',
] as const;

type ServiceFilterValue = (typeof ALLOWED_SERVICES)[number];

const ALLOWED_PURITY_FILTERS = [
  'all',
  'verificada',
  'con_pendientes',
  'con_grid_dimensions',
  'sin_identificadores',
] as const;

type PurityFilterValue = (typeof ALLOWED_PURITY_FILTERS)[number];

type SortByValue =
  | 'inversion'
  | 'h_index'
  | 'apc'
  | 'libros'
  | 'traducciones'
  | 'citas'
  | 'nombre';

interface DocenteApcItem {
  id: string;
  year?: number | string | null;
  title?: string | null;
  journal?: string | null;
  quartile?: string | null;
  cop?: number | null;
  isProjected?: boolean;
  inScopus?: boolean;
  scopusEid?: string | null;
  citations?: number | null;
  status?: string | null;
}

interface DocenteTranslationItem {
  id: string;
  code?: string | number | null;
  year?: number | string | null;
  service?: string | null;
  title?: string | null;
  journal?: string | null;
  quartile?: string | null;
  words?: number | null;
  usd?: number | null;
  cop?: number | null;
  status?: string | null;
}

interface DocenteBookItem {
  bookId?: string;
  id?: string;
  title?: string | null;
  year?: number | string | null;
  roles?: string[];
  isbn?: string | null;
  bongaUrl?: string | null;
  proRataCostCOP?: number | null;
  totalBookCostCOP?: number | null;
}

interface DocenteArticuloItem {
  id?: string;
  code?: string | null;
  year?: number | string | null;
  title?: string | null;
  journal?: string | null;
  quartile?: string | null;
  stage?: string | null;
}

interface DocenteSimilitudItem {
  id: string;
  year?: number | string | null;
  title?: string | null;
  fileName?: string | null;
  docType?: string | null;
  similarityPct?: number | null;
  aiPct?: number | null;
  status?: string | null;
}

interface DocenteMentoriaItem {
  id: string;
  date?: string | null;
  action?: string | null;
  mentor?: string | null;
}

interface DocenteCertificadoItem {
  id: string;
  code?: string | number | null;
  consecutive?: string | number | null;
  type?: string | null;
  title?: string | null;
  status?: string | null;
  date?: string | null;
  issueDate?: string | null;
}

interface DocenteJornadaItem {
  id?: string;
  editionId?: string | null;
  editionTitle?: string | null;
  year?: number | string | null;
  hours?: number | null;
  certified?: boolean;
}

interface DocenteAuthorMetrics {
  hIndexScopus?: number | null;
  hIndexUnisimon?: number | null;
  i10IndexUnisimon?: number | null;
  scopusDocsTotal?: number | null;
  scopusCitationsTotal?: number | null;
  unisimonDocsTotal?: number | null;
  unisimonCitationsTotal?: number | null;
  citesPerDocUnisimon?: number | null;
  coauthorsCount?: number | null;
  pubRange?: string | null;
  hIndexOpenAlex?: number | null;
  i10IndexOpenAlex?: number | null;
  citedness2yr?: number | null;
}

interface DocenteTotals {
  investmentCOP: number;
  totalInvestmentCOP: number;
  apcCOP: number;
  translationsCOP: number;
  translationsUSD: number;
  booksProRataCOP: number;
  booksTotalObrasCOP: number;
  totalProducts: number;
  scopusIndexedApc: number;
  scopusCitationsApc: number;
  activeModulesCount: number;
}

interface Docente360Record {
  id: string;
  docId?: string | null;
  docIdAlt?: string | null;
  researcherDbId?: string;
  name: string;
  legalName?: string | null;
  email?: string | null;
  faculty: string;
  program?: string | null;
  campus: string;
  groupName?: string | null;
  groupCode?: string | null;
  categoryMinciencias?: string | null;
  orcid?: string | null;
  scopusAuthorId?: string | null;
  scopusAuthorIds?: string[];
  affiliationPurity?: DocenteAffiliationPurity;
  authorMetrics?: DocenteAuthorMetrics;
  apc: {
    count: number;
    paidCOP: number;
    projectedCOP: number;
    totalCOP: number;
    q1: number;
    q2: number;
    scopusCount: number;
    missingAfidCount?: number;
    citations: number;
    items: DocenteApcItem[];
  };
  translations: {
    count: number;
    words: number;
    totalUSD: number;
    totalCOP: number;
    items: DocenteTranslationItem[];
  };
  books: {
    count: number;
    asAuthor: number;
    asEditorCompiler: number;
    proRataCostCOP: number;
    totalObrasCostCOP: number;
    items: DocenteBookItem[];
  };
  articulos: {
    count: number;
    items: DocenteArticuloItem[];
  };
  similitud: {
    count: number;
    avgSimilarityPct: number | null;
    items: DocenteSimilitudItem[];
  };
  mentorias: {
    count: number;
    items: DocenteMentoriaItem[];
  };
  certificados: {
    count: number;
    items: DocenteCertificadoItem[];
  };
  jornadas: {
    count: number;
    certifiedCount: number;
    items: DocenteJornadaItem[];
  };
  totals: DocenteTotals;
}

interface RankedDocenteRow extends Docente360Record {
  rank: number;
  supportTotal: number;
  searchHaystack: string;
}

interface DocentesSummary {
  totalDocentes: number;
  withCedula: number;
  withEmail: number;
  withOrcid: number;
  withScopusAuId: number;
  activeWithServices: number;
  totalInvestmentCOP: number;
  totalApcCOP: number;
  totalTranslationsCOP: number;
  totalTranslationsUSD: number;
  totalBooksProRataCOP: number;
}

interface DocentesMasterData {
  updatedAt?: string;
  source?: string;
  officialFaculties?: readonly string[];
  summary: DocentesSummary;
  docentes: Docente360Record[];
}

interface FacultyAnalyticsRow {
  facultad: string;
  shortLabel: string;
  docentes: number;
  activos: number;
  conInversion: number;
  apcCOP: number;
  tradCOP: number;
  librosCOP: number;
  totalCOP: number;
  apcM: number;
  tradM: number;
  librosM: number;
  totalM: number;
  apcCount: number;
  scopusCount: number;
  tradCount: number;
  librosCount: number;
  avgPerActiveCOP: number;
  sharePct: number;
}

interface CampusAnalyticsRow {
  campus: string;
  docentes: number;
  activos: number;
  totalCOP: number;
  totalM: number;
  apcCount: number;
  librosCount: number;
  sharePct: number;
}

/* ─── Constants & Pure Helpers ───────────────────────────────────────────── */

const OFFICIAL_FACULTIES = OFFICIAL_UNISIMON_FACULTIES;

const FACULTY_SHORT_LABELS: Record<string, string> = {
  'Administración y Negocios': 'Adm. y Negocios',
  'Ciencias Jurídicas y Sociales': 'Jurídicas y Soc.',
  'Ciencias Básicas y Biomédicas': 'Básicas y Biom.',
  'Ciencias de la Salud': 'C. de la Salud',
  'Facultad de Ingenierías': 'Ingenierías',
  'Departamento de Ciencias Sociales y Humanas': 'Soc. y Humanas',
};

const SERVICE_LABELS: Record<ServiceFilterValue, string> = {
  all: 'Directorio completo',
  con_actividad: 'Con producción o servicios',
  con_inversion: 'Con inversión atribuida',
  apc: 'Pagos APC',
  traducciones: 'Traducciones ENAGO',
  libros: 'Libros Unisimón',
  mentorias: 'Mentorías científicas',
  certificados: 'Certificados Minciencias',
  jornadas: 'Jornadas de capacitación',
  similitud: 'Auditorías Compilatio',
  con_h_index: 'Índice h Scopus (> 0)',
};

const PURITY_FILTER_LABELS: Record<PurityFilterValue, string> = {
  all: 'Toda pureza de afiliación',
  verificada: 'Filiación verificada fuerte',
  con_pendientes: 'Con pendientes / homónimos',
  con_grid_dimensions: 'Respaldados por GRID Dimensions',
  sin_identificadores: 'Sin identificadores externos',
};

const ANCHOR_BADGE_TONES: Record<AffiliationAnchorKind, MetrikBadgeTone> = {
  'AF-ID Scopus': 'warning',
  'GRID Dimensions': 'info',
  ORCID: 'success',
  'ROR OpenAlex': 'primary',
};

interface ResolvedDocentePurityMeta {
  tier: AffiliationPurityTier;
  tierLabel: string;
  compactLabel: string;
  badgeTone: MetrikBadgeTone;
  anchors: AffiliationAnchorKind[];
  confirmedWorksCount: number;
  pendingReviewCount: number;
  rejectedHomonymCount: number;
}

function resolveDocentePurityMeta(d: Docente360Record): ResolvedDocentePurityMeta {
  if (d.affiliationPurity) {
    const p = d.affiliationPurity;
    if (p.tier === 'VERIFICADA_FUERTE') {
      return {
        tier: p.tier,
        tierLabel: 'Verificada Fuerte',
        compactLabel: 'Filiación verificada',
        badgeTone: 'primary',
        anchors: p.anchors,
        confirmedWorksCount: p.confirmedWorksCount,
        pendingReviewCount: p.pendingReviewCount,
        rejectedHomonymCount: p.rejectedHomonymCount,
      };
    }
    if (p.tier === 'CON_PENDIENTES_REVISION') {
      return {
        tier: p.tier,
        tierLabel: 'Con Pendientes de Revisión',
        compactLabel:
          p.pendingReviewCount > 0
            ? `Revisión (${p.pendingReviewCount})`
            : `Homónimo desc. (${p.rejectedHomonymCount})`,
        badgeTone: 'warning',
        anchors: p.anchors,
        confirmedWorksCount: p.confirmedWorksCount,
        pendingReviewCount: p.pendingReviewCount,
        rejectedHomonymCount: p.rejectedHomonymCount,
      };
    }
    if (p.tier === 'SOLO_IDENTIFICADORES') {
      return {
        tier: p.tier,
        tierLabel: 'Solo Identificadores',
        compactLabel: 'Solo IDs',
        badgeTone: 'neutral',
        anchors: p.anchors,
        confirmedWorksCount: p.confirmedWorksCount,
        pendingReviewCount: p.pendingReviewCount,
        rejectedHomonymCount: p.rejectedHomonymCount,
      };
    }
    return {
      tier: 'SIN_TRAZA_EXTERNA',
      tierLabel: 'Sin Traza Externa',
      compactLabel: 'Sin traza ext.',
      badgeTone: 'danger',
      anchors: p.anchors,
      confirmedWorksCount: p.confirmedWorksCount,
      pendingReviewCount: p.pendingReviewCount,
      rejectedHomonymCount: p.rejectedHomonymCount,
    };
  }

  // Fallback instantáneo si el caché local previo aún no contenía `affiliationPurity`
  const fallbackAnchors: AffiliationAnchorKind[] = [];
  const hasScopusId = Boolean(
    d.scopusAuthorId || (Array.isArray(d.scopusAuthorIds) && d.scopusAuthorIds.length > 0),
  );
  if (hasScopusId) fallbackAnchors.push('AF-ID Scopus');
  if (d.orcid) fallbackAnchors.push('ORCID');
  if (d.authorMetrics?.hIndexOpenAlex != null) fallbackAnchors.push('ROR OpenAlex');
  const usbDocs = d.authorMetrics?.unisimonDocsTotal || 0;

  if (usbDocs > 0) {
    return {
      tier: 'VERIFICADA_FUERTE',
      tierLabel: 'Verificada Fuerte',
      compactLabel: 'Filiación verificada',
      badgeTone: 'primary',
      anchors: fallbackAnchors,
      confirmedWorksCount: usbDocs,
      pendingReviewCount: 0,
      rejectedHomonymCount: 0,
    };
  }
  if (fallbackAnchors.length > 0) {
    return {
      tier: 'SOLO_IDENTIFICADORES',
      tierLabel: 'Solo Identificadores',
      compactLabel: 'Solo IDs',
      badgeTone: 'neutral',
      anchors: fallbackAnchors,
      confirmedWorksCount: 0,
      pendingReviewCount: 0,
      rejectedHomonymCount: 0,
    };
  }
  return {
    tier: 'SIN_TRAZA_EXTERNA',
    tierLabel: 'Sin Traza Externa',
    compactLabel: 'Sin traza ext.',
    badgeTone: 'danger',
    anchors: [],
    confirmedWorksCount: 0,
    pendingReviewCount: 0,
    rejectedHomonymCount: 0,
  };
}

const EMPTY_MASTER_DATA: DocentesMasterData = {
  officialFaculties: OFFICIAL_UNISIMON_FACULTIES,
  summary: {
    totalDocentes: 0,
    withCedula: 0,
    withEmail: 0,
    withOrcid: 0,
    withScopusAuId: 0,
    activeWithServices: 0,
    totalInvestmentCOP: 0,
    totalApcCOP: 0,
    totalTranslationsCOP: 0,
    totalTranslationsUSD: 0,
    totalBooksProRataCOP: 0,
  },
  docentes: [],
};

function normText(s?: string | null): string {
  if (!s) return '';
  return String(s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const fmtCOP = (n: number): string =>
  `$${Math.round(n || 0).toLocaleString('es-CO')}`;

const fmtMillions = (n: number): string => {
  if (!n) return '$0';
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  return `$${Math.round(n / 1_000).toLocaleString('es-CO')}K`;
};

function formatOrcidHref(raw: string): string {
  const clean = raw.trim();
  if (/^https?:\/\//i.test(clean)) return clean;
  return `https://orcid.org/${clean.replace(/^orcid\.org\//i, '')}`;
}

function getShortFacultyLabel(facultad: string): string {
  if (FACULTY_SHORT_LABELS[facultad]) return FACULTY_SHORT_LABELS[facultad];
  return facultad.length > 16 ? `${facultad.slice(0, 15)}…` : facultad;
}

function extractItemYear(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number' && raw >= 1990 && raw <= 2100) return String(raw);
  const m = String(raw).match(/(19\d{2}|20\d{2})/);
  return m ? m[1] : null;
}

function matchesServiceFilter(d: Docente360Record, service: ServiceFilterValue): boolean {
  if (service === 'all') return true;
  if (service === 'con_actividad') return (d.totals?.activeModulesCount || 0) > 0;
  if (service === 'con_inversion') return (d.totals?.investmentCOP || 0) > 0;
  if (service === 'apc') return (d.apc?.count || 0) > 0;
  if (service === 'traducciones') return (d.translations?.count || 0) > 0;
  if (service === 'libros') return (d.books?.count || 0) > 0;
  if (service === 'mentorias') return (d.mentorias?.count || 0) > 0;
  if (service === 'certificados') return (d.certificados?.count || 0) > 0;
  if (service === 'jornadas') return (d.jornadas?.count || 0) > 0;
  if (service === 'similitud') return (d.similitud?.count || 0) > 0;
  if (service === 'con_h_index') {
    return (d.authorMetrics?.hIndexScopus || d.authorMetrics?.hIndexUnisimon || 0) > 0;
  }
  return true;
}

function matchesPurityFilter(d: Docente360Record, purity: PurityFilterValue): boolean {
  if (purity === 'all') return true;
  const meta = resolveDocentePurityMeta(d);
  if (purity === 'verificada') return meta.tier === 'VERIFICADA_FUERTE';
  if (purity === 'con_pendientes') {
    return (
      meta.tier === 'CON_PENDIENTES_REVISION' ||
      meta.pendingReviewCount > 0 ||
      meta.rejectedHomonymCount > 0
    );
  }
  if (purity === 'con_grid_dimensions') {
    return meta.anchors.includes('GRID Dimensions');
  }
  if (purity === 'sin_identificadores') {
    return meta.tier === 'SIN_TRAZA_EXTERNA';
  }
  return true;
}

function projectDocenteToYear(d: Docente360Record, yearFilter: string): Docente360Record {
  if (yearFilter === 'all') return d;

  const apcItems = (d.apc?.items || []).filter((i) => extractItemYear(i.year) === yearFilter);
  const apcPaidCOP = apcItems
    .filter((i) => !i.isProjected)
    .reduce((s, i) => s + (Number(i.cop) || 0), 0);
  const apcProjCOP = apcItems
    .filter((i) => i.isProjected)
    .reduce((s, i) => s + (Number(i.cop) || 0), 0);
  const apcTotalCOP = apcPaidCOP + apcProjCOP;
  const apcScopusCount = apcItems.filter((i) => i.inScopus).length;
  const apcCitations = apcItems.reduce((s, i) => s + (Number(i.citations) || 0), 0);
  const apcQ1 = apcItems.filter((i) => i.quartile === 'Q1').length;
  const apcQ2 = apcItems.filter((i) => i.quartile === 'Q2').length;

  const transItems = (d.translations?.items || []).filter(
    (i) => extractItemYear(i.year) === yearFilter,
  );
  const transWords = transItems.reduce((s, i) => s + (Number(i.words) || 0), 0);
  const transUSD =
    Math.round(transItems.reduce((s, i) => s + (Number(i.usd) || 0), 0) * 100) / 100;
  const transCOP = transItems.reduce((s, i) => s + (Number(i.cop) || 0), 0);

  const bookItems = (d.books?.items || []).filter((i) => extractItemYear(i.year) === yearFilter);
  const booksProRataCOP = bookItems.reduce((s, i) => s + (Number(i.proRataCostCOP) || 0), 0);
  const booksTotalObrasCOP = bookItems.reduce((s, i) => s + (Number(i.totalBookCostCOP) || 0), 0);
  const asAuthor = bookItems.filter((i) =>
    Array.isArray(i.roles) ? i.roles.some((r) => /autor/i.test(r)) : true,
  ).length;
  const asEditorCompiler = bookItems.filter(
    (i) => Array.isArray(i.roles) && i.roles.some((r) => /editor|compilador/i.test(r)),
  ).length;

  const artItems = (d.articulos?.items || []).filter((i) => extractItemYear(i.year) === yearFilter);
  const simItems = (d.similitud?.items || []).filter((i) => extractItemYear(i.year) === yearFilter);
  const simAvg =
    simItems.length > 0
      ? Math.round(
          (simItems.reduce((s, x) => s + (Number(x.similarityPct) || 0), 0) / simItems.length) *
            100,
        ) / 100
      : null;
  const mentItems = (d.mentorias?.items || []).filter(
    (i) => extractItemYear(i.date) === yearFilter,
  );
  const certItems = (d.certificados?.items || []).filter(
    (i) => extractItemYear(i.date ?? i.issueDate) === yearFilter,
  );
  const jornItems = (d.jornadas?.items || []).filter(
    (i) => extractItemYear(i.year ?? i.editionId) === yearFilter,
  );

  const activeModulesCount =
    (apcItems.length > 0 ? 1 : 0) +
    (transItems.length > 0 ? 1 : 0) +
    (bookItems.length > 0 ? 1 : 0) +
    (artItems.length > 0 ? 1 : 0) +
    (simItems.length > 0 ? 1 : 0) +
    (mentItems.length > 0 ? 1 : 0) +
    (certItems.length > 0 ? 1 : 0) +
    (jornItems.length > 0 ? 1 : 0);

  const investmentCOP = apcTotalCOP + transCOP + booksProRataCOP;
  const totalProducts = apcItems.length + transItems.length + bookItems.length;

  return {
    ...d,
    apc: {
      ...d.apc,
      count: apcItems.length,
      paidCOP: apcPaidCOP,
      projectedCOP: apcProjCOP,
      totalCOP: apcTotalCOP,
      q1: apcQ1,
      q2: apcQ2,
      scopusCount: apcScopusCount,
      citations: apcCitations,
      items: apcItems,
    },
    translations: {
      ...d.translations,
      count: transItems.length,
      words: transWords,
      totalUSD: transUSD,
      totalCOP: transCOP,
      items: transItems,
    },
    books: {
      ...d.books,
      count: bookItems.length,
      asAuthor,
      asEditorCompiler,
      proRataCostCOP: booksProRataCOP,
      totalObrasCostCOP: booksTotalObrasCOP,
      items: bookItems,
    },
    articulos: {
      ...d.articulos,
      count: artItems.length,
      items: artItems,
    },
    similitud: {
      ...d.similitud,
      count: simItems.length,
      avgSimilarityPct: simAvg,
      items: simItems,
    },
    mentorias: {
      ...d.mentorias,
      count: mentItems.length,
      items: mentItems,
    },
    certificados: {
      ...d.certificados,
      count: certItems.length,
      items: certItems,
    },
    jornadas: {
      ...d.jornadas,
      count: jornItems.length,
      certifiedCount: jornItems.filter((j) => j.certified).length,
      items: jornItems,
    },
    totals: {
      ...d.totals,
      investmentCOP,
      totalInvestmentCOP: investmentCOP,
      apcCOP: apcTotalCOP,
      translationsCOP: transCOP,
      translationsUSD: transUSD,
      booksProRataCOP,
      booksTotalObrasCOP,
      totalProducts,
      scopusIndexedApc: apcScopusCount,
      scopusCitationsApc: apcCitations,
      activeModulesCount,
    },
  };
}

function buildFacultyAnalytics(rows: Docente360Record[]): FacultyAnalyticsRow[] {
  const map = new Map<string, FacultyAnalyticsRow>();
  for (const fac of OFFICIAL_FACULTIES) {
    map.set(fac, {
      facultad: fac,
      shortLabel: getShortFacultyLabel(fac),
      docentes: 0,
      activos: 0,
      conInversion: 0,
      apcCOP: 0,
      tradCOP: 0,
      librosCOP: 0,
      totalCOP: 0,
      apcM: 0,
      tradM: 0,
      librosM: 0,
      totalM: 0,
      apcCount: 0,
      scopusCount: 0,
      tradCount: 0,
      librosCount: 0,
      avgPerActiveCOP: 0,
      sharePct: 0,
    });
  }

  let grandTotalCOP = 0;

  for (const d of rows) {
    const item = map.get(d.faculty);
    if (!item) continue;
    const inv = d.totals?.investmentCOP || 0;
    item.docentes += 1;
    if ((d.totals?.activeModulesCount || 0) > 0) item.activos += 1;
    if (inv > 0) item.conInversion += 1;
    item.apcCOP += d.totals?.apcCOP || 0;
    item.tradCOP += d.totals?.translationsCOP || 0;
    item.librosCOP += d.totals?.booksProRataCOP || 0;
    item.totalCOP += inv;
    item.apcCount += d.apc?.count || 0;
    item.scopusCount += d.apc?.scopusCount || 0;
    item.tradCount += d.translations?.count || 0;
    item.librosCount += d.books?.count || 0;
    grandTotalCOP += inv;
  }

  return Array.from(map.values())
    .map((item) => ({
      ...item,
      apcM: Number((item.apcCOP / 1_000_000).toFixed(1)),
      tradM: Number((item.tradCOP / 1_000_000).toFixed(1)),
      librosM: Number((item.librosCOP / 1_000_000).toFixed(1)),
      totalM: Number((item.totalCOP / 1_000_000).toFixed(1)),
      avgPerActiveCOP: item.conInversion > 0 ? item.totalCOP / item.conInversion : 0,
      sharePct: grandTotalCOP > 0 ? (item.totalCOP / grandTotalCOP) * 100 : 0,
    }))
    .sort((a, b) => b.totalCOP - a.totalCOP || b.docentes - a.docentes);
}

/* ─── Main Page Component ────────────────────────────────────────────────── */

export default function Docentes360Page() {
  const { profile } = useAuth();
  const isAdmin = profile?.role === 'admin';

  const [masterData, setMasterData] = useState<DocentesMasterData>(() => {
    const cached = readInstantClientCache<DocentesMasterData>('docentes-360');
    return cached && Array.isArray(cached.docentes) ? cached : EMPTY_MASTER_DATA;
  });

  const [isLoading, setIsLoading] = useState<boolean>(() => {
    const cached = readInstantClientCache<DocentesMasterData>('docentes-360');
    return !(cached && Array.isArray(cached.docentes) && cached.docentes.length > 0);
  });
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isRunningPurityAudit, setIsRunningPurityAudit] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // URL-synced filters
  const [activeTab, setActiveTab] = useState<DocenteTabValue>(() =>
    readInitialUrlParam<DocenteTabValue>('tab', 'directorio', ALLOWED_TABS),
  );
  const [selectedYear, setSelectedYear] = useState<string>(() =>
    readInitialUrlParam<string>('year', 'all'),
  );
  const [selectedCampus, setSelectedCampus] = useState<string>(() =>
    readInitialUrlParam<string>('sede', 'all'),
  );
  const [selectedFaculty, setSelectedFaculty] = useState<string>(() =>
    readInitialUrlParam<string>('fac', 'all'),
  );
  const [selectedService, setSelectedService] = useState<ServiceFilterValue>(() =>
    readInitialUrlParam<ServiceFilterValue>('srv', 'all', ALLOWED_SERVICES),
  );
  const [purityFilter, setPurityFilter] = useState<PurityFilterValue>(() =>
    readInitialUrlParam<PurityFilterValue>('pureza', 'all', ALLOWED_PURITY_FILTERS),
  );
  const [sortBy, setSortBy] = useState<SortByValue>('inversion');

  // Expediente 360° Sheet state
  const [selectedDocenteId, setSelectedDocenteId] = useState<string | null>(null);
  const [modalSection, setModalSection] = useState<SheetSectionValue>('resumen');

  const loadDocentes = useCallback(async (forceRefresh: boolean) => {
    if (forceRefresh) {
      setIsRefreshing(true);
    } else {
      const cached = readInstantClientCache<DocentesMasterData>('docentes-360');
      if (cached && Array.isArray(cached.docentes) && cached.docentes.length > 0) {
        setMasterData(cached);
        setIsLoading(false);
      } else {
        setIsLoading(true);
      }
    }

    try {
      const res = await fetch('/api/docentes', { cache: 'no-store' });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => null)) as { error?: string } | null;
        const message =
          errBody?.error || 'No fue posible consultar el consolidado relacional de Docentes 360°.';
        setLoadError(message);
        if (forceRefresh) {
          toast.error(message);
        }
        return;
      }

      const json = (await res.json()) as DocentesMasterData | null;
      if (json && Array.isArray(json.docentes)) {
        writeInstantClientCache('docentes-360', json);
        setMasterData(json);
        setLoadError(null);
        if (forceRefresh) {
          toast.success('Directorio e inversión Docentes 360° actualizado.');
        }
      }
    } catch {
      const fallbackMsg = 'Error de red al sincronizar el directorio de investigadores.';
      setLoadError(fallbackMsg);
      if (forceRefresh) {
        toast.error(fallbackMsg);
      }
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadDocentes(false);
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadDocentes]);

  useEffect(() => {
    syncParamsToUrl(
      {
        tab: activeTab,
        year: selectedYear,
        sede: selectedCampus,
        fac: selectedFaculty,
        srv: selectedService,
        pureza: purityFilter,
      },
      {
        tab: 'directorio',
        year: 'all',
        sede: 'all',
        fac: 'all',
        srv: 'all',
        pureza: 'all',
      },
    );
  }, [activeTab, selectedYear, selectedCampus, selectedFaculty, selectedService, purityFilter]);

  const handleRunPurityAudit = useCallback(async () => {
    try {
      setIsRunningPurityAudit(true);
      const res = await fetch('/api/docentes/purity-audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dryRun: false }),
      });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
        verifiedWorksConfirmed?: number;
        worksBackedByDimensionsGrid?: number;
        worksQuarantinedPending?: number;
        homonymsRejected?: number;
        researchersMetricsAdjusted?: number;
      } | null;

      if (!res.ok || !json) {
        toast.error(
          json?.error || 'No fue posible ejecutar la depuración masiva anti-homónimos.',
        );
        return;
      }

      toast.success(
        `Auditoría completada: ${(json.verifiedWorksConfirmed ?? 0).toLocaleString('es-CO')} obras confirmadas (${(json.worksBackedByDimensionsGrid ?? 0).toLocaleString('es-CO')} con GRID Dimensions), ${(json.worksQuarantinedPending ?? 0).toLocaleString('es-CO')} en revisión y ${(json.homonymsRejected ?? 0).toLocaleString('es-CO')} homónimos descartados · ${(json.researchersMetricsAdjusted ?? 0).toLocaleString('es-CO')} perfiles ajustados.`,
      );
      await loadDocentes(true);
    } catch {
      toast.error('Error de red al ejecutar la depuración anti-homónimos.');
    } finally {
      setIsRunningPurityAudit(false);
    }
  }, [loadDocentes]);

  const allDocentes = useMemo<Docente360Record[]>(
    () => masterData.docentes || [],
    [masterData.docentes],
  );

  // Single-pass computation of available years + active researchers per year
  const { availableYears, yearActiveCounts } = useMemo(() => {
    const yrs = new Set<string>(['2026', '2025', '2024', '2023']);
    const countsByYear = new Map<string, number>();

    for (const d of allDocentes) {
      const docenteYears = new Set<string>();
      for (const i of d.apc?.items || []) {
        const y = extractItemYear(i.year);
        if (y) docenteYears.add(y);
      }
      for (const i of d.translations?.items || []) {
        const y = extractItemYear(i.year);
        if (y) docenteYears.add(y);
      }
      for (const i of d.books?.items || []) {
        const y = extractItemYear(i.year);
        if (y) docenteYears.add(y);
      }
      for (const i of d.articulos?.items || []) {
        const y = extractItemYear(i.year);
        if (y) docenteYears.add(y);
      }
      for (const i of d.similitud?.items || []) {
        const y = extractItemYear(i.year);
        if (y) docenteYears.add(y);
      }
      for (const i of d.mentorias?.items || []) {
        const y = extractItemYear(i.date);
        if (y) docenteYears.add(y);
      }
      for (const i of d.certificados?.items || []) {
        const y = extractItemYear(i.date ?? i.issueDate);
        if (y) docenteYears.add(y);
      }
      for (const i of d.jornadas?.items || []) {
        const y = extractItemYear(i.year ?? i.editionId);
        if (y) docenteYears.add(y);
      }

      for (const y of docenteYears) {
        if (Number(y) >= 2000 && Number(y) <= 2030) {
          yrs.add(y);
          countsByYear.set(y, (countsByYear.get(y) || 0) + 1);
        }
      }
    }

    const sorted = Array.from(yrs)
      .filter((y) => Number(y) >= 2000 && Number(y) <= 2030)
      .sort((a, b) => Number(b) - Number(a));

    return { availableYears: sorted, yearActiveCounts: countsByYear };
  }, [allDocentes]);

  const yearScopedDocentes = useMemo<Docente360Record[]>(
    () => allDocentes.map((d) => projectDocenteToYear(d, selectedYear)),
    [allDocentes, selectedYear],
  );

  const activeCountInYear = useMemo(
    () => yearScopedDocentes.filter((d) => (d.totals?.activeModulesCount || 0) > 0).length,
    [yearScopedDocentes],
  );

  const yearChipItems = useMemo<MetrikChipFilterItem<string>[]>(
    () => [
      {
        value: 'all',
        label: 'Histórico completo',
        count: allDocentes.length,
        icon: <Calendar aria-hidden="true" />,
      },
      ...availableYears.map((yr) => ({
        value: yr,
        label: `Vigencia ${yr}`,
        count: yearActiveCounts.get(yr) ?? 0,
      })),
    ],
    [allDocentes.length, availableYears, yearActiveCounts],
  );

  // Scoped collections for cross-filtering without losing sibling comparison bars
  const basePortfolioScopedDocentes = useMemo(
    () =>
      yearScopedDocentes.filter((d) => {
        if (selectedFaculty !== 'all' && d.faculty !== selectedFaculty) return false;
        if (selectedCampus !== 'all' && d.campus !== selectedCampus) return false;
        return matchesPurityFilter(d, purityFilter);
      }),
    [yearScopedDocentes, selectedFaculty, selectedCampus, purityFilter],
  );

  const crossFilterFacultyDocentes = useMemo(
    () =>
      yearScopedDocentes.filter((d) => {
        if (selectedCampus !== 'all' && d.campus !== selectedCampus) return false;
        if (!matchesPurityFilter(d, purityFilter)) return false;
        return matchesServiceFilter(d, selectedService);
      }),
    [yearScopedDocentes, selectedCampus, selectedService, purityFilter],
  );

  const crossFilterCampusDocentes = useMemo(
    () =>
      yearScopedDocentes.filter((d) => {
        if (selectedFaculty !== 'all' && d.faculty !== selectedFaculty) return false;
        if (!matchesPurityFilter(d, purityFilter)) return false;
        return matchesServiceFilter(d, selectedService);
      }),
    [yearScopedDocentes, selectedFaculty, selectedService, purityFilter],
  );

  const crossFilterPurityDocentes = useMemo(
    () =>
      yearScopedDocentes.filter((d) => {
        if (selectedFaculty !== 'all' && d.faculty !== selectedFaculty) return false;
        if (selectedCampus !== 'all' && d.campus !== selectedCampus) return false;
        return matchesServiceFilter(d, selectedService);
      }),
    [yearScopedDocentes, selectedFaculty, selectedCampus, selectedService],
  );

  const filteredDocentes = useMemo<Docente360Record[]>(() => {
    const filtered = basePortfolioScopedDocentes.filter((d) =>
      matchesServiceFilter(d, selectedService),
    );

    return [...filtered].sort((a, b) => {
      if (sortBy === 'inversion') {
        return (
          (b.totals?.investmentCOP || 0) - (a.totals?.investmentCOP || 0) ||
          (b.totals?.totalProducts || 0) - (a.totals?.totalProducts || 0)
        );
      }
      if (sortBy === 'h_index') {
        const ha = a.authorMetrics?.hIndexScopus ?? a.authorMetrics?.hIndexUnisimon ?? 0;
        const hb = b.authorMetrics?.hIndexScopus ?? b.authorMetrics?.hIndexUnisimon ?? 0;
        return (
          hb - ha ||
          (b.authorMetrics?.scopusCitationsTotal || 0) -
            (a.authorMetrics?.scopusCitationsTotal || 0)
        );
      }
      if (sortBy === 'apc') {
        return (
          (b.apc?.count || 0) - (a.apc?.count || 0) ||
          (b.totals?.apcCOP || 0) - (a.totals?.apcCOP || 0)
        );
      }
      if (sortBy === 'libros') return (b.books?.count || 0) - (a.books?.count || 0);
      if (sortBy === 'traducciones') {
        return (
          (b.translations?.count || 0) - (a.translations?.count || 0) ||
          (b.totals?.translationsCOP || 0) - (a.totals?.translationsCOP || 0)
        );
      }
      if (sortBy === 'citas') {
        return (
          (b.authorMetrics?.scopusCitationsTotal || b.apc?.citations || 0) -
          (a.authorMetrics?.scopusCitationsTotal || a.apc?.citations || 0)
        );
      }
      return String(a.name || '').localeCompare(String(b.name || ''), 'es');
    });
  }, [basePortfolioScopedDocentes, selectedService, sortBy]);

  const rankedFilteredDocentes = useMemo<RankedDocenteRow[]>(
    () =>
      filteredDocentes.map((d, idx) => {
        const purityMeta = resolveDocentePurityMeta(d);
        return {
          ...d,
          rank: idx + 1,
          supportTotal:
            (d.mentorias?.count || 0) +
            (d.certificados?.count || 0) +
            (d.jornadas?.count || 0) +
            (d.similitud?.count || 0) +
            (d.articulos?.count || 0),
          searchHaystack: normText(
            [
              d.name,
              d.legalName,
              d.docId,
              d.docIdAlt,
              d.email,
              d.faculty,
              d.campus,
              d.program,
              d.groupName,
              d.orcid,
              d.scopusAuthorId,
              ...(d.scopusAuthorIds || []),
              purityMeta.tierLabel,
              ...purityMeta.anchors,
            ]
              .filter(Boolean)
              .join(' | '),
          ),
        };
      }),
    [filteredDocentes],
  );

  // Single-pass KPI calculation over filteredDocentes
  const kpis = useMemo(() => {
    let invTotal = 0;
    let apcCOP = 0;
    let tradCOP = 0;
    let tradUSD = 0;
    let translationWords = 0;
    let booksCOP = 0;
    let apcPapers = 0;
    let scopusPapers = 0;
    let citations = 0;
    let bookParticipations = 0;
    let translationsCount = 0;
    let accompanimentCount = 0;
    let withInvestmentCount = 0;

    for (const d of filteredDocentes) {
      const inv = d.totals?.investmentCOP || 0;
      invTotal += inv;
      if (inv > 0) withInvestmentCount += 1;
      apcCOP += d.totals?.apcCOP || 0;
      tradCOP += d.totals?.translationsCOP || 0;
      tradUSD += d.totals?.translationsUSD || 0;
      translationWords += d.translations?.words || 0;
      booksCOP += d.totals?.booksProRataCOP || 0;
      apcPapers += d.apc?.count || 0;
      scopusPapers += d.apc?.scopusCount || 0;
      citations += d.apc?.citations || 0;
      bookParticipations += d.books?.count || 0;
      translationsCount += d.translations?.count || 0;
      accompanimentCount +=
        (d.mentorias?.count || 0) +
        (d.certificados?.count || 0) +
        (d.jornadas?.count || 0) +
        (d.similitud?.count || 0);
    }

    return {
      count: filteredDocentes.length,
      withInvestmentCount,
      invTotal,
      apcCOP,
      tradCOP,
      tradUSD,
      translationWords,
      booksCOP,
      apcPapers,
      scopusPapers,
      citations,
      bookParticipations,
      translationsCount,
      accompanimentCount,
    };
  }, [filteredDocentes]);

  // Portfolio breakdown across APC vs Traducciones vs Libros (keeps sibling segments interactive)
  const portfolioSummary = useMemo(() => {
    let apcCOP = 0;
    let tradCOP = 0;
    let booksCOP = 0;

    for (const d of basePortfolioScopedDocentes) {
      apcCOP += d.totals?.apcCOP || 0;
      tradCOP += d.totals?.translationsCOP || 0;
      booksCOP += d.totals?.booksProRataCOP || 0;
    }

    const total = apcCOP + tradCOP + booksCOP;
    const pct = (val: number) => (total > 0 ? (val / total) * 100 : 0);

    const items: Array<
      MetrikSegmentItem & {
        serviceKey: 'apc' | 'traducciones' | 'libros';
        dotClass: string;
        pct: number;
      }
    > = [
      {
        id: 'apc',
        serviceKey: 'apc',
        label: 'Pagos APC',
        value: apcCOP,
        tone: 'primary' as MetrikSegmentTone,
        dotClass: 'bg-primary',
        pct: pct(apcCOP),
        detail: `${fmtMillions(apcCOP)} (${pct(apcCOP).toFixed(1)}%)`,
      },
      {
        id: 'traducciones',
        serviceKey: 'traducciones',
        label: 'Traducciones ENAGO',
        value: tradCOP,
        tone: 'info' as MetrikSegmentTone,
        dotClass: 'bg-info',
        pct: pct(tradCOP),
        detail: `${fmtMillions(tradCOP)} (${pct(tradCOP).toFixed(1)}%)`,
      },
      {
        id: 'libros',
        serviceKey: 'libros',
        label: 'Libros Unisimón (OC)',
        value: booksCOP,
        tone: 'warning' as MetrikSegmentTone,
        dotClass: 'bg-warning',
        pct: pct(booksCOP),
        detail: `${fmtMillions(booksCOP)} (${pct(booksCOP).toFixed(1)}%)`,
      },
    ];

    return { total, items };
  }, [basePortfolioScopedDocentes]);

  const kpiItems = useMemo<MetrikKpiItem[]>(
    () => [
      {
        id: 'inversion',
        label:
          selectedYear === 'all'
            ? 'Inversión Nominal Acumulada'
            : `Inversión Nominal (${selectedYear})`,
        value: `${fmtMillions(kpis.invTotal)} COP`,
        hint: `${kpis.count.toLocaleString('es-CO')} docentes en vista · ${kpis.withInvestmentCount.toLocaleString('es-CO')} con gasto atribuido`,
        badge: {
          text: selectedService === 'con_inversion' ? 'Filtro activo' : 'Consolidado',
          tone: 'primary',
        },
        icon: <DollarSign aria-hidden="true" />,
        active: selectedService === 'con_inversion',
        onClick: () =>
          setSelectedService((prev) => (prev === 'con_inversion' ? 'all' : 'con_inversion')),
      },
      {
        id: 'apc',
        label: 'Pagos APC y Retorno Scopus',
        value: `${fmtMillions(kpis.apcCOP)} (${kpis.apcPapers.toLocaleString('es-CO')} art.)`,
        hint: `${kpis.scopusPapers.toLocaleString('es-CO')} en Scopus · ${kpis.citations.toLocaleString('es-CO')} citas acumuladas`,
        icon: <Receipt aria-hidden="true" />,
        active: selectedService === 'apc',
        onClick: () => setSelectedService((prev) => (prev === 'apc' ? 'all' : 'apc')),
      },
      {
        id: 'traducciones',
        label: 'Traducciones ENAGO',
        value: `${fmtMillions(kpis.tradCOP)} (${kpis.translationsCount.toLocaleString('es-CO')} ord.)`,
        hint: `Equiv. USD ${kpis.tradUSD.toLocaleString('es-CO', { maximumFractionDigits: 0 })} · ${kpis.translationWords.toLocaleString('es-CO')} pal.`,
        icon: <Languages aria-hidden="true" />,
        active: selectedService === 'traducciones',
        onClick: () =>
          setSelectedService((prev) => (prev === 'traducciones' ? 'all' : 'traducciones')),
      },
      {
        id: 'libros',
        label: 'Libros Unisimón y Acompañamiento',
        value: `${kpis.bookParticipations.toLocaleString('es-CO')} autorías`,
        hint: `${fmtMillions(kpis.booksCOP)} OC libros · ${kpis.accompanimentCount.toLocaleString('es-CO')} acomp./cert.`,
        icon: <Library aria-hidden="true" />,
        active: selectedService === 'libros',
        onClick: () => setSelectedService((prev) => (prev === 'libros' ? 'all' : 'libros')),
      },
    ],
    [kpis, selectedService, selectedYear],
  );

  // Analytics datasets
  const facultyAnalytics = useMemo(
    () => buildFacultyAnalytics(filteredDocentes),
    [filteredDocentes],
  );

  const facultyCrossFilterRows = useMemo<MetrikCrossFilterRow[]>(() => {
    const rows = buildFacultyAnalytics(crossFilterFacultyDocentes);
    return rows.map((f) => ({
      id: f.facultad,
      label: f.facultad,
      primaryMetric: `$${f.totalM.toFixed(1)}M`,
      secondaryLeft: `${f.docentes.toLocaleString('es-CO')} docentes · ${f.activos.toLocaleString('es-CO')} con prod.`,
      secondaryRight: `${f.sharePct.toFixed(1)}%`,
      sharePct: f.sharePct,
      tone: 'primary',
    }));
  }, [crossFilterFacultyDocentes]);

  const campusCrossFilterRows = useMemo<MetrikCrossFilterRow[]>(() => {
    const map = new Map<string, CampusAnalyticsRow>();
    for (const sede of ['Barranquilla', 'Cúcuta']) {
      map.set(sede, {
        campus: sede,
        docentes: 0,
        activos: 0,
        totalCOP: 0,
        totalM: 0,
        apcCount: 0,
        librosCount: 0,
        sharePct: 0,
      });
    }

    let totalCOP = 0;
    for (const d of crossFilterCampusDocentes) {
      const key = d.campus || 'Barranquilla';
      const existing = map.get(key) ?? {
        campus: key,
        docentes: 0,
        activos: 0,
        totalCOP: 0,
        totalM: 0,
        apcCount: 0,
        librosCount: 0,
        sharePct: 0,
      };
      const inv = d.totals?.investmentCOP || 0;
      existing.docentes += 1;
      if ((d.totals?.activeModulesCount || 0) > 0) existing.activos += 1;
      existing.totalCOP += inv;
      existing.apcCount += d.apc?.count || 0;
      existing.librosCount += d.books?.count || 0;
      totalCOP += inv;
      map.set(key, existing);
    }

    return Array.from(map.values())
      .sort((a, b) => b.totalCOP - a.totalCOP || b.docentes - a.docentes)
      .map((c) => {
        const sharePct =
          totalCOP > 0
            ? (c.totalCOP / totalCOP) * 100
            : crossFilterCampusDocentes.length > 0
              ? (c.docentes / crossFilterCampusDocentes.length) * 100
              : 0;
        return {
          id: c.campus,
          label: `Sede ${c.campus}`,
          primaryMetric: `$${(c.totalCOP / 1_000_000).toFixed(1)}M`,
          secondaryLeft: `${c.docentes.toLocaleString('es-CO')} docentes · ${c.apcCount} APC · ${c.librosCount} libros`,
          secondaryRight: `${sharePct.toFixed(1)}%`,
          sharePct,
          tone: c.campus === 'Barranquilla' ? 'primary' : 'info',
        };
      });
  }, [crossFilterCampusDocentes]);

  const purityCrossFilterRows = useMemo<MetrikCrossFilterRow[]>(() => {
    const total = crossFilterPurityDocentes.length;
    let verifiedCount = 0;
    let verifiedWorksSum = 0;
    let gridCount = 0;
    let gridWorksSum = 0;
    let pendingCount = 0;
    let pendingItemsSum = 0;
    let noIdsCount = 0;

    for (const d of crossFilterPurityDocentes) {
      const meta = resolveDocentePurityMeta(d);
      if (meta.tier === 'VERIFICADA_FUERTE') {
        verifiedCount += 1;
        verifiedWorksSum += meta.confirmedWorksCount;
      }
      if (meta.anchors.includes('GRID Dimensions')) {
        gridCount += 1;
        gridWorksSum += meta.confirmedWorksCount;
      }
      if (
        meta.tier === 'CON_PENDIENTES_REVISION' ||
        meta.pendingReviewCount > 0 ||
        meta.rejectedHomonymCount > 0
      ) {
        pendingCount += 1;
        pendingItemsSum += meta.pendingReviewCount + meta.rejectedHomonymCount;
      }
      if (meta.tier === 'SIN_TRAZA_EXTERNA') {
        noIdsCount += 1;
      }
    }

    const pct = (n: number) => (total > 0 ? (n / total) * 100 : 0);

    return [
      {
        id: 'verificada',
        label: 'Verificada Fuerte (AF-ID / GRID / ORCID)',
        primaryMetric: `${verifiedCount.toLocaleString('es-CO')} doc.`,
        secondaryLeft: `${verifiedWorksSum.toLocaleString('es-CO')} obras Unisimón confirmadas`,
        secondaryRight: `${pct(verifiedCount).toFixed(1)}%`,
        sharePct: pct(verifiedCount),
        tone: 'primary',
      },
      {
        id: 'con_grid_dimensions',
        label: 'Respaldados por GRID Dimensions (Colombia)',
        primaryMetric: `${gridCount.toLocaleString('es-CO')} doc.`,
        secondaryLeft: `grid.441873.d / grid.1081854.31 · ${gridWorksSum.toLocaleString('es-CO')} obras`,
        secondaryRight: `${pct(gridCount).toFixed(1)}%`,
        sharePct: pct(gridCount),
        tone: 'info',
      },
      {
        id: 'con_pendientes',
        label: 'Con Pendientes de Revisión / Homónimos',
        primaryMetric: `${pendingCount.toLocaleString('es-CO')} doc.`,
        secondaryLeft: `${pendingItemsSum.toLocaleString('es-CO')} obras en revisión o descartadas`,
        secondaryRight: `${pct(pendingCount).toFixed(1)}%`,
        sharePct: pct(pendingCount),
        tone: 'warning',
      },
      {
        id: 'sin_identificadores',
        label: 'Sin Traza ni Identificadores Externos',
        primaryMetric: `${noIdsCount.toLocaleString('es-CO')} doc.`,
        secondaryLeft: 'Sin AU-ID Scopus, ORCID, GRID ni ROR',
        secondaryRight: `${pct(noIdsCount).toFixed(1)}%`,
        sharePct: pct(noIdsCount),
        tone: 'danger',
      },
    ];
  }, [crossFilterPurityDocentes]);

  const top12Investment = useMemo(
    () =>
      [...filteredDocentes]
        .sort((a, b) => (b.totals?.investmentCOP || 0) - (a.totals?.investmentCOP || 0))
        .slice(0, 12),
    [filteredDocentes],
  );

  // Selected Docente live projection + faculty benchmark comparison
  const selectedDocente = useMemo<Docente360Record | null>(() => {
    if (!selectedDocenteId) return null;
    return yearScopedDocentes.find((d) => d.id === selectedDocenteId) ?? null;
  }, [selectedDocenteId, yearScopedDocentes]);

  const selectedDocenteFacultyStats = useMemo(() => {
    if (!selectedDocente) return null;
    const peers = yearScopedDocentes.filter((d) => d.faculty === selectedDocente.faculty);
    if (peers.length === 0) return null;

    let sumCOP = 0;
    let activeInvestors = 0;
    for (const p of peers) {
      const inv = p.totals?.investmentCOP || 0;
      sumCOP += inv;
      if (inv > 0) activeInvestors += 1;
    }

    const avgAllCOP = sumCOP / peers.length;
    const avgActiveCOP = activeInvestors > 0 ? sumCOP / activeInvestors : 0;
    const benchmarkCOP = avgActiveCOP > 0 ? avgActiveCOP : avgAllCOP;
    const docenteInv = selectedDocente.totals?.investmentCOP || 0;
    const deltaPct =
      benchmarkCOP > 0 ? ((docenteInv - benchmarkCOP) / benchmarkCOP) * 100 : null;

    return {
      peersCount: peers.length,
      activeInvestors,
      avgAllCOP,
      avgActiveCOP,
      benchmarkCOP,
      deltaPct,
    };
  }, [selectedDocente, yearScopedDocentes]);

  const selectedDocenteSegments = useMemo<MetrikSegmentItem[]>(() => {
    if (!selectedDocente) return [];
    return [
      {
        id: 'apc',
        label: 'Pagos APC',
        value: selectedDocente.totals?.apcCOP || 0,
        tone: 'primary',
        detail: fmtCOP(selectedDocente.totals?.apcCOP || 0),
      },
      {
        id: 'traducciones',
        label: 'Traducciones ENAGO',
        value: selectedDocente.totals?.translationsCOP || 0,
        tone: 'info',
        detail: fmtCOP(selectedDocente.totals?.translationsCOP || 0),
      },
      {
        id: 'libros',
        label: 'Libros Unisimón (OC)',
        value: selectedDocente.totals?.booksProRataCOP || 0,
        tone: 'warning',
        detail: fmtCOP(selectedDocente.totals?.booksProRataCOP || 0),
      },
    ];
  }, [selectedDocente]);

  const hasActiveFilters =
    selectedYear !== 'all' ||
    selectedCampus !== 'all' ||
    selectedFaculty !== 'all' ||
    selectedService !== 'all' ||
    purityFilter !== 'all';

  const resetAllFilters = useCallback(() => {
    setSelectedYear('all');
    setSelectedCampus('all');
    setSelectedFaculty('all');
    setSelectedService('all');
    setPurityFilter('all');
    setSortBy('inversion');
  }, []);

  const openDocenteSheet = useCallback((docente: Docente360Record) => {
    setSelectedDocenteId(docente.id);
    setModalSection('resumen');
  }, []);

  const searchDocenteRow = useCallback((row: RankedDocenteRow, normalizedQuery: string) => {
    const tokens = normText(normalizedQuery).split(' ').filter(Boolean);
    if (tokens.length === 0) return true;
    return tokens.every((t) => row.searchHaystack.includes(t));
  }, []);

  const handleExportExcel = useCallback(async () => {
    try {
      setIsExporting(true);
      const { exportDocentes360ToExcel } = await import('@/lib/docentesExcelGenerator');
      exportDocentes360ToExcel(
        filteredDocentes,
        masterData.summary,
        `Año: ${selectedYear === 'all' ? 'Histórico Completo' : selectedYear} | ${selectedFaculty === 'all' ? 'Todas las Facultades' : selectedFaculty} | Sede: ${selectedCampus === 'all' ? 'Ambas Sedes' : selectedCampus} | Servicio: ${SERVICE_LABELS[selectedService]} | Pureza: ${PURITY_FILTER_LABELS[purityFilter]}`,
      );
      toast.success('Matriz Docentes 360° exportada en Excel (.xlsx).');
    } catch {
      toast.error('No fue posible generar el archivo Excel.');
    } finally {
      setIsExporting(false);
    }
  }, [
    filteredDocentes,
    masterData.summary,
    purityFilter,
    selectedCampus,
    selectedFaculty,
    selectedService,
    selectedYear,
  ]);

  /* ─── DataTable Column Definitions ──────────────────────────────────────── */

  const docenteColumns = useMemo<ColumnDef<RankedDocenteRow>[]>(
    () => [
      {
        id: 'ranking',
        header: '#',
        accessorFn: (row) => row.rank,
        cell: ({ row }) => {
          const rk = row.original.rank;
          return rk <= 3 ? (
            <Badge tone="primary" size="sm" className="font-mono tabular-nums">
              #{rk}
            </Badge>
          ) : (
            <span className="font-mono text-xs font-semibold tabular-nums text-fg-muted">
              #{rk}
            </span>
          );
        },
      },
      {
        id: 'docente',
        header: 'Docente e Identificadores',
        accessorFn: (row) => row.name,
        cell: ({ row }) => {
          const d = row.original;
          const purityMeta = resolveDocentePurityMeta(d);
          const hasGridAnchor = purityMeta.anchors.includes('GRID Dimensions');
          return (
            <div className="min-w-0 space-y-1">
              <button
                type="button"
                onClick={() => openDocenteSheet(d)}
                className="text-left font-semibold text-fg hover:text-primary transition-colors duration-fast focus-visible:outline-none focus-visible:underline break-words"
              >
                {d.name}
              </button>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-fg-muted">
                {d.docId ? (
                  <span className="font-mono tabular-nums">CC {d.docId}</span>
                ) : null}
                <Badge tone={purityMeta.badgeTone} size="sm" className="tabular-nums">
                  {purityMeta.compactLabel}
                </Badge>
                {hasGridAnchor ? (
                  <Badge tone="info" size="sm" className="font-mono">
                    GRID
                  </Badge>
                ) : null}
                {d.scopusAuthorId ? (
                  <Badge tone="warning" size="sm" className="font-mono tabular-nums">
                    AU-ID {d.scopusAuthorId}
                  </Badge>
                ) : null}
                {d.orcid ? (
                  <Badge tone="success" size="sm" className="font-mono">
                    ORCID
                  </Badge>
                ) : null}
                {d.categoryMinciencias ? (
                  <Badge tone="neutral" size="sm">
                    {d.categoryMinciencias}
                  </Badge>
                ) : null}
              </div>
            </div>
          );
        },
      },
      {
        id: 'facultad_sede',
        header: 'Facultad y Sede',
        accessorFn: (row) => `${row.faculty} ${row.campus}`,
        cell: ({ row }) => {
          const d = row.original;
          return (
            <div className="min-w-0 space-y-0.5">
              <div className="text-xs font-semibold text-fg break-words">{d.faculty}</div>
              <div className="text-[11px] text-fg-muted break-words">
                {d.campus}
                {d.groupName
                  ? ` · ${d.groupName.length > 34 ? `${d.groupName.slice(0, 34)}…` : d.groupName}`
                  : ''}
              </div>
            </div>
          );
        },
      },
      {
        id: 'indice_h',
        header: 'Índice h',
        accessorFn: (row) =>
          row.authorMetrics?.hIndexScopus ?? row.authorMetrics?.hIndexUnisimon ?? -1,
        cell: ({ row }) => {
          const m = row.original.authorMetrics;
          const hasMetrics = m?.hIndexScopus != null || (m?.unisimonDocsTotal || 0) > 0;
          if (!hasMetrics) {
            return <span className="text-fg-subtle">—</span>;
          }
          const hVal = m?.hIndexScopus ?? m?.hIndexUnisimon ?? 0;
          return (
            <div className="space-y-0.5 tabular-nums">
              <Badge tone="info" size="sm" className="font-mono tabular-nums">
                h = {hVal}
              </Badge>
              <div className="text-[11px] text-fg-muted sm:whitespace-nowrap">
                h USB: {m?.hIndexUnisimon ?? 0} ·{' '}
                {(m?.scopusCitationsTotal || 0).toLocaleString('es-CO')} citas
              </div>
            </div>
          );
        },
      },
      {
        id: 'articulos_apc_scopus',
        header: 'Artículos APC / Scopus',
        accessorFn: (row) => row.apc?.count || 0,
        cell: ({ row }) => {
          const apc = row.original.apc;
          return apc.count > 0 ? (
            <div className="space-y-0.5 tabular-nums">
              <Badge tone="primary" size="sm" className="tabular-nums">
                {apc.count} art.
              </Badge>
              <div className="text-[11px] text-fg-muted sm:whitespace-nowrap">
                {apc.scopusCount} Scopus · {apc.citations.toLocaleString('es-CO')} citas
              </div>
            </div>
          ) : (
            <span className="text-fg-subtle">—</span>
          );
        },
      },
      {
        id: 'traducciones',
        header: 'Traducciones',
        accessorFn: (row) => row.translations?.count || 0,
        cell: ({ row }) => {
          const tr = row.original.translations;
          return tr.count > 0 ? (
            <div className="space-y-0.5 tabular-nums">
              <Badge tone="info" size="sm" className="tabular-nums">
                {tr.count} ord.
              </Badge>
              <div className="text-[11px] text-fg-muted sm:whitespace-nowrap">
                USD {tr.totalUSD.toLocaleString('es-CO', { maximumFractionDigits: 0 })}
              </div>
            </div>
          ) : (
            <span className="text-fg-subtle">—</span>
          );
        },
      },
      {
        id: 'libros_usb',
        header: 'Libros USB',
        accessorFn: (row) => row.books?.count || 0,
        cell: ({ row }) => {
          const bk = row.original.books;
          const cost = row.original.totals?.booksProRataCOP || 0;
          return bk.count > 0 ? (
            <div className="space-y-0.5 tabular-nums">
              <Badge tone="warning" size="sm" className="tabular-nums">
                {bk.count} obras
              </Badge>
              {cost > 0 ? (
                <div className="text-[11px] text-fg-muted sm:whitespace-nowrap">
                  {fmtMillions(cost)}
                </div>
              ) : null}
            </div>
          ) : (
            <span className="text-fg-subtle">—</span>
          );
        },
      },
      {
        id: 'servicios_apoyo',
        header: 'Servicios de Apoyo',
        accessorFn: (row) => row.supportTotal,
        cell: ({ row }) => {
          const d = row.original;
          return d.supportTotal > 0 ? (
            <div className="flex flex-wrap gap-1 tabular-nums">
              {d.mentorias.count > 0 ? (
                <Badge tone="info" size="sm" className="tabular-nums">
                  Ment: {d.mentorias.count}
                </Badge>
              ) : null}
              {d.certificados.count > 0 ? (
                <Badge tone="accent" size="sm" className="tabular-nums">
                  Cert: {d.certificados.count}
                </Badge>
              ) : null}
              {d.jornadas.count > 0 ? (
                <Badge tone="neutral" size="sm" className="tabular-nums">
                  Jorn: {d.jornadas.count}
                </Badge>
              ) : null}
              {d.similitud.count > 0 ? (
                <Badge tone="primary" size="sm" className="tabular-nums">
                  Sim: {d.similitud.count}
                </Badge>
              ) : null}
              {d.articulos.count > 0 ? (
                <Badge tone="neutral" size="sm" className="tabular-nums">
                  Traz: {d.articulos.count}
                </Badge>
              ) : null}
            </div>
          ) : (
            <span className="text-fg-subtle">—</span>
          );
        },
      },
      {
        id: 'inversion_total_cop',
        header: 'Inversión Total (COP)',
        accessorFn: (row) => row.totals?.investmentCOP || 0,
        cell: ({ row }) => {
          const t = row.original.totals;
          const inv = t?.investmentCOP || 0;
          const parts: string[] = [];
          if (t?.apcCOP > 0) parts.push(`APC ${fmtMillions(t.apcCOP)}`);
          if (t?.translationsCOP > 0) parts.push(`Trad ${fmtMillions(t.translationsCOP)}`);
          if (t?.booksProRataCOP > 0) parts.push(`Lib ${fmtMillions(t.booksProRataCOP)}`);

          return (
            <div className="sm:text-right tabular-nums space-y-0.5">
              <div
                className={cn(
                  'font-display text-sm font-bold tabular-nums sm:whitespace-nowrap',
                  inv > 0 ? 'text-primary' : 'text-fg-subtle',
                )}
              >
                {inv > 0 ? fmtCOP(inv) : '$0'}
              </div>
              {parts.length > 0 ? (
                <div className="text-[10.5px] text-fg-muted">{parts.join(' · ')}</div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'expediente',
        header: 'Expediente',
        enableSorting: false,
        cell: ({ row }) => (
          <div data-stack-full="true" className="flex items-center sm:justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              rightIcon={<ExternalLink aria-hidden="true" />}
              onClick={() => openDocenteSheet(row.original)}
            >
              Ver 360°
            </Button>
          </div>
        ),
      },
    ],
    [openDocenteSheet],
  );

  const facultyColumns = useMemo<ColumnDef<FacultyAnalyticsRow>[]>(
    () => [
      {
        id: 'unidad_academica',
        header: 'Unidad Académica Oficial',
        accessorFn: (row) => row.facultad,
        cell: ({ row }) => {
          const f = row.original;
          const isSelected = selectedFaculty === f.facultad;
          return (
            <div className="min-w-0 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setSelectedFaculty(f.facultad);
                  setActiveTab('directorio');
                }}
                className="text-left font-semibold text-fg hover:text-primary transition-colors duration-fast focus-visible:outline-none focus-visible:underline break-words"
              >
                {f.facultad}
              </button>
              {isSelected ? (
                <Badge tone="primary" size="sm">
                  Filtrada
                </Badge>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'planta_docente',
        header: 'Docentes',
        accessorFn: (row) => row.docentes,
        cell: ({ row }) => (
          <div className="tabular-nums space-y-0.5">
            <div className="font-semibold text-fg">{row.original.docentes.toLocaleString('es-CO')}</div>
            <div className="text-[11px] text-fg-muted">
              {row.original.activos.toLocaleString('es-CO')} con prod.
            </div>
          </div>
        ),
      },
      {
        id: 'apc_unidad',
        header: 'Pagos APC',
        accessorFn: (row) => row.apcCOP,
        cell: ({ row }) => (
          <div className="tabular-nums space-y-0.5">
            <Badge tone="primary" size="sm" className="tabular-nums">
              {row.original.apcCount} art. ({row.original.scopusCount} Scopus)
            </Badge>
            <div className="text-[11px] text-fg-muted">${row.original.apcM.toFixed(1)}M COP</div>
          </div>
        ),
      },
      {
        id: 'traducciones_unidad',
        header: 'Traducciones',
        accessorFn: (row) => row.tradCOP,
        cell: ({ row }) => (
          <div className="tabular-nums space-y-0.5">
            <Badge tone="info" size="sm" className="tabular-nums">
              {row.original.tradCount} ord.
            </Badge>
            <div className="text-[11px] text-fg-muted">${row.original.tradM.toFixed(1)}M COP</div>
          </div>
        ),
      },
      {
        id: 'libros_unidad',
        header: 'Libros USB',
        accessorFn: (row) => row.librosCOP,
        cell: ({ row }) => (
          <div className="tabular-nums space-y-0.5">
            <Badge tone="warning" size="sm" className="tabular-nums">
              {row.original.librosCount} obras
            </Badge>
            <div className="text-[11px] text-fg-muted">${row.original.librosM.toFixed(1)}M COP</div>
          </div>
        ),
      },
      {
        id: 'inversion_unidad',
        header: 'Inversión Total (COP)',
        accessorFn: (row) => row.totalCOP,
        cell: ({ row }) => (
          <div className="sm:text-right tabular-nums space-y-0.5">
            <div className="font-display text-sm font-bold text-primary sm:whitespace-nowrap">
              {fmtCOP(row.original.totalCOP)}
            </div>
            <div className="text-[11px] text-fg-muted">
              {row.original.sharePct.toFixed(1)}% del total · media{' '}
              {fmtMillions(row.original.avgPerActiveCOP)}
            </div>
          </div>
        ),
      },
      {
        id: 'explorar',
        header: 'Acción',
        enableSorting: false,
        cell: ({ row }) => (
          <div data-stack-full="true" className="flex items-center sm:justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              rightIcon={<ArrowUpRight aria-hidden="true" />}
              onClick={() => {
                setSelectedFaculty(row.original.facultad);
                setActiveTab('directorio');
              }}
            >
              Ver docentes
            </Button>
          </div>
        ),
      },
    ],
    [selectedFaculty],
  );

  /* ─── Initial Loading / Error Guards ────────────────────────────────────── */

  if (isLoading && allDocentes.length === 0) {
    return (
      <MetrikPageShell>
        <MetrikLoadingState kpiCount={4} rows={8} />
      </MetrikPageShell>
    );
  }

  const activeFilterSummary = (
    <span>
      Mostrando <strong>{filteredDocentes.length.toLocaleString('es-CO')}</strong> de{' '}
      {allDocentes.length.toLocaleString('es-CO')} investigadores
      {selectedYear !== 'all' ? ` · Vigencia ${selectedYear}` : ''}
      {selectedCampus !== 'all' ? ` · Sede ${selectedCampus}` : ''}
      {selectedFaculty !== 'all' ? ` · ${selectedFaculty}` : ''}
      {selectedService !== 'all' ? ` · ${SERVICE_LABELS[selectedService]}` : ''}
      {purityFilter !== 'all' ? ` · ${PURITY_FILTER_LABELS[purityFilter]}` : ''}
    </span>
  );

  const selectedDocentePurityMeta = selectedDocente
    ? resolveDocentePurityMeta(selectedDocente)
    : null;

  const selectedDocenteSupportCount = selectedDocente
    ? (selectedDocente.mentorias?.count || 0) +
      (selectedDocente.certificados?.count || 0) +
      (selectedDocente.jornadas?.count || 0) +
      (selectedDocente.similitud?.count || 0) +
      (selectedDocente.articulos?.count || 0)
    : 0;

  return (
    <MetrikPageShell>
      {/* 1. Cabecera Ejecutiva Metri-K + Compartir Vista + Exportación Dinámica */}
      <MetrikPageHeader
        eyebrow="INTELIGENCIA EJECUTIVA · EXPEDIENTE DOCENTE 360°"
        badgeText="Inversión Consolidada"
        badgeTone="primary"
        title="Docentes 360° y Retorno Científico"
        description="Trazabilidad nominal por investigador de pagos APC, traducciones ENAGO, libros Unisimón, mentorías, certificados e impacto Scopus."
        metadata={
          <span className="font-mono text-[11px] tabular-nums text-fg-muted">
            {(masterData.summary?.totalDocentes || allDocentes.length).toLocaleString('es-CO')}{' '}
            docentes · {(masterData.summary?.withCedula || 0).toLocaleString('es-CO')} CC ·{' '}
            {(masterData.summary?.withScopusAuId || 0).toLocaleString('es-CO')} AU-ID ·{' '}
            {(masterData.summary?.withOrcid || 0).toLocaleString('es-CO')} ORCID
          </span>
        }
        actions={
          <>
            {isAdmin ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={isRunningPurityAudit}
                leftIcon={<ShieldCheck aria-hidden="true" />}
                onClick={() => void handleRunPurityAudit()}
              >
                Depurar Homónimos (GRID + AF-ID)
              </Button>
            ) : null}
            <MetrikShareViewButton
              title="Docentes 360° e Inversión Acumulada — Unisimón"
              summaryText={`Corte Docentes 360° (${selectedYear === 'all' ? 'Histórico completo' : `Vigencia ${selectedYear}`}) · ${filteredDocentes.length.toLocaleString('es-CO')} investigadores · Inversión ${fmtMillions(kpis.invTotal)} COP.`}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={isRefreshing}
              leftIcon={<RefreshCw aria-hidden="true" />}
              onClick={() => void loadDocentes(true)}
            >
              Actualizar
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={isExporting}
              leftIcon={<Download aria-hidden="true" />}
              onClick={() => void handleExportExcel()}
            >
              Exportar Matriz 360°
            </Button>
          </>
        }
      />

      {loadError && allDocentes.length === 0 ? (
        <MetrikErrorState
          title="No se pudo cargar Docentes 360°"
          message={loadError}
          onRetry={() => void loadDocentes(true)}
        />
      ) : null}

      {/* 2. Filtro Táctil de Vigencia + 4 KPIs Reactivos + Barra Proporcional Interactiva */}
      <MetrikChipFilterBar
        items={yearChipItems}
        value={selectedYear}
        onChange={setSelectedYear}
        ariaLabel="Filtrar inversión y producción por vigencia"
      />

      <MetrikKpiStrip columns={4} items={kpiItems} />

      {portfolioSummary.total > 0 ? (
        <Card className="w-full max-w-full min-w-0 rounded-xl bg-surface shadow-xs">
          <CardContent className="px-4 py-3.5 sm:px-5 sm:py-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-mono text-[10.5px] uppercase tracking-widest text-fg-subtle">
                  COMPOSICIÓN DEL PORTAFOLIO FINANCIERO
                </span>
                <Badge tone="neutral" size="sm" className="tabular-nums">
                  {fmtCOP(portfolioSummary.total)}
                </Badge>
              </div>
              <span className="text-xs text-fg-muted">
                Pulsa un rubro para filtrar investigadores por línea de inversión
              </span>
            </div>

            <MetrikSegmentedBar
              segments={portfolioSummary.items}
              showLegend={false}
              ariaLabel="Peso proporcional de inversión en APC, Traducciones y Libros"
            />

            <div className="flex flex-wrap items-center gap-2">
              {portfolioSummary.items.map((seg) => {
                const isSelected = selectedService === seg.serviceKey;
                return (
                  <button
                    key={seg.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() =>
                      setSelectedService((prev) =>
                        prev === seg.serviceKey ? 'all' : seg.serviceKey,
                      )
                    }
                    className={cn(
                      'inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs transition-colors duration-fast tabular-nums',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      isSelected
                        ? 'border-primary bg-primary-soft/45 text-fg font-semibold'
                        : 'border-border bg-bg/60 text-fg-muted hover:bg-surface-muted/70 hover:text-fg',
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn('size-2 rounded-full shrink-0', seg.dotClass)}
                    />
                    <span className="font-medium text-fg">{seg.label}</span>
                    <span className="font-mono text-[11px] text-fg-subtle">
                      {seg.detail}
                    </span>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>
      ) : null}

      <MetrikActiveFilterBar
        visible={hasActiveFilters}
        summary={activeFilterSummary}
        onReset={resetAllFilters}
      />

      {/* 3. Navegación de 2 Pestañas (Directorio Operativo + Analítica por Unidad Académica) */}
      <Tabs
        value={activeTab}
        onValueChange={(val) => setActiveTab(val as DocenteTabValue)}
        className="w-full min-w-0 space-y-4"
      >
        <MetrikScrollableTabsList>
          <TabsTrigger value="directorio" className="gap-2">
            <Users className="size-4" aria-hidden="true" />
            <span>Directorio e Inversión por Docente</span>
            <Badge tone="neutral" size="sm" className="tabular-nums">
              {filteredDocentes.length.toLocaleString('es-CO')}
            </Badge>
          </TabsTrigger>
          <TabsTrigger value="analitica" className="gap-2">
            <Building2 className="size-4" aria-hidden="true" />
            <span>Analítica por Facultad y Top 12</span>
            <Badge tone="neutral" size="sm" className="tabular-nums">
              {OFFICIAL_FACULTIES.length}
            </Badge>
          </TabsTrigger>
        </MetrikScrollableTabsList>

        {/* TAB 1: DIRECTORIO NOMINAL */}
        <TabsContent value="directorio" className="min-w-0 space-y-4">
          <MetrikSectionCard
            eyebrow="ESTADO DE CUENTA INDIVIDUAL"
            title="Directorio Maestro de Docentes Investigadores"
            description="Consulta cruzada por cédula, correo, ORCID y AU-ID Scopus sobre los 8 módulos misionales del Departamento de Publicaciones."
          >
            <div className="space-y-4 min-w-0">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 min-w-0">
                <div className="space-y-1 min-w-0">
                  <Label
                    htmlFor="docentes-filter-sede"
                    className="font-mono text-[10.5px] uppercase tracking-wider text-fg-subtle"
                  >
                    Sede institucional
                  </Label>
                  <Select value={selectedCampus} onValueChange={setSelectedCampus}>
                    <SelectTrigger id="docentes-filter-sede" className="w-full">
                      <SelectValue placeholder="Ambas sedes" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Ambas Sedes (Barranquilla y Cúcuta)</SelectItem>
                      <SelectItem value="Barranquilla">Sede Barranquilla</SelectItem>
                      <SelectItem value="Cúcuta">Sede Cúcuta</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1 min-w-0">
                  <Label
                    htmlFor="docentes-filter-facultad"
                    className="font-mono text-[10.5px] uppercase tracking-wider text-fg-subtle"
                  >
                    Facultad / Unidad oficial
                  </Label>
                  <Select value={selectedFaculty} onValueChange={setSelectedFaculty}>
                    <SelectTrigger id="docentes-filter-facultad" className="w-full">
                      <SelectValue placeholder="Todas las facultades" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todas las Unidades Académicas</SelectItem>
                      {OFFICIAL_FACULTIES.map((fac) => (
                        <SelectItem key={fac} value={fac}>
                          {fac}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1 min-w-0">
                  <Label
                    htmlFor="docentes-filter-servicio"
                    className="font-mono text-[10.5px] uppercase tracking-wider text-fg-subtle"
                  >
                    Tipo de apoyo / servicio
                  </Label>
                  <Select
                    value={selectedService}
                    onValueChange={(val) => setSelectedService(val as ServiceFilterValue)}
                  >
                    <SelectTrigger id="docentes-filter-servicio" className="w-full">
                      <SelectValue placeholder="Tipo de servicio" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">
                        Directorio Completo ({yearScopedDocentes.length.toLocaleString('es-CO')})
                      </SelectItem>
                      <SelectItem value="con_actividad">
                        Con Producción / Servicios ({activeCountInYear.toLocaleString('es-CO')})
                      </SelectItem>
                      <SelectItem value="con_inversion">Con Gasto Financiero (&gt; $0 COP)</SelectItem>
                      <SelectItem value="apc">Con Pagos APC</SelectItem>
                      <SelectItem value="traducciones">Con Traducciones ENAGO</SelectItem>
                      <SelectItem value="libros">Con Libros Unisimón</SelectItem>
                      <SelectItem value="mentorias">Con Mentorías Científicas</SelectItem>
                      <SelectItem value="certificados">Con Certificados Minciencias</SelectItem>
                      <SelectItem value="jornadas">Con Jornadas de Capacitación</SelectItem>
                      <SelectItem value="similitud">Con Revisión Compilatio</SelectItem>
                      <SelectItem value="con_h_index">Con Índice h Scopus (&gt; 0)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1 min-w-0">
                  <Label
                    htmlFor="docentes-filter-pureza"
                    className="font-mono text-[10.5px] uppercase tracking-wider text-fg-subtle"
                  >
                    Pureza de afiliación
                  </Label>
                  <Select
                    value={purityFilter}
                    onValueChange={(val) => setPurityFilter(val as PurityFilterValue)}
                  >
                    <SelectTrigger id="docentes-filter-pureza" className="w-full">
                      <SelectValue placeholder="Pureza de afiliación" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Toda Pureza de Afiliación</SelectItem>
                      <SelectItem value="verificada">Verificada Fuerte (AF-ID / GRID)</SelectItem>
                      <SelectItem value="con_grid_dimensions">
                        Respaldados por GRID Dimensions
                      </SelectItem>
                      <SelectItem value="con_pendientes">
                        Con Pendientes de Revisión / Homónimos
                      </SelectItem>
                      <SelectItem value="sin_identificadores">
                        Sin Identificadores Externos
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1 min-w-0">
                  <Label
                    htmlFor="docentes-filter-orden"
                    className="font-mono text-[10.5px] uppercase tracking-wider text-fg-subtle"
                  >
                    Criterio de ordenamiento
                  </Label>
                  <Select
                    value={sortBy}
                    onValueChange={(val) => setSortBy(val as SortByValue)}
                  >
                    <SelectTrigger id="docentes-filter-orden" className="w-full">
                      <SelectValue placeholder="Ordenar por" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="inversion">Mayor Inversión COP</SelectItem>
                      <SelectItem value="h_index">Mayor Índice h Scopus</SelectItem>
                      <SelectItem value="apc">Más Artículos APC</SelectItem>
                      <SelectItem value="libros">Más Libros Unisimón</SelectItem>
                      <SelectItem value="traducciones">Más Traducciones ENAGO</SelectItem>
                      <SelectItem value="citas">Más Citas Scopus</SelectItem>
                      <SelectItem value="nombre">Alfabético (A–Z)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <MetrikDataTable
                stackOnMobile
                pageSize={20}
                resetKey={`${selectedYear}|${selectedCampus}|${selectedFaculty}|${selectedService}|${purityFilter}|${sortBy}`}
                searchFn={searchDocenteRow}
                searchPlaceholder="Buscar docente por nombre, cédula, correo, ORCID, AU-ID o facultad..."
                searchAriaLabel="Buscar docente investigador"
                columns={docenteColumns}
                data={rankedFilteredDocentes}
                onClearFilters={hasActiveFilters ? resetAllFilters : undefined}
                emptyTitle="No se encontraron docentes con estos criterios"
                emptyDescription="Prueba restableciendo los filtros activos de vigencia, facultad, sede o servicio."
              />
            </div>
          </MetrikSectionCard>
        </TabsContent>

        {/* TAB 2: ANALÍTICA POR FACULTAD Y TOP 12 */}
        <TabsContent value="analitica" className="min-w-0 space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-w-0">
            <div className="lg:col-span-7 min-w-0">
              <MetrikSectionCard
                eyebrow="CONCENTRACIÓN PRESUPUESTAL"
                title={`Inversión Apilada por Unidad Académica ($M COP · ${selectedYear === 'all' ? 'Histórico' : selectedYear})`}
                description="Suma atribuida de pagos APC, traducciones ENAGO y órdenes de compra de libros DataWave por facultad oficial."
                className="h-full"
              >
                <div className="h-64 sm:h-80 w-full min-w-0">
                  <ResponsiveContainer
                    width="100%"
                    height="100%"
                    minWidth={0}
                    initialDimension={{ width: 520, height: 280 }}
                  >
                    <BarChart
                      data={facultyAnalytics}
                      layout="vertical"
                      margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        horizontal={false}
                        stroke={METRIK_CHART_COLORS.border}
                      />
                      <XAxis
                        type="number"
                        unit="M"
                        tick={METRIK_CHART_AXIS_TICK}
                        stroke={METRIK_CHART_COLORS.border}
                      />
                      <YAxis
                        dataKey="shortLabel"
                        type="category"
                        width={112}
                        tick={METRIK_CHART_AXIS_TICK}
                        stroke={METRIK_CHART_COLORS.border}
                      />
                      <Tooltip
                        contentStyle={METRIK_CHART_TOOLTIP_STYLE}
                        formatter={(val, name) => [
                          `$${Number(val ?? 0).toFixed(1)}M COP`,
                          String(name),
                        ]}
                        labelFormatter={(label, payload) => {
                          const first = payload?.[0]?.payload as FacultyAnalyticsRow | undefined;
                          return first?.facultad ?? String(label);
                        }}
                      />
                      <Legend />
                      <Bar
                        dataKey="apcM"
                        stackId="inv"
                        name="Pagos APC"
                        fill={METRIK_CHART_COLORS.teal}
                      />
                      <Bar
                        dataKey="tradM"
                        stackId="inv"
                        name="Traducciones ENAGO"
                        fill={METRIK_CHART_COLORS.blue}
                      />
                      <Bar
                        dataKey="librosM"
                        stackId="inv"
                        name="Libros Unisimón"
                        fill={METRIK_CHART_COLORS.amber}
                        radius={[0, 4, 4, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </MetrikSectionCard>
            </div>

            <div className="lg:col-span-5 min-w-0">
              <MetrikCrossFilterCard
                eyebrow="CROSS-FILTERING · UNIDAD ACADÉMICA"
                title="Participación por Facultad Oficial"
                icon={<Building2 aria-hidden="true" />}
                rows={facultyCrossFilterRows}
                selectedId={selectedFaculty === 'all' ? null : selectedFaculty}
                onSelect={(fac) =>
                  setSelectedFaculty((prev) => (prev === fac ? 'all' : fac))
                }
                className="h-full"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
            <MetrikCrossFilterCard
              eyebrow="CROSS-FILTERING · SEDE INSTITUCIONAL"
              title="Distribución por Sede"
              icon={<MapPin aria-hidden="true" />}
              rows={campusCrossFilterRows}
              selectedId={selectedCampus === 'all' ? null : selectedCampus}
              onSelect={(sede) =>
                setSelectedCampus((prev) => (prev === sede ? 'all' : sede))
              }
            />

            <MetrikCrossFilterCard
              eyebrow="CROSS-FILTERING · AUDITORÍA ANTI-HOMÓNIMOS"
              title="Pureza de Afiliación Institucional"
              icon={<ShieldCheck aria-hidden="true" />}
              rows={purityCrossFilterRows}
              selectedId={purityFilter === 'all' ? null : purityFilter}
              onSelect={(id) =>
                setPurityFilter((prev) =>
                  prev === id ? 'all' : (id as PurityFilterValue),
                )
              }
            />
          </div>

          <MetrikSectionCard
            eyebrow="CONCILIACIÓN EJECUTIVA"
            title="Matriz Consolidada por las 6 Unidades Académicas Oficiales"
            description="Selecciona cualquier unidad para abrir sus docentes filtrados directamente en el directorio nominal."
          >
            <MetrikDataTable
              stackOnMobile
              hideToolbar
              pageSize={10}
              resetKey={`fac-matrix|${selectedYear}|${selectedCampus}|${selectedFaculty}|${selectedService}|${purityFilter}`}
              columns={facultyColumns}
              data={facultyAnalytics}
            />
          </MetrikSectionCard>

          <MetrikSectionCard
            eyebrow="PODIO INSTITUCIONAL"
            title={
              selectedYear === 'all'
                ? 'Top 12 Investigadores por Inversión Institucional Acumulada'
                : `Top 12 Investigadores por Inversión (${selectedYear})`
            }
            description="Pulsa cualquier tarjeta para abrir el Expediente 360° individual del investigador."
          >
            {top12Investment.length === 0 ? (
              <EmptyState
                icon={<Users aria-hidden="true" />}
                title="Sin investigadores para este corte"
                description="Ajusta los filtros activos para visualizar el ranking de inversión."
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 min-w-0">
                {top12Investment.map((d, idx) => {
                  const hVal =
                    d.authorMetrics?.hIndexScopus ?? d.authorMetrics?.hIndexUnisimon ?? null;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => openDocenteSheet(d)}
                      className={cn(
                        'min-w-0 rounded-xl border p-4 text-left flex flex-col justify-between gap-3 transition-colors duration-fast',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        idx < 3
                          ? 'border-primary/45 bg-primary-soft/20 hover:bg-primary-soft/35'
                          : 'border-border bg-surface hover:bg-surface-muted/60',
                      )}
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <Badge
                            tone={idx < 3 ? 'primary' : 'neutral'}
                            size="sm"
                            className="font-mono tabular-nums"
                          >
                            #{idx + 1} Institucional
                          </Badge>
                          <span className="font-display text-base font-bold tabular-nums text-fg">
                            {fmtMillions(d.totals?.investmentCOP || 0)}
                          </span>
                        </div>
                        <div className="font-display text-sm font-semibold text-fg line-clamp-2">
                          {d.name}
                        </div>
                        <div className="text-xs text-fg-muted truncate">
                          {d.faculty} · {d.campus}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 tabular-nums">
                        {hVal != null && hVal > 0 ? (
                          <Badge tone="info" size="sm" className="font-mono tabular-nums">
                            h = {hVal}
                          </Badge>
                        ) : null}
                        {d.apc.count > 0 ? (
                          <Badge tone="primary" size="sm" className="tabular-nums">
                            APC: {d.apc.count} ({d.apc.scopusCount} Scopus)
                          </Badge>
                        ) : null}
                        {d.translations.count > 0 ? (
                          <Badge tone="info" size="sm" className="tabular-nums">
                            Trad: {d.translations.count}
                          </Badge>
                        ) : null}
                        {d.books.count > 0 ? (
                          <Badge tone="warning" size="sm" className="tabular-nums">
                            Libros: {d.books.count}
                          </Badge>
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </MetrikSectionCard>
        </TabsContent>
      </Tabs>

      {/* 4. EXPEDIENTE INDIVIDUAL DOCENTE 360° (Bottom Sheet Móvil / Side Drawer XL Escritorio) */}
      <MetrikResponsiveSheet
        open={Boolean(selectedDocente)}
        onOpenChange={(open) => {
          if (!open) setSelectedDocenteId(null);
        }}
        desktopClassName="sm:max-w-3xl"
        eyebrow={
          selectedDocente
            ? `EXPEDIENTE DOCENTE 360° · ${selectedDocente.campus.toUpperCase()}${selectedYear !== 'all' ? ` · VIGENCIA ${selectedYear}` : ''}`
            : 'EXPEDIENTE DOCENTE 360°'
        }
        title={selectedDocente?.name ?? 'Investigador'}
        description={
          selectedDocente ? (
            <span className="flex flex-wrap items-center gap-1.5 mt-1">
              <Badge tone="neutral" size="sm">
                {selectedDocente.faculty}
              </Badge>
              {selectedDocente.categoryMinciencias ? (
                <Badge tone="info" size="sm">
                  {selectedDocente.categoryMinciencias}
                </Badge>
              ) : null}
              {selectedDocente.groupName ? (
                <span className="text-xs text-fg-muted">{selectedDocente.groupName}</span>
              ) : null}
            </span>
          ) : undefined
        }
        footer={
          selectedDocente ? (
            <div className="w-full flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
              <MetrikNativeShareButton
                title={`Expediente Docente 360° — ${selectedDocente.name}`}
                text={`Docente: ${selectedDocente.name} (${selectedDocente.faculty} · Sede ${selectedDocente.campus}) | Inversión ${selectedYear === 'all' ? 'Acumulada' : selectedYear}: ${fmtCOP(selectedDocente.totals?.investmentCOP || 0)} | APC: ${selectedDocente.apc.count} art. (${selectedDocente.apc.scopusCount} en Scopus, ${selectedDocente.apc.citations} citas) | Traducciones ENAGO: ${selectedDocente.translations.count} | Libros Unisimón: ${selectedDocente.books.count}${selectedDocente.authorMetrics?.hIndexScopus != null ? ` | Índice h Scopus: ${selectedDocente.authorMetrics.hIndexScopus}` : ''}.`}
                url={typeof window !== 'undefined' ? window.location.href : undefined}
                label="Compartir ficha 360°"
                variant="secondary"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSelectedDocenteId(null)}
              >
                Cerrar expediente
              </Button>
            </div>
          ) : undefined
        }
      >
        {selectedDocente ? (
          <div className="space-y-4 min-w-0">
            {/* Identificadores nominales y enlaces externos verificables */}
            <div className="rounded-xl border border-border bg-surface-muted/40 px-3.5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-fg-muted">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 min-w-0">
                {selectedDocente.docId ? (
                  <span>
                    <strong className="text-fg">Cédula / ID:</strong>{' '}
                    <span className="font-mono tabular-nums">{selectedDocente.docId}</span>
                  </span>
                ) : null}
                {selectedDocente.email ? (
                  <span className="break-all">
                    <strong className="text-fg">Correo:</strong> {selectedDocente.email}
                  </span>
                ) : null}
                {selectedDocente.program ? (
                  <span>
                    <strong className="text-fg">Programa:</strong> {selectedDocente.program}
                  </span>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {selectedDocente.scopusAuthorId ? (
                  <a
                    href={`https://www.scopus.com/authid/detail.uri?authorId=${selectedDocente.scopusAuthorId}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 py-1 font-mono text-[11px] font-semibold text-info hover:border-border-strong transition-colors duration-fast"
                  >
                    <span>AU-ID {selectedDocente.scopusAuthorId}</span>
                    <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                  </a>
                ) : null}
                {selectedDocente.orcid ? (
                  <a
                    href={formatOrcidHref(selectedDocente.orcid)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 py-1 font-mono text-[11px] font-semibold text-primary hover:border-border-strong transition-colors duration-fast"
                  >
                    <span>ORCID</span>
                    <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                  </a>
                ) : null}
              </div>
            </div>

            {/* KPIs Financieros + Comparativa vs. Promedio de su Facultad */}
            <MetrikKpiStrip
              columns={4}
              items={[
                {
                  id: 'doc-inv',
                  label: 'Inversión Atribuida',
                  value: fmtCOP(selectedDocente.totals?.investmentCOP || 0),
                  hint:
                    selectedDocenteFacultyStats && selectedDocenteFacultyStats.benchmarkCOP > 0
                      ? `Media fac. (activos): ${fmtMillions(selectedDocenteFacultyStats.benchmarkCOP)}${
                          selectedDocenteFacultyStats.deltaPct != null
                            ? ` (${selectedDocenteFacultyStats.deltaPct >= 0 ? '+' : ''}${selectedDocenteFacultyStats.deltaPct.toFixed(0)}%)`
                            : ''
                        }`
                      : `${selectedDocente.totals?.activeModulesCount || 0} de 8 módulos activos`,
                  badge: {
                    text: `${selectedDocente.totals?.activeModulesCount || 0}/8 mód.`,
                    tone: 'primary',
                  },
                },
                {
                  id: 'doc-apc',
                  label: `Pagos APC (${selectedDocente.apc?.count || 0})`,
                  value: fmtCOP(selectedDocente.totals?.apcCOP || 0),
                  hint: `${selectedDocente.apc?.scopusCount || 0} en Scopus · ${(selectedDocente.apc?.citations || 0).toLocaleString('es-CO')} citas`,
                },
                {
                  id: 'doc-trad',
                  label: `Traducciones (${selectedDocente.translations?.count || 0})`,
                  value: fmtCOP(selectedDocente.totals?.translationsCOP || 0),
                  hint: `USD ${(selectedDocente.totals?.translationsUSD || 0).toLocaleString('es-CO')} · ${(selectedDocente.translations?.words || 0).toLocaleString('es-CO')} pal.`,
                },
                {
                  id: 'doc-books',
                  label: `Libros USB (${selectedDocente.books?.count || 0})`,
                  value: fmtCOP(selectedDocente.totals?.booksProRataCOP || 0),
                  hint: `${selectedDocente.books?.asAuthor || 0} autor · ${selectedDocente.books?.asEditorCompiler || 0} ed./comp.`,
                },
              ]}
            />

            {(selectedDocente.totals?.investmentCOP || 0) > 0 ? (
              <MetrikSegmentedBar
                segments={selectedDocenteSegments}
                ariaLabel="Distribución de inversión del investigador"
              />
            ) : null}

            {/* Impacto Bibliométrico Scopus / Unisimón */}
            {selectedDocente.authorMetrics &&
            (selectedDocente.authorMetrics.hIndexScopus != null ||
              (selectedDocente.authorMetrics.unisimonDocsTotal || 0) > 0) ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 rounded-xl border border-border bg-surface p-3.5 tabular-nums">
                <div className="min-w-0 space-y-0.5">
                  <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                    Índice h Scopus
                  </div>
                  <div className="font-display text-lg font-bold text-fg">
                    {selectedDocente.authorMetrics.hIndexScopus ??
                      selectedDocente.authorMetrics.hIndexUnisimon ??
                      0}
                  </div>
                  <div className="text-[11px] text-fg-muted">
                    h Unisimón: {selectedDocente.authorMetrics.hIndexUnisimon ?? 0}
                  </div>
                </div>

                <div className="min-w-0 space-y-0.5">
                  <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                    Índice i10 USB
                  </div>
                  <div className="font-display text-lg font-bold text-fg">
                    {selectedDocente.authorMetrics.i10IndexUnisimon ?? 0}
                  </div>
                  <div className="text-[11px] text-fg-muted">obras ≥ 10 citas</div>
                </div>

                <div className="min-w-0 space-y-0.5">
                  <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                    Citas Scopus
                  </div>
                  <div className="font-display text-lg font-bold text-fg">
                    {(selectedDocente.authorMetrics.scopusCitationsTotal || 0).toLocaleString(
                      'es-CO',
                    )}
                  </div>
                  <div className="text-[11px] text-fg-muted">
                    {selectedDocente.authorMetrics.citesPerDocUnisimon ?? 0} citas/art. USB
                  </div>
                </div>

                <div className="min-w-0 space-y-0.5">
                  <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                    Red y Trayectoria
                  </div>
                  <div className="font-display text-base font-bold text-fg truncate">
                    {selectedDocente.authorMetrics.coauthorsCount
                      ? `${selectedDocente.authorMetrics.coauthorsCount.toLocaleString('es-CO')} coautores`
                      : `${selectedDocente.authorMetrics.unisimonDocsTotal ?? 0} docs USB`}
                  </div>
                  <div className="text-[11px] text-fg-muted truncate">
                    {selectedDocente.authorMetrics.pubRange || 'Filiación Unisimón'}
                  </div>
                </div>
              </div>
            ) : null}

            {/* Auditoría Anti-Homónimos y Anclajes Verificados */}
            {selectedDocentePurityMeta ? (
              <div className="rounded-xl border border-border bg-surface p-3.5 space-y-3 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <ShieldCheck className="size-4 text-primary shrink-0" aria-hidden="true" />
                    <h4 className="font-display text-sm font-semibold text-fg">
                      Auditoría Anti-Homónimos y Anclajes Verificados
                    </h4>
                  </div>
                  <Badge tone={selectedDocentePurityMeta.badgeTone} size="sm">
                    {selectedDocentePurityMeta.tierLabel}
                  </Badge>
                </div>

                <div className="space-y-1.5 min-w-0">
                  <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                    Identificadores e Instituciones Ancladas (Colombia)
                  </div>
                  {selectedDocentePurityMeta.anchors.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {selectedDocentePurityMeta.anchors.map((anc) => (
                        <Badge
                          key={anc}
                          tone={ANCHOR_BADGE_TONES[anc]}
                          size="sm"
                          className="font-mono"
                        >
                          {anc}
                        </Badge>
                      ))}
                      {selectedDocentePurityMeta.anchors.includes('GRID Dimensions') ? (
                        <span className="font-mono text-[11px] text-fg-muted tabular-nums">
                          grid.441873.d · grid.1081854.31
                        </span>
                      ) : null}
                      {selectedDocentePurityMeta.anchors.includes('AF-ID Scopus') ? (
                        <span className="font-mono text-[11px] text-fg-muted tabular-nums">
                          AF-ID 60106970
                        </span>
                      ) : null}
                      {selectedDocentePurityMeta.anchors.includes('ROR OpenAlex') ? (
                        <span className="font-mono text-[11px] text-fg-muted tabular-nums">
                          ROR 02njbw696
                        </span>
                      ) : null}
                    </div>
                  ) : (
                    <p className="text-xs text-fg-muted">
                      Sin anclajes externos verificados aún (AF-ID Scopus, GRID Dimensions, ORCID o
                      ROR OpenAlex).
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 tabular-nums">
                  <div className="rounded-lg border border-border bg-surface-muted/40 px-3 py-2 min-w-0">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                      Obras Confirmadas
                    </div>
                    <div className="font-display text-base font-bold text-primary">
                      {selectedDocentePurityMeta.confirmedWorksCount.toLocaleString('es-CO')}
                    </div>
                    <div className="text-[11px] text-fg-muted">
                      Filiación Unisimón Colombia
                    </div>
                  </div>

                  <div className="rounded-lg border border-border bg-surface-muted/40 px-3 py-2 min-w-0">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                      En Revisión
                    </div>
                    <div className="font-display text-base font-bold text-fg">
                      {selectedDocentePurityMeta.pendingReviewCount.toLocaleString('es-CO')}
                    </div>
                    <div className="text-[11px] text-fg-muted">
                      Inicial ambigua / confirmar
                    </div>
                  </div>

                  <div className="rounded-lg border border-border bg-surface-muted/40 px-3 py-2 min-w-0">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                      Homónimos Descartados
                    </div>
                    <div className="font-display text-base font-bold text-fg">
                      {selectedDocentePurityMeta.rejectedHomonymCount.toLocaleString('es-CO')}
                    </div>
                    <div className="text-[11px] text-fg-muted">
                      Nombre incompatible / Caracas
                    </div>
                  </div>
                </div>
              </div>
            ) : null}

            {/* 5 Sub-secciones del Expediente 360° */}
            <Tabs
              value={modalSection}
              onValueChange={(val) => setModalSection(val as SheetSectionValue)}
              className="w-full min-w-0 space-y-3"
            >
              <MetrikScrollableTabsList>
                <TabsTrigger value="resumen">Vista Consolidada</TabsTrigger>
                <TabsTrigger value="apc" className="tabular-nums">
                  Pagos APC ({selectedDocente.apc?.count || 0})
                </TabsTrigger>
                <TabsTrigger value="traducciones" className="tabular-nums">
                  Traducciones ({selectedDocente.translations?.count || 0})
                </TabsTrigger>
                <TabsTrigger value="libros" className="tabular-nums">
                  Libros USB ({selectedDocente.books?.count || 0})
                </TabsTrigger>
                <TabsTrigger value="acompanamiento" className="tabular-nums">
                  Acompañamiento ({selectedDocenteSupportCount})
                </TabsTrigger>
              </MetrikScrollableTabsList>

              {/* Sub-tab 1: Resumen de los 8 módulos */}
              <TabsContent value="resumen" className="min-w-0">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  {[
                    {
                      key: 'apc',
                      icon: <Receipt className="size-4 text-primary" aria-hidden="true" />,
                      title: 'Pagos APC',
                      val: `${selectedDocente.apc?.count || 0} artículos (${selectedDocente.apc?.q1 || 0} Q1 · ${selectedDocente.apc?.q2 || 0} Q2)`,
                    },
                    {
                      key: 'trad',
                      icon: <Languages className="size-4 text-info" aria-hidden="true" />,
                      title: 'Traducciones ENAGO',
                      val: `${selectedDocente.translations?.count || 0} encargos (${(selectedDocente.translations?.words || 0).toLocaleString('es-CO')} palabras)`,
                    },
                    {
                      key: 'books',
                      icon: <Library className="size-4 text-warning" aria-hidden="true" />,
                      title: 'Libros y Capítulos USB',
                      val: `${selectedDocente.books?.count || 0} obras en catálogo editorial`,
                    },
                    {
                      key: 'art',
                      icon: <GitBranch className="size-4 text-info" aria-hidden="true" />,
                      title: 'Trazabilidad de Artículos',
                      val: `${selectedDocente.articulos?.count || 0} expedientes registrados`,
                    },
                    {
                      key: 'sim',
                      icon: <FileSearch className="size-4 text-primary" aria-hidden="true" />,
                      title: 'Similitud Compilatio',
                      val: `${selectedDocente.similitud?.count || 0} auditorías${
                        selectedDocente.similitud?.avgSimilarityPct != null
                          ? ` (media ${selectedDocente.similitud.avgSimilarityPct}%)`
                          : ''
                      }`,
                    },
                    {
                      key: 'ment',
                      icon: <Handshake className="size-4 text-success" aria-hidden="true" />,
                      title: 'Mentorías Científicas',
                      val: `${selectedDocente.mentorias?.count || 0} sesiones de acompañamiento`,
                    },
                    {
                      key: 'cert',
                      icon: <Award className="size-4 text-accent" aria-hidden="true" />,
                      title: 'Certificados Minciencias',
                      val: `${selectedDocente.certificados?.count || 0} avales / certificados expedidos`,
                    },
                    {
                      key: 'jorn',
                      icon: <Presentation className="size-4 text-fg-muted" aria-hidden="true" />,
                      title: 'Jornadas de Capacitación',
                      val: `${selectedDocente.jornadas?.count || 0} participaciones (${selectedDocente.jornadas?.certifiedCount || 0} certificadas)`,
                    },
                  ].map((card) => (
                    <div
                      key={card.key}
                      className="rounded-xl border border-border bg-surface-muted/40 p-3 space-y-1 min-w-0"
                    >
                      <div className="flex items-center gap-2 font-semibold text-fg">
                        {card.icon}
                        <span>{card.title}</span>
                      </div>
                      <div className="text-fg-muted tabular-nums">{card.val}</div>
                    </div>
                  ))}
                </div>
              </TabsContent>

              {/* Sub-tab 2: Pagos APC */}
              <TabsContent value="apc" className="min-w-0">
                {(selectedDocente.apc?.items || []).length === 0 ? (
                  <EmptyState
                    icon={<Receipt aria-hidden="true" />}
                    title="Sin pagos APC registrados"
                    description="No existen solicitudes ni pagos APC asociados a este investigador en la vigencia seleccionada."
                  />
                ) : (
                  <div className="space-y-2">
                    {selectedDocente.apc.items.map((it) => (
                      <div
                        key={it.id}
                        className="rounded-xl border border-border bg-surface p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 min-w-0"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="text-xs sm:text-sm font-semibold text-fg break-words">
                            {it.title || 'Artículo sin título registrado'}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-xs text-fg-muted tabular-nums">
                            {it.year ? <span className="font-mono">{it.year}</span> : null}
                            {it.journal ? (
                              <span className="font-medium text-fg">{it.journal}</span>
                            ) : null}
                            {it.quartile ? (
                              <Badge tone="neutral" size="sm" className="font-mono">
                                {it.quartile}
                              </Badge>
                            ) : null}
                            {it.inScopus ? (
                              <Badge tone="success" size="sm" className="tabular-nums">
                                <CheckCircle2
                                  className="size-3 mr-1 inline-block"
                                  aria-hidden="true"
                                />
                                En Scopus ({(it.citations || 0).toLocaleString('es-CO')} citas)
                              </Badge>
                            ) : (
                              <Badge tone="warning" size="sm">
                                <Clock className="size-3 mr-1 inline-block" aria-hidden="true" />
                                En tránsito / prensa
                              </Badge>
                            )}
                          </div>
                        </div>
                        <div className="font-display text-sm font-bold text-primary tabular-nums sm:whitespace-nowrap shrink-0">
                          {fmtCOP(Number(it.cop) || 0)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </TabsContent>

              {/* Sub-tab 3: Traducciones ENAGO */}
              <TabsContent value="traducciones" className="min-w-0">
                {(selectedDocente.translations?.items || []).length === 0 ? (
                  <EmptyState
                    icon={<Languages aria-hidden="true" />}
                    title="Sin traducciones nominales ENAGO"
                    description="No existen órdenes de traducción o revisión de estilo asociadas en esta vigencia."
                  />
                ) : (
                  <div className="space-y-2">
                    {selectedDocente.translations.items.map((it) => (
                      <div
                        key={it.id}
                        className="rounded-xl border border-border bg-surface p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 min-w-0"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="text-xs sm:text-sm font-semibold text-fg break-words">
                            {it.code ? (
                              <span className="font-mono text-xs text-fg-subtle mr-1.5">
                                [{it.code}]
                              </span>
                            ) : null}
                            {it.title || 'Manuscrito en traducción científica'}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-muted tabular-nums">
                            {it.year ? <span className="font-mono">{it.year}</span> : null}
                            {it.service ? <span>· {it.service}</span> : null}
                            <span>· {(Number(it.words) || 0).toLocaleString('es-CO')} pal.</span>
                            {it.journal ? <span>· {it.journal}</span> : null}
                          </div>
                        </div>
                        <div className="sm:text-right tabular-nums shrink-0">
                          <div className="font-display text-sm font-bold text-info sm:whitespace-nowrap">
                            {fmtCOP(Number(it.cop) || 0)}
                          </div>
                          <div className="font-mono text-[11px] text-fg-muted">
                            USD {(Number(it.usd) || 0).toLocaleString('es-CO')}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </TabsContent>

              {/* Sub-tab 4: Libros Unisimón */}
              <TabsContent value="libros" className="min-w-0">
                {(selectedDocente.books?.items || []).length === 0 ? (
                  <EmptyState
                    icon={<BookOpen aria-hidden="true" />}
                    title="Sin libros registrados en catálogo"
                    description="No figuran obras como autor, compilador o editor en la vigencia seleccionada."
                  />
                ) : (
                  <div className="space-y-2">
                    {selectedDocente.books.items.map((b, idx) => (
                      <div
                        key={b.bookId || b.id || `${b.title ?? 'book'}-${idx}`}
                        className="rounded-xl border border-border bg-surface p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 min-w-0"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="text-xs sm:text-sm font-semibold text-fg break-words">
                            {b.title || 'Obra editorial Unisimón'}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-muted tabular-nums">
                            <span>Año: {b.year || 'S/F'}</span>
                            {Array.isArray(b.roles) && b.roles.length > 0 ? (
                              <span>
                                Rol: <strong className="text-fg">{b.roles.join(', ')}</strong>
                              </span>
                            ) : null}
                            {b.isbn ? <span className="font-mono">ISBN: {b.isbn}</span> : null}
                            {b.bongaUrl ? (
                              <a
                                href={b.bongaUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                              >
                                <span>Repositorio Bonga</span>
                                <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                              </a>
                            ) : null}
                          </div>
                        </div>
                        {(Number(b.proRataCostCOP) || 0) > 0 ? (
                          <div className="sm:text-right tabular-nums shrink-0">
                            <div className="font-display text-sm font-bold text-fg sm:whitespace-nowrap">
                              {fmtCOP(Number(b.proRataCostCOP) || 0)}
                            </div>
                            <div className="text-[11px] text-fg-muted sm:whitespace-nowrap">
                              Obra total: {fmtCOP(Number(b.totalBookCostCOP) || 0)}
                            </div>
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </TabsContent>

              {/* Sub-tab 5: Formación, Similitud, Certificados y Trazabilidad */}
              <TabsContent value="acompanamiento" className="min-w-0">
                {selectedDocenteSupportCount === 0 ? (
                  <EmptyState
                    icon={<Handshake aria-hidden="true" />}
                    title="Sin registros adicionales de acompañamiento"
                    description="No figuran mentorías, certificados, jornadas, revisiones Compilatio ni expedientes de trazabilidad en esta vigencia."
                  />
                ) : (
                  <div className="space-y-2 text-xs">
                    {(selectedDocente.mentorias?.items || []).map((m) => (
                      <div
                        key={m.id}
                        className="rounded-xl border border-border bg-surface p-3 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <Badge tone="info" size="sm" className="mr-2">
                            Mentoría
                          </Badge>
                          <span className="font-medium text-fg">
                            {m.action || 'Sesión de acompañamiento científico'}
                          </span>
                          {m.mentor ? (
                            <span className="text-fg-muted"> · Mentor(a): {m.mentor}</span>
                          ) : null}
                        </div>
                        {m.date ? (
                          <span className="font-mono text-[11px] text-fg-subtle tabular-nums">
                            {m.date}
                          </span>
                        ) : null}
                      </div>
                    ))}

                    {(selectedDocente.certificados?.items || []).map((c) => {
                      const codeLabel = c.code ?? c.consecutive;
                      const dateLabel = c.date ?? c.issueDate;
                      return (
                        <div
                          key={c.id}
                          className="rounded-xl border border-border bg-surface p-3 flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <Badge tone="accent" size="sm" className="mr-2 font-mono">
                              Certificado {codeLabel ? `#${codeLabel}` : ''}
                            </Badge>
                            <span className="font-medium text-fg">
                              {c.title || c.type || 'Aval / Certificado institucional'}
                            </span>
                            {c.status ? (
                              <span className="text-fg-muted"> ({c.status})</span>
                            ) : null}
                          </div>
                          {dateLabel ? (
                            <span className="font-mono text-[11px] text-fg-subtle tabular-nums">
                              {dateLabel}
                            </span>
                          ) : null}
                        </div>
                      );
                    })}

                    {(selectedDocente.jornadas?.items || []).map((j, idx) => (
                      <div
                        key={j.id || `${j.editionId ?? 'jornada'}-${idx}`}
                        className="rounded-xl border border-border bg-surface p-3 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="min-w-0 flex flex-wrap items-center gap-1.5">
                          <Badge tone="neutral" size="sm">
                            Jornada {j.year ?? j.editionId ?? ''}
                          </Badge>
                          <span className="font-medium text-fg">
                            {j.editionTitle || j.editionId || 'Jornada de capacitación'}
                          </span>
                          {j.hours ? (
                            <span className="text-fg-muted tabular-nums">({j.hours} h)</span>
                          ) : null}
                        </div>
                        {j.certified ? (
                          <Badge tone="success" size="sm">
                            <CheckCircle2
                              className="size-3 mr-1 inline-block"
                              aria-hidden="true"
                            />
                            Certificado obtenido
                          </Badge>
                        ) : (
                          <Badge tone="neutral" size="sm">
                            Participante
                          </Badge>
                        )}
                      </div>
                    ))}

                    {(selectedDocente.similitud?.items || []).map((s) => (
                      <div
                        key={s.id}
                        className="rounded-xl border border-border bg-surface p-3 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <Badge tone="primary" size="sm" className="mr-2">
                            Compilatio {s.year ?? ''}
                          </Badge>
                          <span className="font-medium text-fg break-words">
                            {s.title || s.fileName || 'Manuscrito auditado'}
                          </span>
                        </div>
                        <div className="font-mono text-[11px] font-semibold text-fg tabular-nums">
                          Similitud: {s.similarityPct ?? 0}%
                          {s.aiPct != null ? ` · IA: ${s.aiPct}%` : ''}
                        </div>
                      </div>
                    ))}

                    {(selectedDocente.articulos?.items || []).map((a, idx) => (
                      <div
                        key={a.id || a.code || `art-${idx}`}
                        className="rounded-xl border border-border bg-surface p-3 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <Badge tone="neutral" size="sm" className="mr-2 font-mono">
                            {a.code || 'Trazabilidad'}
                          </Badge>
                          <span className="font-medium text-fg break-words">
                            {a.title || 'Expediente de artículo científico'}
                          </span>
                        </div>
                        <span className="text-fg-muted">
                          {a.journal || a.stage || a.quartile || a.year || ''}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </TabsContent>
            </Tabs>
          </div>
        ) : null}
      </MetrikResponsiveSheet>
    </MetrikPageShell>
  );
}
