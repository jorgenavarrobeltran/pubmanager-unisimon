'use client';

import { useState, useEffect, useMemo, useCallback, type FormEvent } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { canViewProfessorFinancialInvestment } from '@/lib/roleAccessMatrix';
import {
  OFFICIAL_UNISIMON_FACULTIES,
  normalizeUnisimonFaculty,
} from '@/lib/unisimonFaculties';
import { readInitialUrlParam, syncParamsToUrl } from '@/lib/useUrlSyncedState';
import {
  VIGENCIA_LE_2019,
  buildVigenciaItemsFromCounts,
  formatVigenciaSelectionLabel,
  matchesVigenciaYear,
  parseInitialVigenciaYears,
  serializeVigenciaYears,
  toggleVigenciaYear,
} from '@/lib/vigenciaMultiSelect';
import type {
  APCPaymentExport,
  APCBudgetExport,
} from '@/lib/apcWordGenerator';
import {
  LAST_HISTORICAL_APC_YEAR,
  buildApc2027ScenarioPresets,
  computeHistoricalAnnualApcMetrics,
  evaluateApc2027Projection,
  parseSaved2027ScenarioFromBudgets,
  serialize2027ScenarioToBudgetRecord,
  type ApcProjectionScenarioKey,
} from '@/lib/apcAnalyticsAndProjection';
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
  Line,
  ComposedChart,
} from 'recharts';
import {
  Plus,
  Search,
  FileSpreadsheet,
  FileText,
  Wallet,
  Award,
  Trophy,
  BookOpen,
  Users,
  Building2,
  TrendingUp,
  CheckCircle2,
  Clock,
  AlertTriangle,
  ExternalLink,
  Pencil,
  ShieldCheck,
  Sparkles,
  SlidersHorizontal,
  RefreshCw,
  Globe,
  ArrowRight,
  Eye,
  Inbox,
  BarChart3,
  Target,
} from 'lucide-react';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  MetrikActiveFilterBar,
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
} from '@/components/ui/metrik-patterns';

const ReadAndPublishAdvisor = dynamic(
  () => import('@/components/ReadAndPublishAdvisor'),
  { loading: () => <MetrikLoadingState kpiCount={3} rows={4} /> },
);

const OperationalServiceInboxPanel = dynamic(
  () => import('@/components/OperationalServiceInboxPanel'),
  { loading: () => <MetrikLoadingState kpiCount={4} rows={5} /> },
);

const ApcYearComparisonTab = dynamic(
  () => import('@/components/ApcYearComparisonTab'),
  { loading: () => <MetrikLoadingState kpiCount={4} rows={6} /> },
);

const ApcProjection2027Tab = dynamic(
  () => import('@/components/ApcProjection2027Tab'),
  { loading: () => <MetrikLoadingState kpiCount={5} rows={6} /> },
);

/* ─── Types ──────────────────────────────────────────────────────────────── */

interface APCPayment {
  id: string;
  year: number;
  consecutive?: number;
  investigador: string;
  investigador_principal?: string | null;
  investigador_original?: string | null;
  cedula?: string | null;
  orcid?: string | null;
  scopus_author_id?: string | null;
  scopus_author_ids?: string[];
  fecha_autorizacion?: string | null;
  autorizado_por?: string | null;
  articulo: string;
  revista: string;
  issn?: string | null;
  beneficiario: string;
  valor_factura_divisa?: string | null;
  moneda?: string | null;
  monto_divisa?: number | null;
  consecutivo_factura?: string | null;
  codigo_interno?: string | null;
  orden_compra?: string | null;
  fecha_pago?: string | null;
  cuartil: string;
  estado_solicitud?: string;
  estado_final: string;
  valor_pagado_pesos: number;
  valor_retenido_pesos?: number;
  fuente_cop?:
    | 'TESORERIA_REAL'
    | 'TRM_FECHA_PAGO'
    | 'TRM_PROYECTADA'
    | 'NO_APLICA'
    | string;
  es_proyectado?: boolean;
  trm_aplicada?: number | null;
  tasa_divisa_usd?: number | null;
  tasa_divisa_cop?: number | null;
  monto_usd_equivalente?: number | null;
  en_scopus?: boolean;
  en_scopus_afid_unisimon?: boolean;
  scopus_eid?: string | null;
  scopus_doi?: string | null;
  scopus_cover_date?: string | null;
  scopus_cited_by?: number;
  estado_publicacion?:
    | 'EN_SCOPUS_UNISIMON'
    | 'EN_SCOPUS_OTRO_AFID'
    | 'PUBLICADO_AUN_NO_SCOPUS'
    | 'EN_PRENSA_O_PROCESO'
    | 'NO_APLICA'
    | string;
  pais_origen?: string | null;
  link_publicacion?: string | null;
  programa_academico?: string | null;
  facultad: string;
  centro_investigacion?: string | null;
  autor_correspondencia?: string | null;
  afiliacion_institucional?: string | null;
  grupo_investigacion?: string | null;
  vinculado_grupo?: string | null;
  observaciones?: string | null;
  sdg_goals?: number[];
  sdg_source?: string | null;
  sdg_details?: Array<{ sdg: number; score?: number; label?: string }>;
}

interface APCAnnualBudget {
  year: number;
  allocated_budget: number;
  notes?: string | null;
  updated_by?: string | null;
  updated_at?: string | null;
}

interface DocenteCatalogOption {
  id: string | number;
  name: string;
  legalName?: string;
  docId?: string;
  orcid?: string;
  scopusAuthorId?: string;
  scopusAuthorIds?: string[];
  faculty?: string;
}

interface LiveScopusArticle {
  eid?: string;
  title?: string;
  journal?: string;
  coverDate?: string;
  creator?: string;
  citedByCount?: number;
  doi?: string;
}

interface LiveScopusBenchmark {
  isLive?: boolean;
  syncedAt?: string;
  yearlyScopusTotals: Record<string, number>;
  totalScopus2020_2026: number;
  latestArticles?: LiveScopusArticle[];
}

interface LiveArticleLookupResult {
  found?: boolean;
  source?: string;
  title?: string;
  journalName?: string;
  issn?: string;
  publisher?: string;
  quartile?: string;
  year?: number;
  doi?: string;
  eid?: string;
  citedByCount?: number;
  coverDate?: string;
  authors?: Array<{ fullName?: string }>;
  unisimonAuthors?: Array<{ fullName?: string }>;
}

interface RankedResearcherRow {
  rank: number;
  name: string;
  articlesCount: number;
  totalCOP: number;
  avgCOP: number;
  q1Count: number;
  q2Count: number;
  q3Count: number;
  q4Count: number;
  scCount: number;
  faculty: string;
  cedula?: string | null;
  orcid?: string | null;
  scopusAuthorId?: string | null;
  scopusProfileCount: number;
}

interface AnnualBudgetTableRow {
  year: number;
  allocated: number;
  paidFirm: number;
  projPending: number;
  projCount: number;
  executed: number;
  remaining: number;
  pct: number;
}

interface APCFormState {
  year: string;
  cuartil: string;
  investigador: string;
  cedula: string;
  articulo: string;
  revista: string;
  issn: string;
  beneficiario: string;
  moneda: string;
  monto_divisa: string;
  trm_aplicada: string;
  valor_factura_divisa: string;
  valor_pagado_pesos: string;
  consecutivo_factura: string;
  orden_compra: string;
  fecha_autorizacion: string;
  fecha_pago: string;
  facultad: string;
  grupo_investigacion: string;
  estado_final: string;
  autor_correspondencia: string;
  afiliacion_institucional: string;
  link_publicacion: string;
  observaciones: string;
}

const ALLOWED_TABS = [
  'bandeja',
  'dashboard',
  'comparativo',
  'proyeccion',
  'top10',
  'tabla',
  'bolsa',
  'rnp',
] as const;
type ApcTab = (typeof ALLOWED_TABS)[number];

const FX_CROSS_USD: Record<string, number> = {
  USD: 1,
  CHF: 1.20119,
  EUR: 1.095273,
  GBP: 1.310054,
  COP: 1,
};

const QUARTILE_CHART_FILLS: Record<string, string> = {
  Q1: METRIK_CHART_COLORS.teal,
  Q2: METRIK_CHART_COLORS.blue,
  Q3: METRIK_CHART_COLORS.amber,
  Q4: METRIK_CHART_COLORS.coral,
  'S/C': METRIK_CHART_COLORS.slate,
};

/* ─── Pure Helpers ───────────────────────────────────────────────────────── */

function isExcludedApcStatus(status?: string | null): boolean {
  if (!status) return false;
  const s = status.toUpperCase().trim();
  return (
    s.includes('NO AVALAD') ||
    s.includes('NO APROBAD') ||
    s.includes('ANULAD') ||
    s.includes('NO PROCEDER') ||
    s === 'DEVUELTA' ||
    s === 'REVISAR'
  );
}

function getQuartileBadgeTone(q?: string | null): MetrikBadgeTone {
  switch ((q || '').toUpperCase().trim()) {
    case 'Q1':
      return 'success';
    case 'Q2':
      return 'info';
    case 'Q3':
      return 'warning';
    case 'Q4':
      return 'accent';
    default:
      return 'neutral';
  }
}

function getStatusBadgeTone(
  status?: string | null,
  isProjected?: boolean,
): MetrikBadgeTone {
  if (isProjected) return 'warning';
  const s = (status || '').toUpperCase().trim();
  if (s === 'PAGADA' || s === 'ATENDIDA') return 'success';
  if (s === 'EN PROCESO' || s === 'REEMBOLSO') return 'info';
  if (s === 'PENDIENTE' || s === 'REVISAR') return 'warning';
  if (isExcludedApcStatus(s)) return 'danger';
  return 'neutral';
}

function getScopusPublicationBadge(
  p: APCPayment,
): { label: string; tone: MetrikBadgeTone } | null {
  if (p.estado_publicacion === 'EN_SCOPUS_UNISIMON') {
    return {
      label: p.scopus_cited_by
        ? `En Scopus · ${p.scopus_cited_by} citas`
        : 'En Scopus Unisimón',
      tone: 'success',
    };
  }
  if (p.estado_publicacion === 'EN_SCOPUS_OTRO_AFID') {
    return {
      label: 'En Scopus · Sin AF-ID USB',
      tone: 'warning',
    };
  }
  if (p.estado_publicacion === 'PUBLICADO_AUN_NO_SCOPUS') {
    return {
      label: 'Publicado · Tránsito Scopus',
      tone: 'info',
    };
  }
  if (p.estado_publicacion === 'EN_PRENSA_O_PROCESO') {
    return {
      label: 'En prensa',
      tone: 'neutral',
    };
  }
  return null;
}

function normalizeFacultyName(
  rawFaculty?: string | null,
  rawProgram?: string | null,
): string {
  return normalizeUnisimonFaculty(rawFaculty, rawProgram, {
    fallback: 'Sin Facultad Asignada',
  });
}

function truncateAxisFaculty(fac: string): string {
  const shortMap: Record<string, string> = {
    'Ciencias de la Salud': 'Cs. Salud',
    'Ciencias Jurídicas y Sociales': 'Cs. Jurídicas',
    'Ciencias Básicas y Biomédicas': 'Cs. Básicas',
    'Administración y Negocios': 'Admin. y Neg.',
    Ingenierías: 'Ingenierías',
    'Ciencias Sociales y Humanas': 'Cs. Sociales',
  };
  if (shortMap[fac]) return shortMap[fac];
  return fac.length > 15 ? `${fac.slice(0, 14)}…` : fac;
}

function normalizeSearchText(str?: string | null): string {
  if (!str) return '';
  return String(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeResearcherName(
  name: string,
  cedula?: string | null,
  precomputed?: string | null,
): string {
  if (precomputed && precomputed.trim()) return precomputed.trim();
  if (!name) return 'Desconocido';

  let base = name
    .replace(/^\d+\s+/, '')
    .replace(/\(.*?\)/g, ' ')
    .replace(/-REVISAR\s+AUTOR.*/i, '')
    .replace(/\bproyecto\b/gi, '')
    .replace(/\b(y\s+equipo|y\s+quipo|y\s+otros|equipo)\b.*/i, '')
    .replace(/^dr\.?\s+/i, '')
    .replace(/^dra\.?\s+/i, '');

  if (base.includes(',') || base.includes('&')) {
    base = base.split(/,|&/)[0];
  }
  base = base.replace(/([a-záéíóúñ])y$/i, '$1').replace(/\s+/g, ' ').trim();

  const s = base
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/-/g, ' ')
    .replace(/\./g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const words = new Set(s.split(' ').filter(Boolean));
  const has = (...ws: string[]) => ws.every((w) => words.has(w));
  const hasAny = (...ws: string[]) => ws.some((w) => words.has(w));
  const cedDigits = String(cedula || '').replace(/\D/g, '');

  if (has('VALMORE', 'BERMUDEZ') || cedDigits === '668776') return 'Valmore Bermúdez Pirela';
  if (has('EDUARDO', 'NAVARRO')) return 'Eduardo Ignacio Navarro Jiménez';
  if (has('INDIANA', 'ROJAS')) return 'Indiana Luz Rojas Torres';
  if (has('HERNAN', 'GUILLEN')) return 'Hernán Felipe Guillén Burgos';
  if (has('ELKIN', 'NAVARRO')) return 'Elkin Navarro Quiroz';
  if (hasAny('ROOSVEL', 'ROOSVELT') && has('SOTO')) return 'Roosvel Soto Díaz';
  if (has('HENRY', 'GONZALEZ')) return 'Henry Joseth González Torres';
  if (has('LEONARDO', 'PACHECO')) return 'Leonardo Pacheco Londoño';
  if (has('HERNAN', 'HERNANDEZ')) return 'Hernán Hernández Herrera';
  if (has('MIGUEL', 'URINA')) return 'Miguel Urina Triana';
  if (has('ANDERSON') && hasAny('DIAZ', 'DIAS')) return 'Anderson Díaz Pérez';
  if (has('JUAN', 'GABRIEL', 'RIVERA')) return 'Juan Gabriel Rivera Alvarado';
  if (hasAny('GLORIA', 'GLORA') && has('LASTRE')) return 'Gloria Helena Lastre Amell';
  if (has('JUAN', 'DIEGO', 'ALBARRACIN')) return 'Juan Diego Hernández Albarracín';
  if (has('JUAN', 'DIEGO', 'HERNANDEZ')) return 'Juan Diego Hernández Lalinde';
  if (has('LISANDRO', 'PACHECO')) return 'Lisandro Pacheco Lugo';
  if (has('MARICARMEN', 'CHACIN')) return 'Maricarmen Chacín González';
  if (has('VIRGINIA', 'PAREDES')) return 'Virginia Nathaly Paredes Méndez';
  if (has('ADOLFO', 'PIMIENTA')) return 'Adolfo Javier Pimienta Acosta';
  if (has('CARMEN', 'CARRERO')) return 'Carmen Carrero González';
  if (has('NEIDA', 'ALBORNOZ')) return 'Neida Coromoto Albornoz Arias';
  if (has('ALEXANDER', 'PULIDO')) return 'Alexander D. Pulido Rojano';
  if (has('ANTONIO', 'ACOSTA')) return 'Antonio J. Acosta Hoyos';
  if (has('ANTONIO', 'BRAVO')) return 'Antonio José Bravo Valero';
  if (has('DIEGO', 'RIVERA')) return 'Diego Andrés Rivera Porras';
  if (hasAny('JUDITH', 'JUDIH') && has('MARTINEZ')) return 'Judith Cristina Martínez Royert';
  if (has('LIZETH', 'REYES')) return 'Lizeth Reyes Ruiz';
  if (has('CUBEROS')) return 'María Antonia Cuberos de Quintero';
  if (has('MIGUEL', 'VERA')) return 'Miguel Ángel Vera';
  if (hasAny('MYRIAM', 'MIRIAM') && has('ORTIZ')) return 'Myriam Esther Ortiz Padilla';
  if (has('SANDRA', 'CARRILLO')) return 'Sandra Milena Carrillo Sierra';
  if (has('ANA', 'COAVAS')) return 'Ana Leonidas Coavas Martínez';
  if (has('CAMILO', 'GONZALEZ')) return 'Camilo Andrés González Olier';
  if (has('CARMEN', 'LABORDE')) return 'Carmen Cecilia Laborde Cárdenas';
  if (has('CRISTIANO', 'TRINDADE')) return 'Cristiano Trindade';
  if (has('ELKIN', 'GELVEZ')) return 'Elkin Gélvez Almeida';
  if (has('FABIAN', 'ESPITIA')) return 'Fabián Andrés Espitia Almeida';
  if (has('GLORIA', 'NARANJO')) return 'Gloria Naranjo Africano';
  if (has('GUSTAVO', 'AROCA')) return 'Gustavo Aroca Martínez';
  if (has('HEIDY', 'RICO')) return 'Heidy Rico Fontalvo';
  if (hasAny('ISAAC', 'ISSAC') && has('KUZMAR')) return 'Isaac Kuzmar Daza';
  if (has('JOHAN', 'ACOSTA')) return 'Johan Eliécer Acosta López';
  if (has('JUVENAL', 'YOSA')) return 'Juvenal Yosa Reyes';
  if (has('LILIBETH', 'SANCHEZ')) return 'Lilibeth Sánchez Güette';
  if (has('RONALD', 'MAESTRE')) return 'Ronald Maestre Serrano';
  if (has('YANI', 'ARANGUREN')) return 'Yani Aranguren Díaz';
  if (hasAny('YISEL', 'YISELL') && has('PINILLOS')) return 'Yisel Pinillos Patiño';
  if (has('DAVID', 'MARTINEZ')) return 'David Enrique Martínez Sierra';
  if (has('JORGE', 'DAES')) return 'Jorge Daes';
  if (has('MARBEL', 'GRAVINI')) return 'Marbel Gravini Donado';

  return base
    .split(' ')
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : ''))
    .join(' ');
}

function normalizeGroupName(rawGroup?: string | null): string | null {
  if (!rawGroup) return null;
  const g = rawGroup.replace(/\s+/g, ' ').trim();
  if (!g) return null;
  const s = g.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  if (s === 'N/A' || s === 'NA' || s === 'OJO' || s === '-' || s === 'PENDIENTE') {
    return null;
  }
  if (s.startsWith('INNOVACION, DESARROLLO, BIOTECNOLOGIA EN SALUD Y MEDIO AMBIENTE')) {
    return 'Innovación, Desarrollo, Biotecnología en Salud y Medio Ambiente';
  }
  if (s.startsWith('ALTOS ESTUDIOS DE FRONTERA') || s.includes('ALEF')) {
    return 'Altos Estudios de Frontera (ALEF)';
  }
  if (s === 'CUIDADO DE ENFERMERIA') return 'Cuidado de Enfermería';
  if (s.includes('INNOVACION') && s.includes('TECNOLOG') && s.includes('SALUD')) {
    return 'Innovación Tecnológica y Salud';
  }
  if (s.includes('GEMAS') || s.includes('ESTRATEGICO PARA EL MEJORAMIENTO APLICADO')) {
    return 'Grupo Estratégico para el Mejoramiento Aplicado (GEMAS)';
  }
  if (s.includes('GICEFYNA') || s.includes('CIENCIAS EXACTAS, FISICA')) {
    return 'Ciencias Exactas, Físicas y Naturales Aplicadas (GICEFYNA)';
  }
  if (
    s.startsWith('ENFERMEDADES INFECCIOSAS') ||
    s.startsWith('ENFERMEDFDAS INFECCIOSSA')
  ) {
    return 'Enfermedades Infecciosas y Tropicales';
  }
  if (
    s === 'NEFROLOGIA' ||
    s.startsWith('NEFROLOGIA,') ||
    s.startsWith('NEFROLOGIA E ')
  ) {
    return 'Nefrología';
  }
  if (s.includes('CLINICAS Y TRASLACIONAL')) {
    return 'Centro de Investigaciones Clínicas y Traslacional (CICT)';
  }
  if (s.includes('G=I=G') || s === 'GENETICA') {
    return 'Grupo de Investigación en Genética (G=I=G)';
  }
  if (s.includes('MUEVETE CARIBE')) return 'Muévete Caribe';
  if (s === 'BIO-ORGANIZACIONES' || s === 'BIO ORGANIZACIONES') {
    return 'Bio-Organizaciones';
  }
  return g;
}

function createEmptyFormState(defaultTrm: number, defaultFac?: string): APCFormState {
  return {
    year: '2026',
    cuartil: 'Q1',
    investigador: '',
    cedula: '',
    articulo: '',
    revista: '',
    issn: '',
    beneficiario: '',
    moneda: 'USD',
    monto_divisa: '',
    trm_aplicada: String(defaultTrm),
    valor_factura_divisa: '',
    valor_pagado_pesos: '',
    consecutivo_factura: '',
    orden_compra: '',
    fecha_autorizacion: '',
    fecha_pago: '',
    facultad: defaultFac || OFFICIAL_UNISIMON_FACULTIES[0] || 'Ciencias de la Salud',
    grupo_investigacion: '',
    estado_final: 'PAGADA',
    autor_correspondencia: 'SI',
    afiliacion_institucional: 'SI',
    link_publicacion: '',
    observaciones: '',
  };
}

function createFormStateFromPayment(
  p: APCPayment,
  fallbackTrm: number,
): APCFormState {
  return {
    year: String(p.year || 2026),
    cuartil: p.cuartil || 'Q1',
    investigador: p.investigador || '',
    cedula: p.cedula || '',
    articulo: p.articulo || '',
    revista: p.revista || '',
    issn: p.issn || '',
    beneficiario: p.beneficiario || '',
    moneda: p.moneda || 'USD',
    monto_divisa: p.monto_divisa != null ? String(p.monto_divisa) : '',
    trm_aplicada: String(p.trm_aplicada || fallbackTrm),
    valor_factura_divisa: p.valor_factura_divisa || '',
    valor_pagado_pesos:
      p.valor_pagado_pesos != null ? String(p.valor_pagado_pesos) : '0',
    consecutivo_factura: p.consecutivo_factura || '',
    orden_compra: p.orden_compra || '',
    fecha_autorizacion: p.fecha_autorizacion || '',
    fecha_pago: p.fecha_pago || '',
    facultad: normalizeFacultyName(p.facultad, p.programa_academico) !== 'Sin Facultad Asignada'
      ? normalizeFacultyName(p.facultad, p.programa_academico)
      : OFFICIAL_UNISIMON_FACULTIES[0] || 'Ciencias de la Salud',
    grupo_investigacion: p.grupo_investigacion || '',
    estado_final: p.estado_final || 'PAGADA',
    autor_correspondencia: p.autor_correspondencia || 'SI',
    afiliacion_institucional: p.afiliacion_institucional || 'SI',
    link_publicacion: p.link_publicacion || p.scopus_doi || '',
    observaciones: p.observaciones || '',
  };
}

/* ─── Main Page Component ────────────────────────────────────────────────── */

export default function APCPage() {
  const router = useRouter();
  const { profile, loading: authLoading, isReadOnly, hasAccess } = useAuth();
  const canEdit = !isReadOnly('apc');
  const canSeeMoney = canViewProfessorFinancialInvestment(profile?.role, profile?.email);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('tab') === 'afid' && hasAccess('auditoria-retorno')) {
      const sub = params.get('subTab');
      const targetTab = sub === 'watchlist' ? 'apc-watchlist' : 'afid';
      router.replace(`/auditoria-retorno?tab=${targetTab}`);
    }
  }, [hasAccess, router]);

  // Data states (PostgreSQL Cloud Store + Elsevier Scopus Live API + Superfinanciera TRM)
  const [payments, setPayments] = useState<APCPayment[]>([]);
  const [budgets, setBudgets] = useState<APCAnnualBudget[]>([]);
  const [docentesOptions, setDocentesOptions] = useState<DocenteCatalogOption[]>([]);
  const [liveScopus, setLiveScopus] = useState<LiveScopusBenchmark>({
    yearlyScopusTotals: {
      '2020': 380,
      '2021': 415,
      '2022': 448,
      '2023': 462,
      '2024': 495,
      '2025': 510,
      '2026': 185,
    },
    totalScopus2020_2026: 2895,
  });
  const [syncingScopus, setSyncingScopus] = useState<boolean>(false);
  const [showLiveScopusModal, setShowLiveScopusModal] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [exportingWord, setExportingWord] = useState<boolean>(false);
  const [exportingExcel, setExportingExcel] = useState<boolean>(false);

  // URL-synced navigation & cross-filters
  const [userTab, setUserTab] = useState<'' | ApcTab>(() =>
    readInitialUrlParam('tab', '' as '' | ApcTab, ['', ...ALLOWED_TABS]),
  );
  const [selectedYears, setSelectedYears] = useState<string[]>(() =>
    parseInitialVigenciaYears('year'),
  );
  const [selectedFaculty, setSelectedFaculty] = useState<string>(() =>
    readInitialUrlParam('fac', 'all'),
  );
  const [userPickedFaculty, setUserPickedFaculty] = useState<boolean>(
    () => readInitialUrlParam('fac', 'all') !== 'all',
  );
  const [selectedQuartile, setSelectedQuartile] = useState<string>(() =>
    readInitialUrlParam('q', 'all'),
  );
  const [selectedPublisher, setSelectedPublisher] = useState<string>(() =>
    readInitialUrlParam('pub', 'all'),
  );
  const [selectedStatus, setSelectedStatus] = useState<string>(() =>
    readInitialUrlParam('status', 'all'),
  );
  const [selectedScopusState, setSelectedScopusState] = useState<string>(() =>
    readInitialUrlParam('scopus', 'all'),
  );
  const [selectedResearcher, setSelectedResearcher] = useState<string>(() =>
    readInitialUrlParam('inv', ''),
  );
  const [selectedGroup, setSelectedGroup] = useState<string>(() =>
    readInitialUrlParam('grp', ''),
  );
  const [comparisonYears, setComparisonYears] = useState<string[]>(() => {
    const raw = readInitialUrlParam('cmp', '2025,2026');
    const parsed = raw
      .split(',')
      .map((s) => s.trim())
      .filter((s) => /^\d{4}$/.test(s));
    return parsed.length > 0 ? parsed : ['2025', '2026'];
  });
  const [comparisonFaculty, setComparisonFaculty] = useState<string>(() =>
    readInitialUrlParam('cmpFac', 'all'),
  );
  const [userProjectionDraft, setUserProjectionDraft] = useState<{
    scenarioKey: ApcProjectionScenarioKey;
    q1Target: number;
    q2Target: number;
    q3Target: number;
    projectedTrm: number;
    editorialInflationPct: number;
    targetBudget2027COP: number;
  } | null>(null);
  const [savingOfficial2027, setSavingOfficial2027] = useState<boolean>(false);

  // RBAC pre-filter for faculty-scoped editors without cascading useEffect setState
  const editorDefaultFaculty =
    (profile?.role === 'editor_revista' ||
      profile?.role === 'editor_libros' ||
      profile?.role === 'gestor_mentoria') &&
    profile?.canonical_faculty
      ? profile.canonical_faculty
      : null;

  const rawResolvedTab: ApcTab =
    userTab ||
    (authLoading && !profile
      ? 'dashboard'
      : !canSeeMoney
        ? 'bandeja'
        : editorDefaultFaculty
          ? 'bandeja'
          : 'dashboard');
  const activeTab: ApcTab =
    !authLoading &&
    !canSeeMoney &&
    (rawResolvedTab === 'dashboard' ||
      rawResolvedTab === 'comparativo' ||
      rawResolvedTab === 'proyeccion' ||
      rawResolvedTab === 'top10' ||
      rawResolvedTab === 'bolsa')
      ? 'bandeja'
      : rawResolvedTab;

  const setActiveTab = useCallback((next: ApcTab) => {
    setUserTab(next);
  }, []);

  const effectiveFaculty =
    !userPickedFaculty && selectedFaculty === 'all' && editorDefaultFaculty
      ? editorDefaultFaculty
      : selectedFaculty;

  const handleFacultyChange = useCallback((nextFac: string) => {
    setUserPickedFaculty(true);
    setSelectedFaculty(nextFac);
  }, []);

  // Sync active filters to URL bar (only after AuthContext finishes hydrating role)
  useEffect(() => {
    if (authLoading) return;
    const cmpParam = comparisonYears.join(',') || '2025,2026';
    syncParamsToUrl(
      {
        tab: activeTab,
        year: serializeVigenciaYears(selectedYears, 'all'),
        fac: effectiveFaculty,
        q: selectedQuartile,
        pub: selectedPublisher,
        scopus: selectedScopusState,
        status: selectedStatus,
        inv: selectedResearcher || null,
        grp: selectedGroup || null,
        cmp: canSeeMoney ? cmpParam : '2025,2026',
        cmpFac: canSeeMoney ? comparisonFaculty : 'all',
      },
      {
        tab: 'dashboard',
        year: 'all',
        fac: 'all',
        q: 'all',
        pub: 'all',
        scopus: 'all',
        status: 'all',
        cmp: '2025,2026',
        cmpFac: 'all',
      },
    );
  }, [
    activeTab,
    selectedYears,
    effectiveFaculty,
    selectedQuartile,
    selectedPublisher,
    selectedScopusState,
    selectedStatus,
    selectedResearcher,
    selectedGroup,
    comparisonYears,
    comparisonFaculty,
    canSeeMoney,
    authLoading,
  ]);

  // Modals, Sheets & FX Projection state
  const [selectedPayment, setSelectedPayment] = useState<APCPayment | null>(null);
  const [detailScopusCheck, setDetailScopusCheck] = useState<{
    paymentId: string;
    loading: boolean;
    result: LiveArticleLookupResult | null;
    error?: string;
  } | null>(null);

  const defaultProjectedTrm = 3708.5;
  const [projectedTrmInput, setProjectedTrmInput] =
    useState<number>(defaultProjectedTrm);
  const [savingProjection, setSavingProjection] = useState<boolean>(false);
  const [liveTrmSpot, setLiveTrmSpot] = useState<{
    usdCop: number;
    vigenciaDesde: string;
  } | null>(null);

  // Create / Edit APC Payment Sheet state
  const [showPaymentSheet, setShowPaymentSheet] = useState<boolean>(false);
  const [editingPayment, setEditingPayment] = useState<APCPayment | null>(null);
  const [formState, setFormState] = useState<APCFormState>(() =>
    createEmptyFormState(defaultProjectedTrm),
  );
  const [savingPayment, setSavingPayment] = useState<boolean>(false);
  const [doiLookupQuery, setDoiLookupQuery] = useState<string>('');
  const [doiLookupLoading, setDoiLookupLoading] = useState<boolean>(false);
  const [doiLookupMsg, setDoiLookupMsg] = useState<{
    tone: 'success' | 'warning' | 'danger';
    text: string;
  } | null>(null);

  // Adjust Annual Budget Dialog state
  const [showBudgetModal, setShowBudgetModal] = useState<boolean>(false);
  const [budgetEditYear, setBudgetEditYear] = useState<number>(2026);
  const [budgetEditAmount, setBudgetEditAmount] = useState<number>(400000000);
  const [savingBudget, setSavingBudget] = useState<boolean>(false);

  // Load PostgreSQL + Live Elsevier Scopus + Superfinanciera TRM
  const loadSupabaseData = useCallback(async () => {
    try {
      setLoading(true);
      const [cloudRes, scopusRes, docRes, trmRes] = await Promise.all([
        fetch('/api/cloud-store?module=apc', { cache: 'no-store' }).catch(
          () => null,
        ),
        fetch('/api/live-sync?action=scopus-benchmark', {
          cache: 'no-store',
        }).catch(() => null),
        canSeeMoney
          ? fetch('/api/docentes?compact=1', { cache: 'no-store' }).catch(
              () => null,
            )
          : Promise.resolve(null),
        canSeeMoney
          ? fetch('/api/finance-reconciliation?onlyTrm=1', {
              cache: 'no-store',
            }).catch(() => null)
          : Promise.resolve(null),
      ]);

      if (trmRes && trmRes.ok) {
        const tJson = await trmRes.json();
        if (tJson?.trm?.usdCop) {
          setLiveTrmSpot({
            usdCop: Number(tJson.trm.usdCop),
            vigenciaDesde: String(tJson.trm.vigenciaDesde || ''),
          });
        }
      }

      if (docRes && docRes.ok) {
        const dJson = await docRes.json();
        if (Array.isArray(dJson.docentes)) {
          setDocentesOptions(dJson.docentes as DocenteCatalogOption[]);
        }
      }

      if (cloudRes && cloudRes.ok) {
        const cloudJson = await cloudRes.json();
        if (
          Array.isArray(cloudJson.payments) &&
          cloudJson.payments.length > 0
        ) {
          setPayments(cloudJson.payments as APCPayment[]);
        }
        if (Array.isArray(cloudJson.budgets) && cloudJson.budgets.length > 0) {
          setBudgets(cloudJson.budgets as APCAnnualBudget[]);
        }
      }

      if (scopusRes && scopusRes.ok) {
        const scopusJson = (await scopusRes.json()) as LiveScopusBenchmark;
        if (scopusJson?.yearlyScopusTotals) {
          setLiveScopus(scopusJson);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [canSeeMoney]);

  useEffect(() => {
    if (authLoading) return;
    void loadSupabaseData();
  }, [authLoading, loadSupabaseData]);

  const handleForceRefreshScopus = async () => {
    try {
      setSyncingScopus(true);
      const res = await fetch('/api/live-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'scopus-benchmark' }),
      });
      if (res.ok) {
        const fresh = (await res.json()) as LiveScopusBenchmark;
        if (fresh?.yearlyScopusTotals) {
          setLiveScopus(fresh);
          toast.success('Producción Scopus sincronizada en vivo.');
        }
      }
    } catch {
      toast.error('No se pudo sincronizar con Elsevier Scopus API.');
    } finally {
      setSyncingScopus(false);
    }
  };

  /* ─── Derived Options & Filtered Datasets ──────────────────────────────── */

  const availableYears = useMemo(() => {
    const set = new Set<number>();
    for (const p of payments) {
      if (p.year) set.add(p.year);
    }
    if (set.size === 0) {
      for (const yr of [2026, 2025, 2024, 2023, 2022, 2021, 2020]) {
        set.add(yr);
      }
    }
    return Array.from(set).sort((a, b) => b - a);
  }, [payments]);

  const approvedPayments = useMemo(
    () => payments.filter((p) => !isExcludedApcStatus(p.estado_final)),
    [payments],
  );

  const yearChipItems = useMemo(() => {
    const countsByYear = new Map<number, number>();
    for (const p of approvedPayments) {
      if (p.year) {
        countsByYear.set(p.year, (countsByYear.get(p.year) ?? 0) + 1);
      }
    }
    return buildVigenciaItemsFromCounts(countsByYear, approvedPayments.length, {
      currentYear: 2026,
      minIndividualYear: 2020,
      alwaysIncludeYears: [2026, 2025, 2024, 2023, 2022, 2021, 2020],
      allLabel: 'Histórico Completo',
    });
  }, [approvedPayments]);

  const availableFaculties = useMemo(() => {
    const present = new Set<string>(OFFICIAL_UNISIMON_FACULTIES);
    for (const p of payments) {
      const f = normalizeFacultyName(p.facultad, p.programa_academico);
      if (f && f !== 'Sin Facultad Asignada') present.add(f);
    }
    return Array.from(present).filter((f) => Boolean(f.trim()));
  }, [payments]);

  const availablePublishers = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of payments) {
      const pub = (p.beneficiario || '').trim();
      if (!pub) continue;
      counts.set(pub, (counts.get(pub) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name]) => name);
  }, [payments]);

  const yearFilteredPayments = useMemo(
    () =>
      approvedPayments.filter((p) => matchesVigenciaYear(p.year, selectedYears)),
    [approvedPayments, selectedYears],
  );

  const fullyFilteredPayments = useMemo(() => {
    return payments.filter((p) => {
      if (!matchesVigenciaYear(p.year, selectedYears)) {
        return false;
      }
      if (selectedQuartile !== 'all' && p.cuartil !== selectedQuartile) {
        return false;
      }
      if (
        selectedPublisher !== 'all' &&
        (p.beneficiario || 'Otro') !== selectedPublisher
      ) {
        return false;
      }
      if (selectedStatus !== 'all') {
        if (selectedStatus === 'APROBADOS') {
          if (isExcludedApcStatus(p.estado_final)) return false;
        } else if (p.estado_final !== selectedStatus) {
          return false;
        }
      }
      const canonicalFac = normalizeFacultyName(
        p.facultad,
        p.programa_academico,
      );
      if (effectiveFaculty !== 'all' && canonicalFac !== effectiveFaculty) {
        return false;
      }
      if (selectedResearcher) {
        const canonicalInv = normalizeResearcherName(
          p.investigador,
          p.cedula,
          p.investigador_principal,
        );
        if (canonicalInv !== selectedResearcher) return false;
      }
      if (selectedGroup) {
        const canonicalGrp = normalizeGroupName(p.grupo_investigacion) || '';
        if (canonicalGrp !== selectedGroup) return false;
      }
      if (selectedScopusState !== 'all') {
        if (selectedScopusState === 'en_scopus' && !p.en_scopus) return false;
        if (
          selectedScopusState === 'sin_afid' &&
          p.estado_publicacion !== 'EN_SCOPUS_OTRO_AFID'
        ) {
          return false;
        }
        if (
          selectedScopusState === 'en_transito' &&
          p.estado_publicacion !== 'PUBLICADO_AUN_NO_SCOPUS'
        ) {
          return false;
        }
        if (
          selectedScopusState === 'en_prensa' &&
          p.estado_publicacion !== 'EN_PRENSA_O_PROCESO'
        ) {
          return false;
        }
      }
      return true;
    });
  }, [
    payments,
    selectedYears,
    selectedQuartile,
    selectedPublisher,
    selectedStatus,
    selectedScopusState,
    effectiveFaculty,
    selectedResearcher,
    selectedGroup,
  ]);

  const hasSubFilters = Boolean(
    effectiveFaculty !== 'all' ||
      selectedQuartile !== 'all' ||
      selectedPublisher !== 'all' ||
      selectedStatus !== 'all' ||
      selectedScopusState !== 'all' ||
      selectedResearcher ||
      selectedGroup,
  );

  const hasAnyActiveFilter = selectedYears.length > 0 || hasSubFilters;

  const resetFilters = useCallback(() => {
    setSelectedYears([]);
    setUserPickedFaculty(true);
    setSelectedFaculty('all');
    setSelectedQuartile('all');
    setSelectedPublisher('all');
    setSelectedStatus('all');
    setSelectedScopusState('all');
    setSelectedResearcher('');
    setSelectedGroup('');
  }, []);

  const handleAnnualBarClick = useCallback(
    (barData: { payload?: { year?: string | number } }) => {
      const rawYr = Number(barData?.payload?.year);
      if (!Number.isFinite(rawYr) || rawYr <= 0) return;
      const token =
        rawYr <= 2019 ? VIGENCIA_LE_2019 : String(Math.trunc(rawYr));
      setSelectedYears((prev) => toggleVigenciaYear(prev, token));
    },
    [],
  );

  const serializedYears = useMemo(
    () => serializeVigenciaYears(selectedYears, 'all'),
    [selectedYears],
  );

  const tableResetKey = `${serializedYears}::${effectiveFaculty}::${selectedQuartile}::${selectedPublisher}::${selectedStatus}::${selectedScopusState}::${selectedResearcher}::${selectedGroup}`;

  const paymentSearchFn = useCallback((p: APCPayment, normalizedQuery: string) => {
    const queryNorm = normalizeSearchText(normalizedQuery);
    if (!queryNorm) return true;
    const tokens = queryNorm.split(' ').filter(Boolean);
    const canonicalInv = normalizeResearcherName(
      p.investigador,
      p.cedula,
      p.investigador_principal,
    );
    const canonicalGrp = normalizeGroupName(p.grupo_investigacion) || '';
    const haystack = normalizeSearchText(
      [
        canonicalInv,
        p.investigador,
        p.investigador_original,
        p.cedula,
        p.orcid,
        p.scopus_author_id,
        canonicalGrp,
        p.grupo_investigacion,
        p.articulo,
        p.revista,
        p.beneficiario,
        p.consecutivo_factura,
        p.orden_compra,
        p.issn,
        p.scopus_eid,
        p.scopus_doi,
        p.link_publicacion,
      ]
        .filter(Boolean)
        .join(' | '),
    );
    return tokens.every((tok) => haystack.includes(tok));
  }, []);

  const activeFilteredPayments = useMemo(() => {
    if (selectedStatus !== 'all' && selectedStatus !== 'APROBADOS') {
      return fullyFilteredPayments;
    }
    return fullyFilteredPayments.filter(
      (p) => !isExcludedApcStatus(p.estado_final),
    );
  }, [fullyFilteredPayments, selectedStatus]);

  /* ─── Single-Pass Financial & Bibliometric Aggregations ────────────────── */

  const budgetInfo = useMemo(() => {
    let paidFirmCOP = 0;
    let projectedCOP = 0;
    let paidFirmCount = 0;
    let projectedCount = 0;

    for (const p of activeFilteredPayments) {
      const val = Number(p.valor_pagado_pesos) || 0;
      if (p.es_proyectado) {
        projectedCOP += val;
        projectedCount += 1;
      } else if (val > 0) {
        paidFirmCOP += val;
        paidFirmCount += 1;
      }
    }

    const executed = paidFirmCOP + projectedCOP;
    const globalBase =
      selectedYears.length === 0 ? approvedPayments : yearFilteredPayments;
    let globalExecuted = 0;
    for (const p of globalBase) {
      globalExecuted += Number(p.valor_pagado_pesos) || 0;
    }
    const shareOfExecutedPct =
      globalExecuted > 0
        ? Number(((executed / globalExecuted) * 100).toFixed(1))
        : 0;

    let allocated = 0;
    let yearCode = 0;
    const periodLabel = formatVigenciaSelectionLabel(
      selectedYears,
      'Consolidado 2020–2026',
    );

    if (selectedYears.length === 0) {
      for (const b of budgets) {
        if (b.year <= LAST_HISTORICAL_APC_YEAR) {
          allocated += Number(b.allocated_budget) || 0;
        }
      }
    } else if (selectedYears.length === 1) {
      const singleToken = selectedYears[0];
      if (singleToken === VIGENCIA_LE_2019) {
        for (const b of budgets) {
          if (matchesVigenciaYear(b.year, selectedYears)) {
            allocated += Number(b.allocated_budget) || 0;
          }
        }
      } else {
        const y = parseInt(singleToken, 10);
        yearCode = Number.isFinite(y) ? y : 0;
        const b = budgets.find((item) => item.year === y);
        allocated = b ? Number(b.allocated_budget) || 0 : 350000000;
      }
    } else {
      const matchedBudgets = budgets.filter((b) =>
        matchesVigenciaYear(b.year, selectedYears),
      );
      for (const b of matchedBudgets) {
        allocated += Number(b.allocated_budget) || 0;
      }
    }

    const remaining = allocated - executed;
    const pct =
      allocated > 0 ? Number(((executed / allocated) * 100).toFixed(1)) : 0;

    return {
      year: yearCode,
      periodLabel,
      allocated_budget: allocated,
      executed_budget: executed,
      paid_firm_budget: paidFirmCOP,
      projected_pending_budget: projectedCOP,
      paid_firm_count: paidFirmCount,
      projected_pending_count: projectedCount,
      remaining_budget: remaining,
      execution_pct: hasSubFilters ? pct : Math.round(pct),
      share_of_executed_pct: shareOfExecutedPct,
      global_count: globalBase.length,
    };
  }, [
    selectedYears,
    budgets,
    approvedPayments,
    yearFilteredPayments,
    activeFilteredPayments,
    hasSubFilters,
  ]);

  const stats = useMemo(() => {
    const totalArticles = activeFilteredPayments.length;
    let totalCOP = 0;
    let totalRetencionCOP = 0;
    let q1 = 0;
    let q2 = 0;
    let q3 = 0;
    let q4 = 0;
    let sc = 0;
    const researchersSet = new Set<string>();
    const facultiesSet = new Set<string>();
    let correspondenciaUnisimon = 0;
    let afiliacionUnisimon = 0;
    let paidWithCOPCount = 0;
    let minCostCOP = Infinity;
    let maxCostCOP = 0;
    let q1PaidSum = 0;
    let q1PaidCount = 0;
    let leadTimeDaysSum = 0;
    let leadTimeCount = 0;
    let inScopusCount = 0;
    let inScopusUsbAfidCount = 0;
    let inScopusMissingAfidCount = 0;
    let publishedTransitCount = 0;
    let inPressCount = 0;
    let totalScopusCitations = 0;

    for (const p of activeFilteredPayments) {
      const cop = Number(p.valor_pagado_pesos) || 0;
      totalCOP += cop;
      totalRetencionCOP += Number(p.valor_retenido_pesos) || 0;

      if (p.cuartil === 'Q1') q1++;
      else if (p.cuartil === 'Q2') q2++;
      else if (p.cuartil === 'Q3') q3++;
      else if (p.cuartil === 'Q4') q4++;
      else sc++;

      if (p.investigador) {
        researchersSet.add(
          normalizeResearcherName(
            p.investigador,
            p.cedula,
            p.investigador_principal,
          ),
        );
      }
      const fNorm = normalizeFacultyName(p.facultad, p.programa_academico);
      if (fNorm && fNorm !== 'Sin Facultad Asignada') facultiesSet.add(fNorm);
      if (p.autor_correspondencia === 'SI') correspondenciaUnisimon++;
      if (p.afiliacion_institucional === 'SI') afiliacionUnisimon++;

      if (cop > 0) {
        paidWithCOPCount++;
        if (cop < minCostCOP) minCostCOP = cop;
        if (cop > maxCostCOP) maxCostCOP = cop;
        if (p.cuartil === 'Q1') {
          q1PaidSum += cop;
          q1PaidCount++;
        }
      }

      if (p.fecha_autorizacion && p.fecha_pago) {
        const d1 = new Date(p.fecha_autorizacion);
        const d2 = new Date(p.fecha_pago);
        if (!isNaN(d1.getTime()) && !isNaN(d2.getTime())) {
          const diff = Math.round(
            (d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24),
          );
          if (diff >= 0 && diff < 365) {
            leadTimeDaysSum += diff;
            leadTimeCount++;
          }
        }
      }

      if (p.en_scopus) inScopusCount++;
      if (p.estado_publicacion === 'EN_SCOPUS_UNISIMON') inScopusUsbAfidCount++;
      if (p.estado_publicacion === 'EN_SCOPUS_OTRO_AFID') {
        inScopusMissingAfidCount++;
      }
      if (p.estado_publicacion === 'PUBLICADO_AUN_NO_SCOPUS') {
        publishedTransitCount++;
      }
      if (p.estado_publicacion === 'EN_PRENSA_O_PROCESO') inPressCount++;
      totalScopusCitations += Number(p.scopus_cited_by) || 0;
    }

    const highImpactCount = q1 + q2;
    const highImpactPct =
      totalArticles > 0 ? Math.round((highImpactCount / totalArticles) * 100) : 0;
    const avgCostCOP =
      paidWithCOPCount > 0 ? Math.round(totalCOP / paidWithCOPCount) : 0;
    const q1AvgCost =
      q1PaidCount > 0 ? Math.round(q1PaidSum / q1PaidCount) : 0;
    const avgLeadTimeDays =
      leadTimeCount > 0 ? Math.round(leadTimeDaysSum / leadTimeCount) : 19;
    const inScopusPct =
      totalArticles > 0 ? Math.round((inScopusCount / totalArticles) * 100) : 0;

    return {
      totalArticles,
      totalCOP,
      totalRetencionCOP,
      q1Count: q1,
      q2Count: q2,
      q3Count: q3,
      q4Count: q4,
      scCount: sc,
      highImpactCount,
      highImpactPct,
      uniqueResearchers: researchersSet.size,
      benefitedFaculties: facultiesSet.size,
      correspondenciaUnisimon,
      correspondenciaPct:
        totalArticles > 0
          ? Math.round((correspondenciaUnisimon / totalArticles) * 100)
          : 0,
      afiliacionUnisimon,
      afiliacionPct:
        totalArticles > 0
          ? Math.round((afiliacionUnisimon / totalArticles) * 100)
          : 0,
      avgCostCOP,
      minCostCOP: minCostCOP === Infinity ? 0 : minCostCOP,
      maxCostCOP,
      q1AvgCost,
      avgLeadTimeDays,
      leadTimeCount,
      inScopusCount,
      inScopusUsbAfidCount,
      inScopusMissingAfidCount,
      publishedTransitCount,
      inPressCount,
      totalScopusCitations,
      inScopusPct,
    };
  }, [activeFilteredPayments]);

  const rankedResearchers = useMemo<RankedResearcherRow[]>(() => {
    const map = new Map<string, Omit<RankedResearcherRow, 'rank'>>();

    for (const p of activeFilteredPayments) {
      const norm = normalizeResearcherName(
        p.investigador,
        p.cedula,
        p.investigador_principal,
      );
      const canonicalFac = normalizeFacultyName(
        p.facultad,
        p.programa_academico,
      );
      let entry = map.get(norm);
      if (!entry) {
        entry = {
          name: norm,
          articlesCount: 0,
          totalCOP: 0,
          avgCOP: 0,
          q1Count: 0,
          q2Count: 0,
          q3Count: 0,
          q4Count: 0,
          scCount: 0,
          faculty:
            canonicalFac !== 'Sin Facultad Asignada'
              ? canonicalFac
              : 'Ciencias de la Salud',
          cedula: p.cedula || null,
          orcid: p.orcid || null,
          scopusAuthorId: p.scopus_author_id || null,
          scopusProfileCount: Array.isArray(p.scopus_author_ids)
            ? p.scopus_author_ids.length
            : 0,
        };
        map.set(norm, entry);
      } else {
        if (
          (!entry.faculty || entry.faculty === 'Sin Facultad Asignada') &&
          canonicalFac !== 'Sin Facultad Asignada'
        ) {
          entry.faculty = canonicalFac;
        }
        if (!entry.cedula && p.cedula) entry.cedula = p.cedula;
        if (!entry.orcid && p.orcid) entry.orcid = p.orcid;
        if (!entry.scopusAuthorId && p.scopus_author_id) {
          entry.scopusAuthorId = p.scopus_author_id;
        }
        if (
          Array.isArray(p.scopus_author_ids) &&
          p.scopus_author_ids.length > entry.scopusProfileCount
        ) {
          entry.scopusProfileCount = p.scopus_author_ids.length;
        }
      }

      entry.articlesCount += 1;
      entry.totalCOP += Number(p.valor_pagado_pesos) || 0;
      if (p.cuartil === 'Q1') entry.q1Count += 1;
      else if (p.cuartil === 'Q2') entry.q2Count += 1;
      else if (p.cuartil === 'Q3') entry.q3Count += 1;
      else if (p.cuartil === 'Q4') entry.q4Count += 1;
      else entry.scCount += 1;
    }

    return Array.from(map.values())
      .map((item) => ({
        ...item,
        avgCOP:
          item.articlesCount > 0
            ? Math.round(item.totalCOP / item.articlesCount)
            : 0,
      }))
      .sort((a, b) => b.articlesCount - a.articlesCount || b.totalCOP - a.totalCOP)
      .map((item, idx) => ({
        ...item,
        rank: idx + 1,
      }));
  }, [activeFilteredPayments]);

  const top10Researchers = useMemo(
    () => rankedResearchers.slice(0, 10),
    [rankedResearchers],
  );

  const topGroups = useMemo(() => {
    const map = new Map<
      string,
      { name: string; count: number; totalCOP: number; q1q2: number }
    >();
    for (const p of activeFilteredPayments) {
      const g = normalizeGroupName(p.grupo_investigacion);
      if (!g) continue;
      let cur = map.get(g);
      if (!cur) {
        cur = { name: g, count: 0, totalCOP: 0, q1q2: 0 };
        map.set(g, cur);
      }
      cur.count += 1;
      cur.totalCOP += Number(p.valor_pagado_pesos) || 0;
      if (p.cuartil === 'Q1' || p.cuartil === 'Q2') cur.q1q2 += 1;
    }
    const sorted = Array.from(map.values())
      .sort((a, b) => b.count - a.count || b.totalCOP - a.totalCOP)
      .slice(0, 8);
    const maxCount = sorted[0]?.count || 1;
    return sorted.map((item) => ({
      ...item,
      sharePct: Math.round((item.count / maxCount) * 100),
      q1q2Pct: item.count > 0 ? Math.round((item.q1q2 / item.count) * 100) : 0,
    }));
  }, [activeFilteredPayments]);

  const handleFilterByResearcher = useCallback((researcherName: string) => {
    setSelectedResearcher(researcherName);
    setSelectedGroup('');
    setSelectedStatus('APROBADOS');
    setSelectedQuartile('all');
    setSelectedPublisher('all');
    setSelectedScopusState('all');
    setUserPickedFaculty(true);
    setSelectedFaculty('all');
    setActiveTab('tabla');
  }, [setActiveTab]);

  const handleFilterByGroup = useCallback((groupName: string) => {
    setSelectedGroup((prev) => (prev === groupName ? '' : groupName));
    setSelectedResearcher('');
    setSelectedStatus('APROBADOS');
    setActiveTab('tabla');
  }, [setActiveTab]);

  /* ─── Charts Data ──────────────────────────────────────────────────────── */

  const quartileCostChartData = useMemo(() => {
    const map: Record<
      string,
      { totalCOP: number; paidCount: number; color: string }
    > = {
      Q1: { totalCOP: 0, paidCount: 0, color: QUARTILE_CHART_FILLS.Q1 },
      Q2: { totalCOP: 0, paidCount: 0, color: QUARTILE_CHART_FILLS.Q2 },
      Q3: { totalCOP: 0, paidCount: 0, color: QUARTILE_CHART_FILLS.Q3 },
      Q4: { totalCOP: 0, paidCount: 0, color: QUARTILE_CHART_FILLS.Q4 },
    };

    for (const p of activeFilteredPayments) {
      const q = p.cuartil;
      if (map[q] && p.valor_pagado_pesos > 0) {
        map[q].totalCOP += p.valor_pagado_pesos;
        map[q].paidCount += 1;
      }
    }

    return Object.entries(map).map(([cuartil, d]) => ({
      cuartil,
      avgCostM:
        d.paidCount > 0
          ? parseFloat((d.totalCOP / d.paidCount / 1000000).toFixed(2))
          : 0,
      avgCostCOP: d.paidCount > 0 ? Math.round(d.totalCOP / d.paidCount) : 0,
      paidCount: d.paidCount,
      color: d.color,
    }));
  }, [activeFilteredPayments]);

  const yearlyTrendData = useMemo(() => {
    const map = new Map<
      number,
      { year: number; articulos: number; totalCOP: number; inversionM: number }
    >();
    for (const y of availableYears) {
      map.set(y, { year: y, articulos: 0, totalCOP: 0, inversionM: 0 });
    }

    for (const p of approvedPayments) {
      if (
        effectiveFaculty !== 'all' &&
        normalizeFacultyName(p.facultad, p.programa_academico) !==
          effectiveFaculty
      ) {
        continue;
      }
      if (selectedQuartile !== 'all' && p.cuartil !== selectedQuartile) continue;
      if (
        selectedPublisher !== 'all' &&
        (p.beneficiario || 'Otro') !== selectedPublisher
      ) {
        continue;
      }
      const bucket = map.get(p.year);
      if (bucket) {
        bucket.articulos += 1;
        bucket.totalCOP += Number(p.valor_pagado_pesos) || 0;
      }
    }

    return Array.from(map.values())
      .map((d) => ({ ...d, inversionM: Math.round(d.totalCOP / 1000000) }))
      .sort((a, b) => a.year - b.year);
  }, [
    approvedPayments,
    availableYears,
    effectiveFaculty,
    selectedQuartile,
    selectedPublisher,
  ]);

  const quartileChartData = useMemo(
    () => [
      { name: 'Q1 (Top)', value: stats.q1Count, color: QUARTILE_CHART_FILLS.Q1 },
      { name: 'Q2 (Alto)', value: stats.q2Count, color: QUARTILE_CHART_FILLS.Q2 },
      {
        name: 'Q3 (Medio)',
        value: stats.q3Count,
        color: QUARTILE_CHART_FILLS.Q3,
      },
      {
        name: 'Q4 (Inicial)',
        value: stats.q4Count,
        color: QUARTILE_CHART_FILLS.Q4,
      },
      ...(stats.scCount > 0
        ? [
            {
              name: 'S/C',
              value: stats.scCount,
              color: QUARTILE_CHART_FILLS['S/C'],
            },
          ]
        : []),
    ],
    [stats],
  );

  const facultyChartData = useMemo(() => {
    const counts = new Map<
      string,
      {
        facultad: string;
        facultadShort: string;
        count: number;
        totalCOP: number;
        inversionM: number;
      }
    >();
    let totalCount = 0;

    for (const p of activeFilteredPayments) {
      const f = normalizeFacultyName(p.facultad, p.programa_academico);
      if (f === 'Sin Facultad Asignada') continue;
      totalCount += 1;
      let cur = counts.get(f);
      if (!cur) {
        cur = {
          facultad: f,
          facultadShort: truncateAxisFaculty(f),
          count: 0,
          totalCOP: 0,
          inversionM: 0,
        };
        counts.set(f, cur);
      }
      cur.count += 1;
      cur.totalCOP += Number(p.valor_pagado_pesos) || 0;
    }

    return Array.from(counts.values())
      .map((item) => ({
        ...item,
        inversionM: Math.round(item.totalCOP / 1000000),
        sharePct: totalCount > 0 ? (item.count / totalCount) * 100 : 0,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
  }, [activeFilteredPayments]);

  const topPublishersData = useMemo(() => {
    const counts = new Map<
      string,
      { name: string; count: number; totalCOP: number; q1q2: number }
    >();
    for (const p of activeFilteredPayments) {
      const b = (p.beneficiario || 'Otro').trim() || 'Otro';
      let cur = counts.get(b);
      if (!cur) {
        cur = { name: b, count: 0, totalCOP: 0, q1q2: 0 };
        counts.set(b, cur);
      }
      cur.count += 1;
      cur.totalCOP += Number(p.valor_pagado_pesos) || 0;
      if (p.cuartil === 'Q1' || p.cuartil === 'Q2') cur.q1q2 += 1;
    }

    const sorted = Array.from(counts.values())
      .sort((a, b) => b.count - a.count || b.totalCOP - a.totalCOP)
      .slice(0, 6);
    const maxCount = sorted[0]?.count || 1;
    return sorted.map((item) => ({
      ...item,
      sharePct: Math.round((item.count / maxCount) * 100),
      q1q2Pct: item.count > 0 ? Math.round((item.q1q2 / item.count) * 100) : 0,
    }));
  }, [activeFilteredPayments]);

  const currencyBreakdown = useMemo(() => {
    const counts = new Map<
      string,
      {
        count: number;
        montoDivisa: number;
        copTotal: number;
        pendingCount: number;
      }
    >();
    for (const p of activeFilteredPayments) {
      const m = p.moneda || 'USD';
      let cur = counts.get(m);
      if (!cur) {
        cur = { count: 0, montoDivisa: 0, copTotal: 0, pendingCount: 0 };
        counts.set(m, cur);
      }
      cur.count += 1;
      cur.montoDivisa += Number(p.monto_divisa || 0);
      cur.copTotal += Number(p.valor_pagado_pesos || 0);
      if (p.es_proyectado) cur.pendingCount += 1;
    }
    return Array.from(counts.entries()).sort(
      (a, b) => b[1].copTotal - a[1].copTotal,
    );
  }, [activeFilteredPayments]);

  const scopusCoverage = useMemo(() => {
    const scopusTotals = liveScopus?.yearlyScopusTotals ?? {};
    const apcCount = activeFilteredPayments.length;
    const totalScopus =
      selectedYears.length === 0
        ? Number(liveScopus?.totalScopus2020_2026 || 0)
        : selectedYears.reduce((acc, yr) => {
            if (yr === VIGENCIA_LE_2019) {
              let leSum = Number(scopusTotals[VIGENCIA_LE_2019]) || 0;
              for (const [k, v] of Object.entries(scopusTotals)) {
                const numK = Number(k);
                if (Number.isFinite(numK) && numK > 0 && numK <= 2019) {
                  leSum += Number(v) || 0;
                }
              }
              return acc + leSum;
            }
            return acc + (Number(scopusTotals[yr]) || 0);
          }, 0);

    const pct =
      totalScopus > 0
        ? parseFloat(((apcCount / totalScopus) * 100).toFixed(1))
        : 0;

    const yearlyScopusComparison = [
      2020, 2021, 2022, 2023, 2024, 2025, 2026,
    ].map((y) => {
      const scopusTotal = scopusTotals[y.toString()] || 0;
      const apcTotal = approvedPayments.filter((p) => {
        if (p.year !== y) return false;
        if (
          effectiveFaculty !== 'all' &&
          normalizeFacultyName(p.facultad, p.programa_academico) !==
            effectiveFaculty
        ) {
          return false;
        }
        if (selectedQuartile !== 'all' && p.cuartil !== selectedQuartile) {
          return false;
        }
        if (
          selectedPublisher !== 'all' &&
          (p.beneficiario || 'Otro') !== selectedPublisher
        ) {
          return false;
        }
        return true;
      }).length;
      const coveragePct =
        scopusTotal > 0
          ? parseFloat(((apcTotal / scopusTotal) * 100).toFixed(1))
          : 0;
      return {
        year: y.toString(),
        scopusTotal,
        apcTotal,
        coveragePct,
      };
    });

    return {
      totalScopus,
      apcCount,
      pct,
      yearlyScopusComparison,
    };
  }, [
    selectedYears,
    activeFilteredPayments.length,
    approvedPayments,
    liveScopus,
    effectiveFaculty,
    selectedQuartile,
    selectedPublisher,
  ]);

  const annualBudgetRows = useMemo<AnnualBudgetTableRow[]>(() => {
    return availableYears.map((yr) => {
      const b = budgets.find((item) => item.year === yr);
      const allocated = b ? Number(b.allocated_budget) || 0 : 350000000;
      let paidFirm = 0;
      let projPending = 0;
      let projCount = 0;

      for (const p of approvedPayments) {
        if (p.year !== yr) continue;
        const val = Number(p.valor_pagado_pesos) || 0;
        if (p.es_proyectado) {
          projPending += val;
          projCount += 1;
        } else {
          paidFirm += val;
        }
      }

      const executed = paidFirm + projPending;
      const remaining = allocated - executed;
      const pct = allocated > 0 ? Math.round((executed / allocated) * 100) : 0;

      return {
        year: yr,
        allocated,
        paidFirm,
        projPending,
        projCount,
        executed,
        remaining,
        pct,
      };
    });
  }, [availableYears, budgets, approvedPayments]);

  /* ─── Multi-Year Comparison & 2027 Strategic Projection State ──────────── */

  const historicalAllFacultiesSeries = useMemo(
    () =>
      computeHistoricalAnnualApcMetrics({
        payments,
        budgets,
        yearlyScopusTotals: liveScopus?.yearlyScopusTotals ?? {},
        facultyFilter: 'all',
      }),
    [payments, budgets, liveScopus],
  );

  const historicalComparisonSeries = useMemo(
    () =>
      comparisonFaculty === 'all'
        ? historicalAllFacultiesSeries
        : computeHistoricalAnnualApcMetrics({
            payments,
            budgets,
            yearlyScopusTotals: liveScopus?.yearlyScopusTotals ?? {},
            facultyFilter: comparisonFaculty,
          }),
    [
      comparisonFaculty,
      historicalAllFacultiesSeries,
      payments,
      budgets,
      liveScopus,
    ],
  );

  const { presets: projection2027Presets, baseTariffUSD: baseTariff2027USD } =
    useMemo(
      () => buildApc2027ScenarioPresets(historicalAllFacultiesSeries),
      [historicalAllFacultiesSeries],
    );

  const savedOfficial2027 = useMemo(
    () => parseSaved2027ScenarioFromBudgets(budgets),
    [budgets],
  );

  const defaultBaselineProjectionParams = useMemo(() => {
    if (savedOfficial2027?.config) {
      const c = savedOfficial2027.config;
      return {
        scenarioKey: c.scenarioKey,
        q1Target: c.q1Target,
        q2Target: c.q2Target,
        q3Target: c.q3Target,
        projectedTrm: c.projectedTrm,
        editorialInflationPct: c.editorialInflationPct,
        targetBudget2027COP: c.targetBudget2027COP,
      };
    }
    const basePreset = projection2027Presets.base;
    const defaultTrm = 3700;
    const estRequiredCop = Math.round(
      (basePreset.q1Target * baseTariff2027USD.Q1 +
        basePreset.q2Target * baseTariff2027USD.Q2 +
        basePreset.q3Target * baseTariff2027USD.Q3) *
        1.03 *
        defaultTrm,
    );
    const defaultBudget =
      Math.max(700_000_000, Math.ceil(estRequiredCop / 50_000_000) * 50_000_000);
    return {
      scenarioKey: 'base' as ApcProjectionScenarioKey,
      q1Target: basePreset.q1Target,
      q2Target: basePreset.q2Target,
      q3Target: basePreset.q3Target,
      projectedTrm: defaultTrm,
      editorialInflationPct: 3,
      targetBudget2027COP: defaultBudget,
    };
  }, [savedOfficial2027, projection2027Presets, baseTariff2027USD]);

  const effectiveProjectionParams =
    userProjectionDraft ?? defaultBaselineProjectionParams;

  const isDirtyFromOfficial2027 = useMemo(() => {
    if (!userProjectionDraft) return false;
    const ref = defaultBaselineProjectionParams;
    return (
      userProjectionDraft.q1Target !== ref.q1Target ||
      userProjectionDraft.q2Target !== ref.q2Target ||
      userProjectionDraft.q3Target !== ref.q3Target ||
      Math.abs(userProjectionDraft.projectedTrm - ref.projectedTrm) > 0.5 ||
      Math.abs(
        userProjectionDraft.editorialInflationPct - ref.editorialInflationPct,
      ) > 0.05 ||
      Math.abs(
        userProjectionDraft.targetBudget2027COP - ref.targetBudget2027COP,
      ) > 100
    );
  }, [userProjectionDraft, defaultBaselineProjectionParams]);

  const projection2027Evaluation = useMemo(
    () =>
      evaluateApc2027Projection({
        payments,
        historicalSeries: historicalAllFacultiesSeries,
        baseTariffUSD: baseTariff2027USD,
        q1Target: effectiveProjectionParams.q1Target,
        q2Target: effectiveProjectionParams.q2Target,
        q3Target: effectiveProjectionParams.q3Target,
        projectedTrm: effectiveProjectionParams.projectedTrm,
        editorialInflationPct: effectiveProjectionParams.editorialInflationPct,
        targetBudget2027COP: effectiveProjectionParams.targetBudget2027COP,
        facultyFilter: 'all',
      }),
    [
      payments,
      historicalAllFacultiesSeries,
      baseTariff2027USD,
      effectiveProjectionParams,
    ],
  );

  const comparisonProjected2027Period = useMemo(() => {
    if (comparisonFaculty === 'all') {
      return projection2027Evaluation.syntheticPeriodMetrics;
    }
    return evaluateApc2027Projection({
      payments,
      historicalSeries: historicalComparisonSeries,
      baseTariffUSD: baseTariff2027USD,
      q1Target: effectiveProjectionParams.q1Target,
      q2Target: effectiveProjectionParams.q2Target,
      q3Target: effectiveProjectionParams.q3Target,
      projectedTrm: effectiveProjectionParams.projectedTrm,
      editorialInflationPct: effectiveProjectionParams.editorialInflationPct,
      targetBudget2027COP: effectiveProjectionParams.targetBudget2027COP,
      facultyFilter: comparisonFaculty,
    }).syntheticPeriodMetrics;
  }, [
    comparisonFaculty,
    projection2027Evaluation,
    payments,
    historicalComparisonSeries,
    baseTariff2027USD,
    effectiveProjectionParams,
  ]);

  const handleSelect2027Preset = useCallback(
    (key: Exclude<ApcProjectionScenarioKey, 'personalizado'>) => {
      const p = projection2027Presets[key];
      setUserProjectionDraft((prev) => {
        const cur = prev ?? defaultBaselineProjectionParams;
        return {
          ...cur,
          scenarioKey: key,
          q1Target: p.q1Target,
          q2Target: p.q2Target,
          q3Target: p.q3Target,
        };
      });
    },
    [projection2027Presets, defaultBaselineProjectionParams],
  );

  const handleChange2027QuartileTarget = useCallback(
    (q: 'Q1' | 'Q2' | 'Q3', nextValue: number) => {
      const clean = Math.max(0, Math.min(300, Math.round(nextValue)));
      setUserProjectionDraft((prev) => {
        const cur = prev ?? defaultBaselineProjectionParams;
        return {
          ...cur,
          scenarioKey: 'personalizado',
          q1Target: q === 'Q1' ? clean : cur.q1Target,
          q2Target: q === 'Q2' ? clean : cur.q2Target,
          q3Target: q === 'Q3' ? clean : cur.q3Target,
        };
      });
    },
    [defaultBaselineProjectionParams],
  );

  const handleChange2027Trm = useCallback(
    (nextTrm: number) => {
      const clean = Math.max(2000, Math.min(8000, nextTrm));
      setUserProjectionDraft((prev) => {
        const cur = prev ?? defaultBaselineProjectionParams;
        return { ...cur, projectedTrm: clean };
      });
    },
    [defaultBaselineProjectionParams],
  );

  const handleChange2027Inflation = useCallback(
    (nextPct: number) => {
      const clean = Math.max(-15, Math.min(30, nextPct));
      setUserProjectionDraft((prev) => {
        const cur = prev ?? defaultBaselineProjectionParams;
        return { ...cur, editorialInflationPct: clean };
      });
    },
    [defaultBaselineProjectionParams],
  );

  const handleChange2027TargetBudget = useCallback(
    (nextCop: number) => {
      const clean = Math.max(0, Math.round(nextCop));
      setUserProjectionDraft((prev) => {
        const cur = prev ?? defaultBaselineProjectionParams;
        return { ...cur, targetBudget2027COP: clean };
      });
    },
    [defaultBaselineProjectionParams],
  );

  const handleSaveOfficial2027Scenario = useCallback(async () => {
    if (!canEdit) return;
    setSavingOfficial2027(true);
    const nowIso = new Date().toISOString();
    const savedBy = profile?.email || profile?.full_name || 'admin';
    const record = serialize2027ScenarioToBudgetRecord({
      scenarioKey: effectiveProjectionParams.scenarioKey,
      q1Target: effectiveProjectionParams.q1Target,
      q2Target: effectiveProjectionParams.q2Target,
      q3Target: effectiveProjectionParams.q3Target,
      projectedTrm: effectiveProjectionParams.projectedTrm,
      editorialInflationPct: effectiveProjectionParams.editorialInflationPct,
      targetBudget2027COP: effectiveProjectionParams.targetBudget2027COP,
      savedBy,
      savedAt: nowIso,
    });

    try {
      const res = await fetch('/api/cloud-store', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          module: 'apc',
          upsertBudget: record,
        }),
      });
      if (!res.ok) {
        toast.error('No se pudo guardar la Meta Oficial 2027 en el servidor.');
        return;
      }
      setBudgets((prev) => {
        const nextRow: APCAnnualBudget = {
          ...record,
          updated_by: savedBy,
          updated_at: nowIso,
        };
        return prev.some((b) => b.year === record.year)
          ? prev.map((b) => (b.year === record.year ? nextRow : b))
          : [...prev, nextRow];
      });
      setUserProjectionDraft(null);
      toast.success(
        `Meta Oficial 2027 guardada (${effectiveProjectionParams.q1Target + effectiveProjectionParams.q2Target + effectiveProjectionParams.q3Target} artículos · $${(effectiveProjectionParams.targetBudget2027COP / 1_000_000).toFixed(0)}M COP).`,
      );
    } catch {
      toast.error('Error de conexión al guardar la Meta Oficial 2027.');
    } finally {
      setSavingOfficial2027(false);
    }
  }, [canEdit, effectiveProjectionParams, profile]);

  const handleDrillDownComparisonQuartile = useCallback(
    (year: number, quartile?: string) => {
      setSelectedYears([String(year)]);
      setSelectedQuartile(quartile ?? 'all');
      setSelectedStatus('APROBADOS');
      if (comparisonFaculty !== 'all') {
        setUserPickedFaculty(true);
        setSelectedFaculty(comparisonFaculty);
      }
      setActiveTab('tabla');
    },
    [comparisonFaculty, setActiveTab],
  );

  const handleOpen2027InComparison = useCallback(() => {
    setComparisonYears(['2025', '2026', '2027']);
    setActiveTab('comparativo');
  }, [setActiveTab]);

  /* ─── Actions: FX, Exports, Budget & Payment CRUD ──────────────────────── */

  const handleApplyProjectedTrm = async (newTrmUsdCop: number) => {
    if (!newTrmUsdCop || newTrmUsdCop < 2000 || newTrmUsdCop > 8000) return;
    setProjectedTrmInput(newTrmUsdCop);
    setSavingProjection(true);

    const updatedPayments = payments.map((p) => {
      if (!p.es_proyectado) return p;
      const curr = p.moneda || 'USD';
      const factorUsd = FX_CROSS_USD[curr] || p.tasa_divisa_usd || 1;
      const tasaCop = Number((factorUsd * newTrmUsdCop).toFixed(2));
      const newCop = Math.round(
        (Number(p.monto_divisa) || 0) * factorUsd * newTrmUsdCop,
      );
      return {
        ...p,
        trm_aplicada: newTrmUsdCop,
        tasa_divisa_cop: tasaCop,
        valor_pagado_pesos: newCop,
      };
    });
    setPayments(updatedPayments);

    try {
      await fetch('/api/cloud-store', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ module: 'apc', payments: updatedPayments }),
      });
      toast.success(
        `TRM proyectada ($${newTrmUsdCop.toLocaleString('es-CO')} COP/USD) aplicada.`,
      );
    } catch {
      toast.error('Se actualizó localmente, pero falló la sincronización en nube.');
    } finally {
      setSavingProjection(false);
    }
  };

  const handleExportWord = async () => {
    try {
      setExportingWord(true);
      const { generateAPCWordReport } = await import('@/lib/apcWordGenerator');
      const exportYearLabel = formatVigenciaSelectionLabel(selectedYears, 'all');
      const budgetPayload: APCBudgetExport | undefined =
        selectedYears.length > 0
          ? {
              year: budgetInfo.year,
              allocated_budget: budgetInfo.allocated_budget,
              executed_budget: budgetInfo.executed_budget,
              remaining_budget: budgetInfo.remaining_budget,
              execution_pct: budgetInfo.execution_pct,
            }
          : undefined;
      const exportPayments: APCPaymentExport[] = fullyFilteredPayments.map(
        (p) => ({
          year: p.year,
          consecutive: p.consecutive,
          investigador: p.investigador,
          articulo: p.articulo,
          revista: p.revista,
          cuartil: p.cuartil,
          beneficiario: p.beneficiario,
          valor_factura_divisa: p.valor_factura_divisa,
          valor_pagado_pesos: p.valor_pagado_pesos,
          estado_final: p.estado_final,
          facultad: p.facultad,
        }),
      );

      await generateAPCWordReport({
        yearFilter: exportYearLabel,
        budgetInfo: budgetPayload,
        stats: {
          totalArticles: stats.totalArticles,
          totalCOP: stats.totalCOP,
          q1Count: stats.q1Count,
          q2Count: stats.q2Count,
          q3Count: stats.q3Count,
          q4Count: stats.q4Count,
          scCount: stats.scCount,
          highImpactPct: stats.highImpactPct,
          avgCostCOP: stats.avgCostCOP,
        },
        scopusBenchmark: scopusCoverage,
        payments: exportPayments,
      });
      toast.success(
        `Informe ejecutivo Word generado (${formatVigenciaSelectionLabel(selectedYears)}).`,
      );
    } catch {
      toast.error('No fue posible generar el informe Word.');
    } finally {
      setExportingWord(false);
    }
  };

  const handleExportExcel = async () => {
    try {
      setExportingExcel(true);
      const { exportAPCToExcel } = await import('@/lib/apcExcelGenerator');
      const exportYearLabel = formatVigenciaSelectionLabel(selectedYears, 'all');
      const budgetPayload: APCBudgetExport | undefined =
        selectedYears.length > 0
          ? {
              year: budgetInfo.year,
              allocated_budget: budgetInfo.allocated_budget,
              executed_budget: budgetInfo.executed_budget,
              remaining_budget: budgetInfo.remaining_budget,
              execution_pct: budgetInfo.execution_pct,
            }
          : undefined;

      await exportAPCToExcel({
        yearFilter: exportYearLabel,
        budgetInfo: budgetPayload,
        stats: {
          totalArticles: stats.totalArticles,
          totalCOP: stats.totalCOP,
          q1Count: stats.q1Count,
          q2Count: stats.q2Count,
          q3Count: stats.q3Count,
          q4Count: stats.q4Count,
          scCount: stats.scCount,
          highImpactPct: stats.highImpactPct,
          avgCostCOP: stats.avgCostCOP,
        },
        scopusBenchmark: scopusCoverage,
        annualQuartileSeries: canSeeMoney
          ? historicalAllFacultiesSeries
          : undefined,
        projection2027: canSeeMoney ? projection2027Evaluation : undefined,
        payments: fullyFilteredPayments,
      });
      toast.success(
        `Libro Excel de pagos APC exportado (${formatVigenciaSelectionLabel(selectedYears)}).`,
      );
    } catch {
      toast.error('No fue posible exportar el archivo Excel.');
    } finally {
      setExportingExcel(false);
    }
  };

  const openBudgetEditor = useCallback(
    (yearTarget?: number, allocatedTarget?: number) => {
      const firstNumericYear = selectedYears
        .map((y) => parseInt(y, 10))
        .find((n) => Number.isFinite(n) && n >= 2020);
      const yr = yearTarget ?? firstNumericYear ?? 2026;
      const existing = budgets.find((b) => b.year === yr);
      setBudgetEditYear(yr);
      setBudgetEditAmount(
        allocatedTarget ?? (existing ? existing.allocated_budget : 400000000),
      );
      setShowBudgetModal(true);
    },
    [selectedYears, budgets],
  );

  const handleSaveBudget = async () => {
    setSavingBudget(true);
    const updated = budgets.some((b) => b.year === budgetEditYear)
      ? budgets.map((b) =>
          b.year === budgetEditYear
            ? { ...b, allocated_budget: budgetEditAmount }
            : b,
        )
      : [...budgets, { year: budgetEditYear, allocated_budget: budgetEditAmount }];
    setBudgets(updated);

    try {
      await fetch('/api/cloud-store', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          module: 'apc',
          upsertBudget: {
            year: budgetEditYear,
            allocated_budget: budgetEditAmount,
          },
        }),
      });
      toast.success(`Bolsa presupuestal ${budgetEditYear} actualizada.`);
      setShowBudgetModal(false);
    } catch {
      toast.error('No se pudo sincronizar la bolsa en la nube.');
    } finally {
      setSavingBudget(false);
    }
  };

  const handleOpenCreateSheet = useCallback(() => {
    const baseTrm = liveTrmSpot?.usdCop
      ? Number(liveTrmSpot.usdCop.toFixed(2))
      : projectedTrmInput;
    setEditingPayment(null);
    setDoiLookupQuery('');
    setDoiLookupMsg(null);
    setFormState(
      createEmptyFormState(
        baseTrm,
        effectiveFaculty !== 'all' ? effectiveFaculty : undefined,
      ),
    );
    setShowPaymentSheet(true);
  }, [liveTrmSpot, projectedTrmInput, effectiveFaculty]);

  const handleOpenEditSheet = useCallback(
    (payment: APCPayment) => {
      const baseTrm = liveTrmSpot?.usdCop
        ? Number(liveTrmSpot.usdCop.toFixed(2))
        : projectedTrmInput;
      setEditingPayment(payment);
      setDoiLookupQuery(payment.scopus_doi || payment.scopus_eid || '');
      setDoiLookupMsg(null);
      setFormState(createFormStateFromPayment(payment, baseTrm));
      setShowPaymentSheet(true);
    },
    [liveTrmSpot, projectedTrmInput],
  );

  const updateFormWithFx = useCallback(
    (patch: Partial<APCFormState>, autoComputeCop = false) => {
      setFormState((prev) => {
        const next = { ...prev, ...patch };
        if (autoComputeCop) {
          const monto = parseFloat(next.monto_divisa);
          const trm = parseFloat(next.trm_aplicada);
          if (!isNaN(monto) && monto > 0) {
            next.valor_factura_divisa = `${monto} ${next.moneda}`;
            if (next.moneda === 'COP') {
              next.valor_pagado_pesos = String(Math.round(monto));
            } else if (!isNaN(trm) && trm > 0) {
              const factor = FX_CROSS_USD[next.moneda] ?? 1;
              next.valor_pagado_pesos = String(Math.round(monto * factor * trm));
            }
          }
        }
        return next;
      });
    },
    [],
  );

  const handleLookupArticleForForm = async () => {
    const q = doiLookupQuery.trim();
    if (!q) return;
    setDoiLookupLoading(true);
    setDoiLookupMsg(null);
    try {
      const res = await fetch(
        `/api/live-sync?action=lookup-article&query=${encodeURIComponent(q)}`,
      );
      const meta = (await res.json()) as LiveArticleLookupResult;
      if (!res.ok || !meta.found) {
        setDoiLookupMsg({
          tone: 'warning',
          text: 'No se encontró ese DOI, EID o título en Scopus ni Crossref.',
        });
        return;
      }

      const unisimonLead =
        meta.unisimonAuthors?.[0]?.fullName ||
        meta.authors?.[0]?.fullName ||
        '';
      const formattedInv = unisimonLead
        ? (meta.authors?.length ?? 0) > 1
          ? `${unisimonLead} y equipo`
          : unisimonLead
        : '';

      const catalogHit = formattedInv
        ? docentesOptions.find((a) =>
            normalizeSearchText(formattedInv).includes(
              normalizeSearchText(a.name),
            ),
          )
        : undefined;

      setFormState((prev) => ({
        ...prev,
        articulo: meta.title || prev.articulo,
        revista: meta.journalName || prev.revista,
        issn: meta.issn || prev.issn,
        beneficiario: meta.publisher || prev.beneficiario,
        cuartil:
          meta.quartile && meta.quartile !== 'S/C'
            ? meta.quartile
            : prev.cuartil,
        year: meta.year ? String(meta.year) : prev.year,
        link_publicacion: meta.doi
          ? `https://doi.org/${meta.doi}`
          : prev.link_publicacion,
        investigador: formattedInv || prev.investigador,
        cedula: catalogHit?.docId || prev.cedula,
        facultad: catalogHit?.faculty || prev.facultad,
      }));

      setDoiLookupMsg({
        tone: 'success',
        text: `Cargado desde ${meta.source || 'Scopus/Crossref'}: Cuartil ${meta.quartile || 'S/C'} · ${meta.authors?.length || 0} autores (${meta.unisimonAuthors?.length || 0} Unisimón).`,
      });
    } catch {
      setDoiLookupMsg({
        tone: 'danger',
        text: 'Error de red consultando metadatos bibliográficos.',
      });
    } finally {
      setDoiLookupLoading(false);
    }
  };

  const handleSubmitPaymentForm = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSavingPayment(true);

    const rawInvInput = formState.investigador.trim() || 'Sin Investigador';
    const catalogHit = docentesOptions.find(
      (a) =>
        normalizeSearchText(rawInvInput).includes(normalizeSearchText(a.name)) ||
        (a.docId ? rawInvInput.includes(a.docId) : false),
    );

    const parsedMonto = formState.monto_divisa
      ? Number(formState.monto_divisa)
      : null;
    const parsedTrm = formState.trm_aplicada
      ? Number(formState.trm_aplicada)
      : null;
    const factorUsd = FX_CROSS_USD[formState.moneda] ?? 1;
    const isPending = formState.estado_final === 'PENDIENTE';

    const recordToSave: APCPayment = {
      ...(editingPayment ?? {}),
      id: editingPayment?.id ?? `apc-${Date.now()}`,
      year: parseInt(formState.year, 10) || 2026,
      investigador: rawInvInput,
      investigador_principal:
        catalogHit?.name ||
        editingPayment?.investigador_principal ||
        normalizeResearcherName(rawInvInput),
      cedula:
        formState.cedula.trim() ||
        catalogHit?.docId ||
        editingPayment?.cedula ||
        null,
      orcid: catalogHit?.orcid || editingPayment?.orcid || null,
      scopus_author_id:
        catalogHit?.scopusAuthorId || editingPayment?.scopus_author_id || null,
      scopus_author_ids:
        catalogHit?.scopusAuthorIds ||
        editingPayment?.scopus_author_ids ||
        [],
      articulo: formState.articulo.trim() || 'Sin Título',
      revista: formState.revista.trim() || 'Sin Revista',
      issn: formState.issn.trim() || null,
      cuartil: formState.cuartil || 'Q1',
      beneficiario: formState.beneficiario.trim() || 'Editorial',
      moneda: formState.moneda || 'USD',
      monto_divisa: parsedMonto,
      trm_aplicada: parsedTrm,
      tasa_divisa_usd: factorUsd,
      tasa_divisa_cop:
        parsedTrm && formState.moneda !== 'COP'
          ? Number((factorUsd * parsedTrm).toFixed(2))
          : null,
      valor_factura_divisa:
        formState.valor_factura_divisa.trim() ||
        (parsedMonto ? `${parsedMonto} ${formState.moneda}` : null),
      valor_pagado_pesos: Number(formState.valor_pagado_pesos) || 0,
      consecutivo_factura: formState.consecutivo_factura.trim() || null,
      orden_compra: formState.orden_compra.trim() || null,
      fecha_autorizacion: formState.fecha_autorizacion.trim() || null,
      fecha_pago: formState.fecha_pago.trim() || null,
      estado_final: formState.estado_final || 'PAGADA',
      es_proyectado: isPending,
      fuente_cop: isPending
        ? 'TRM_PROYECTADA'
        : editingPayment?.fuente_cop || 'TESORERIA_REAL',
      facultad: formState.facultad || 'Ciencias de la Salud',
      grupo_investigacion: formState.grupo_investigacion.trim() || null,
      link_publicacion: formState.link_publicacion.trim() || null,
      autor_correspondencia: formState.autor_correspondencia || 'SI',
      afiliacion_institucional: formState.afiliacion_institucional || 'SI',
      observaciones: formState.observaciones.trim() || null,
    };

    if (editingPayment) {
      setPayments((prev) =>
        prev.map((p) => (p.id === recordToSave.id ? recordToSave : p)),
      );
      if (selectedPayment?.id === recordToSave.id) {
        setSelectedPayment(recordToSave);
      }
    } else {
      setPayments((prev) => [recordToSave, ...prev]);
    }

    try {
      const res = await fetch('/api/cloud-store', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ module: 'apc', newPayment: recordToSave }),
      });
      if (res.ok) {
        toast.success(
          editingPayment
            ? 'Registro APC actualizado correctamente.'
            : 'Nuevo pago APC registrado en la nube.',
        );
      } else {
        toast.error('Guardado local; error al persistir en servidor.');
      }
    } catch {
      toast.error('Guardado local; sin conexión con el servidor.');
    } finally {
      setSavingPayment(false);
      setShowPaymentSheet(false);
    }
  };

  const handleVerifySelectedPaymentInScopus = async (payment: APCPayment) => {
    const queryTarget =
      payment.scopus_doi ||
      payment.scopus_eid ||
      payment.link_publicacion ||
      payment.articulo;
    if (!queryTarget) return;

    setDetailScopusCheck({
      paymentId: payment.id,
      loading: true,
      result: null,
    });
    try {
      const res = await fetch(
        `/api/live-sync?action=lookup-article&query=${encodeURIComponent(queryTarget)}`,
      );
      const data = (await res.json()) as LiveArticleLookupResult;
      if (!res.ok || !data.found) {
        setDetailScopusCheck({
          paymentId: payment.id,
          loading: false,
          result: null,
          error:
            'Aún no figura indexado con ese identificador en la consulta en vivo de Scopus / Crossref.',
        });
      } else {
        setDetailScopusCheck({
          paymentId: payment.id,
          loading: false,
          result: data,
        });
      }
    } catch {
      setDetailScopusCheck({
        paymentId: payment.id,
        loading: false,
        result: null,
        error: 'No fue posible consultar Elsevier Scopus en este momento.',
      });
    }
  };

  /* ─── DataTable Column Definitions ─────────────────────────────────────── */

  const researcherColumns = useMemo<ColumnDef<RankedResearcherRow>[]>(
    () => [
      {
        id: 'rank',
        header: 'Posición',
        accessorFn: (row) => row.rank,
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold tabular-nums text-fg-muted">
            #{row.original.rank}
          </span>
        ),
      },
      {
        id: 'investigador',
        header: 'Investigador',
        accessorFn: (row) => row.name,
        cell: ({ row }) => {
          const prof = row.original;
          return (
            <div className="min-w-0 space-y-0.5 text-left">
              <div className="font-semibold text-sm text-fg break-words">
                {prof.name}
              </div>
              <div className="text-xs text-fg-muted">{prof.faculty}</div>
              {prof.scopusAuthorId || prof.orcid || prof.scopusProfileCount > 1 ? (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {prof.scopusAuthorId ? (
                    <a
                      href={`https://www.scopus.com/authid/detail.uri?authorId=${prof.scopusAuthorId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-[10.5px] text-info hover:underline"
                    >
                      <span>AU-ID {prof.scopusAuthorId}</span>
                      <ExternalLink className="size-3" aria-hidden="true" />
                    </a>
                  ) : null}
                  {prof.scopusProfileCount > 1 ? (
                    <Badge tone="warning" size="sm">
                      {prof.scopusProfileCount} AU-IDs
                    </Badge>
                  ) : null}
                  {prof.orcid ? (
                    <a
                      href={prof.orcid}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-[10.5px] text-primary hover:underline"
                    >
                      <span>ORCID</span>
                      <ExternalLink className="size-3" aria-hidden="true" />
                    </a>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'papers',
        header: 'Artículos',
        accessorFn: (row) => row.articlesCount,
        cell: ({ row }) => (
          <Badge tone="primary" size="sm" className="tabular-nums font-mono">
            {row.original.articlesCount}
          </Badge>
        ),
      },
      {
        id: 'cuartiles',
        header: 'Cuartiles',
        accessorFn: (row) => row.q1Count * 100 + row.q2Count,
        cell: ({ row }) => {
          const prof = row.original;
          const others = prof.articlesCount - prof.q1Count - prof.q2Count;
          return (
            <div className="flex flex-wrap items-center gap-1">
              {prof.q1Count > 0 ? (
                <Badge tone="success" size="sm" className="tabular-nums">
                  {prof.q1Count} Q1
                </Badge>
              ) : null}
              {prof.q2Count > 0 ? (
                <Badge tone="info" size="sm" className="tabular-nums">
                  {prof.q2Count} Q2
                </Badge>
              ) : null}
              {others > 0 ? (
                <Badge tone="neutral" size="sm" className="tabular-nums">
                  {others} Q3/Q4
                </Badge>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'total_cop',
        header: 'Total Invertido (COP)',
        accessorFn: (row) => row.totalCOP,
        cell: ({ row }) => (
          <div className="sm:text-right font-mono text-xs sm:text-sm font-semibold tabular-nums text-fg sm:whitespace-nowrap">
            ${row.original.totalCOP.toLocaleString('es-CO')} COP
          </div>
        ),
      },
      {
        id: 'promedio_cop',
        header: 'Promedio / Paper',
        accessorFn: (row) => row.avgCOP,
        cell: ({ row }) => (
          <div className="sm:text-right font-mono text-xs text-fg-muted tabular-nums sm:whitespace-nowrap">
            ${row.original.avgCOP.toLocaleString('es-CO')}
          </div>
        ),
      },
      {
        id: 'accion',
        header: 'Acción',
        enableSorting: false,
        cell: ({ row }) => (
          <div data-stack-full="true" className="flex justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              rightIcon={<ArrowRight className="size-3.5" aria-hidden="true" />}
              onClick={() => handleFilterByResearcher(row.original.name)}
            >
              Ver artículos
            </Button>
          </div>
        ),
      },
    ],
    [handleFilterByResearcher],
  );

  const paymentColumns = useMemo<ColumnDef<APCPayment>[]>(
    () => [
      {
        id: 'vigencia',
        header: 'Vigencia',
        accessorFn: (row) => row.year * 10000 + (row.consecutive || 0),
        cell: ({ row }) => (
          <div className="flex sm:flex-col items-center sm:items-start gap-1.5 sm:gap-0.5 tabular-nums">
            <Badge tone="neutral" size="sm" className="font-mono">
              {row.original.year}
            </Badge>
            {row.original.consecutive ? (
              <span className="font-mono text-[11px] text-fg-subtle">
                #{row.original.consecutive}
              </span>
            ) : null}
          </div>
        ),
      },
      {
        id: 'investigador',
        header: 'Investigador',
        accessorFn: (row) =>
          normalizeResearcherName(
            row.investigador,
            row.cedula,
            row.investigador_principal,
          ),
        cell: ({ row }) => {
          const p = row.original;
          return (
            <div className="min-w-0 space-y-0.5 text-left">
              <div className="font-semibold text-sm text-fg break-words">
                {p.investigador}
              </div>
              <div className="text-xs text-fg-muted">
                {normalizeFacultyName(p.facultad, p.programa_academico)}
              </div>
            </div>
          );
        },
      },
      {
        id: 'articulo',
        header: 'Artículo y Revista',
        accessorFn: (row) => row.articulo,
        cell: ({ row }) => {
          const p = row.original;
          const scopusBadge = getScopusPublicationBadge(p);
          return (
            <div className="min-w-0 max-w-md space-y-1.5 text-left">
              <div className="font-medium text-xs sm:text-sm text-fg leading-snug break-words">
                {p.articulo}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone="info" size="sm">
                  {p.revista}
                </Badge>
                {p.issn ? (
                  <span className="font-mono text-[11px] text-fg-subtle">
                    {/^e?-?issn/i.test(p.issn.trim())
                      ? p.issn.replace(/^issn:\s*issn:/i, 'ISSN:')
                      : `ISSN ${p.issn}`}
                  </span>
                ) : null}
                {scopusBadge ? (
                  <Badge tone={scopusBadge.tone} size="sm" dot>
                    {scopusBadge.label}
                  </Badge>
                ) : null}
                {Array.isArray(p.sdg_goals) && p.sdg_goals.length > 0 ? (
                  <Badge tone="primary" size="sm">
                    {p.sdg_goals.map((g) => `ODS ${g}`).join(' · ')}
                  </Badge>
                ) : null}
              </div>
            </div>
          );
        },
      },
      {
        id: 'cuartil',
        header: 'Cuartil',
        accessorFn: (row) => row.cuartil || 'S/C',
        cell: ({ row }) => (
          <Badge
            tone={getQuartileBadgeTone(row.original.cuartil)}
            size="sm"
            className="font-mono"
          >
            {row.original.cuartil || 'S/C'}
          </Badge>
        ),
      },
      {
        id: 'editorial',
        header: canSeeMoney ? 'Editorial y Divisa' : 'Editorial',
        accessorFn: (row) => row.beneficiario || '',
        cell: ({ row }) => (
          <div className="min-w-0 space-y-0.5 text-left">
            <div className="text-xs sm:text-sm font-medium text-fg break-words">
              {row.original.beneficiario}
            </div>
            {canSeeMoney && row.original.valor_factura_divisa ? (
              <div className="font-mono text-[11px] text-fg-muted tabular-nums">
                {row.original.valor_factura_divisa}
              </div>
            ) : null}
          </div>
        ),
      },
      ...(canSeeMoney
        ? ([
            {
              id: 'monto_cop',
              header: 'Valor COP',
              accessorFn: (row) => Number(row.valor_pagado_pesos) || 0,
              cell: ({ row }) => {
                const p = row.original;
                const cop = Number(p.valor_pagado_pesos) || 0;
                return (
                  <div className="sm:text-right space-y-0.5 tabular-nums sm:whitespace-nowrap">
                    <div
                      className={cn(
                        'font-mono text-xs sm:text-sm font-semibold',
                        p.es_proyectado
                          ? 'text-warning'
                          : cop > 0
                            ? 'text-fg'
                            : 'text-fg-subtle',
                      )}
                    >
                      {cop > 0
                        ? `$${cop.toLocaleString('es-CO')}`
                        : isExcludedApcStatus(p.estado_final)
                          ? '$0 (No avalada)'
                          : 'En trámite'}
                    </div>
                    {cop > 0 ? (
                      <div className="font-mono text-[10.5px] text-fg-muted">
                        {p.es_proyectado
                          ? `Proy. $${(p.tasa_divisa_cop || p.trm_aplicada || 0).toLocaleString('es-CO', { maximumFractionDigits: 0 })}/${p.moneda || 'USD'}`
                          : p.fuente_cop === 'TRM_FECHA_PAGO'
                            ? `TRM $${(p.tasa_divisa_cop || p.trm_aplicada || 0).toLocaleString('es-CO', { maximumFractionDigits: 0 })}/${p.moneda || 'USD'}`
                            : 'Tesorería real'}
                      </div>
                    ) : null}
                  </div>
                );
              },
            },
          ] as ColumnDef<APCPayment>[])
        : []),
      {
        id: 'estado',
        header: 'Estado',
        accessorFn: (row) => row.estado_final || 'PAGADA',
        cell: ({ row }) => (
          <Badge
            tone={getStatusBadgeTone(
              row.original.estado_final,
              row.original.es_proyectado,
            )}
            size="sm"
          >
            {row.original.estado_final || 'PAGADA'}
          </Badge>
        ),
      },
      {
        id: 'acciones',
        header: 'Acciones',
        enableSorting: false,
        cell: ({ row }) => (
          <div
            data-stack-full="true"
            className="flex flex-wrap items-center justify-end gap-1.5"
          >
            <Button
              type="button"
              variant="outline"
              size="sm"
              leftIcon={<Eye className="size-3.5" aria-hidden="true" />}
              onClick={() => setSelectedPayment(row.original)}
            >
              Detalle
            </Button>
            {canEdit ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={`Editar pago de ${row.original.investigador}`}
                leftIcon={<Pencil className="size-3.5" aria-hidden="true" />}
                onClick={() => handleOpenEditSheet(row.original)}
              >
                Editar
              </Button>
            ) : null}
          </div>
        ),
      },
    ],
    [canEdit, canSeeMoney, handleOpenEditSheet],
  );

  const budgetColumns = useMemo<ColumnDef<AnnualBudgetTableRow>[]>(
    () => [
      {
        id: 'vigencia',
        header: 'Vigencia Fiscal',
        accessorFn: (row) => row.year,
        cell: ({ row }) => (
          <div className="flex items-center gap-2 font-display font-semibold text-sm text-fg tabular-nums">
            <span>{row.original.year}</span>
            {row.original.year === 2026 ? (
              <Badge tone="primary" size="sm" dot>
                Vigente
              </Badge>
            ) : null}
          </div>
        ),
      },
      {
        id: 'asignado_cop',
        header: 'Bolsa Asignada (COP)',
        accessorFn: (row) => row.allocated,
        cell: ({ row }) => (
          <div className="sm:text-right font-mono text-xs sm:text-sm font-semibold tabular-nums text-fg sm:whitespace-nowrap">
            ${row.original.allocated.toLocaleString('es-CO')} COP
          </div>
        ),
      },
      {
        id: 'ejecutado_cop',
        header: 'Total Invertido / Liquidado',
        accessorFn: (row) => row.executed,
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="sm:text-right space-y-0.5 tabular-nums sm:whitespace-nowrap">
              <div className="font-mono text-xs sm:text-sm font-semibold text-primary">
                ${r.executed.toLocaleString('es-CO')} COP
              </div>
              {r.projPending > 0 ? (
                <div className="font-mono text-[10.5px] text-fg-muted">
                  Firme ${(r.paidFirm / 1000000).toFixed(1)}M + Proy. ({r.projCount}) $
                  {(r.projPending / 1000000).toFixed(1)}M
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'saldo_cop',
        header: 'Saldo Disponible',
        accessorFn: (row) => row.remaining,
        cell: ({ row }) => (
          <div
            className={cn(
              'sm:text-right font-mono text-xs sm:text-sm font-semibold tabular-nums sm:whitespace-nowrap',
              row.original.remaining >= 0 ? 'text-info' : 'text-danger',
            )}
          >
            ${row.original.remaining.toLocaleString('es-CO')} COP
          </div>
        ),
      },
      {
        id: 'consumo_pct',
        header: '% Consumo',
        accessorFn: (row) => row.pct,
        cell: ({ row }) => {
          const pct = row.original.pct;
          const tone =
            pct >= 95 ? 'danger' : pct >= 80 ? 'warning' : 'primary';
          return (
            <div className="flex items-center gap-2.5 min-w-0 sm:w-40">
              <Progress
                value={Math.min(100, Math.max(0, pct))}
                tone={tone}
                className="flex-1"
              />
              <span className="font-mono text-xs font-semibold tabular-nums text-fg shrink-0">
                {pct}%
              </span>
            </div>
          );
        },
      },
      {
        id: 'acciones',
        header: 'Acciones',
        enableSorting: false,
        cell: ({ row }) =>
          canEdit ? (
            <div data-stack-full="true" className="flex justify-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                leftIcon={
                  <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                }
                onClick={() =>
                  openBudgetEditor(row.original.year, row.original.allocated)
                }
              >
                Ajustar
              </Button>
            </div>
          ) : (
            <span className="text-xs text-fg-subtle">Solo consulta</span>
          ),
      },
    ],
    [canEdit, openBudgetEditor],
  );

  /* ─── UI Summaries & Badges ────────────────────────────────────────────── */

  const activeFilterSummary = useMemo(() => {
    const parts: string[] = [];
    if (selectedYears.length > 0) {
      parts.push(`Vigencia: ${formatVigenciaSelectionLabel(selectedYears)}`);
    }
    if (effectiveFaculty !== 'all') parts.push(`Facultad: ${effectiveFaculty}`);
    if (selectedQuartile !== 'all') parts.push(`Cuartil ${selectedQuartile}`);
    if (selectedPublisher !== 'all') {
      parts.push(`Editorial: ${selectedPublisher}`);
    }
    if (selectedStatus !== 'all') parts.push(`Estado: ${selectedStatus}`);
    if (selectedScopusState !== 'all') {
      const labels: Record<string, string> = {
        en_scopus: 'En Scopus',
        sin_afid: 'Sin AF-ID USB',
        en_transito: 'Tránsito Scopus',
        en_prensa: 'En prensa',
      };
      parts.push(`Scopus: ${labels[selectedScopusState] ?? selectedScopusState}`);
    }
    if (selectedResearcher) parts.push(`Investigador: ${selectedResearcher}`);
    if (selectedGroup) parts.push(`Grupo: ${selectedGroup}`);
    return `Filtro activo (${fullyFilteredPayments.length} de ${payments.length} registros): ${parts.join(' · ')}`;
  }, [
    selectedYears,
    effectiveFaculty,
    selectedQuartile,
    selectedPublisher,
    selectedStatus,
    selectedScopusState,
    selectedResearcher,
    selectedGroup,
    fullyFilteredPayments.length,
    payments.length,
  ]);

  const budgetProgressTone: 'primary' | 'warning' | 'danger' =
    budgetInfo.execution_pct >= 95
      ? 'danger'
      : budgetInfo.execution_pct >= 80
        ? 'warning'
        : 'primary';

  const budgetBadge: { text: string; tone: MetrikBadgeTone } = hasSubFilters
    ? {
        text: `${activeFilteredPayments.length} de ${budgetInfo.global_count} artículos del periodo`,
        tone: 'info',
      }
    : budgetInfo.execution_pct >= 95
      ? { text: 'Límite presupuestal', tone: 'danger' }
      : budgetInfo.execution_pct >= 80
        ? { text: 'Alto consumo', tone: 'warning' }
        : { text: 'Margen óptimo', tone: 'success' };

  const selectedPaymentShareText = useMemo(() => {
    if (!selectedPayment) return '';
    const copStr =
      selectedPayment.valor_pagado_pesos > 0
        ? `$${selectedPayment.valor_pagado_pesos.toLocaleString('es-CO')} COP`
        : 'En trámite ($0 COP)';
    return [
      `Seguimiento APC — Universidad Simón Bolívar (${selectedPayment.year})`,
      `Investigador: ${selectedPayment.investigador}`,
      `Artículo: ${selectedPayment.articulo}`,
      `Revista: ${selectedPayment.revista} (${selectedPayment.cuartil || 'S/C'})`,
      `Editorial: ${selectedPayment.beneficiario}`,
      canSeeMoney
        ? `Valor: ${copStr}${selectedPayment.valor_factura_divisa ? ` (${selectedPayment.valor_factura_divisa})` : ''}`
        : '',
      `Estado: ${selectedPayment.estado_final}`,
      selectedPayment.scopus_doi
        ? `DOI: https://doi.org/${selectedPayment.scopus_doi}`
        : selectedPayment.link_publicacion
          ? `Enlace: ${selectedPayment.link_publicacion}`
          : '',
    ]
      .filter(Boolean)
      .join('\n');
  }, [selectedPayment, canSeeMoney]);

  if (loading && payments.length === 0) {
    return (
      <MetrikPageShell>
        <MetrikLoadingState kpiCount={6} rows={6} />
      </MetrikPageShell>
    );
  }

  return (
    <MetrikPageShell>
      {/* ─── 1. CABECERA EJECUTIVA METRI-K ──────────────────────────────────── */}
      <MetrikPageHeader
        eyebrow="APOYOS EDITORIALES · FONDO INSTITUCIONAL APC"
        badgeText={
          canSeeMoney
            ? liveTrmSpot?.usdCop
              ? `TRM Vigente: $${liveTrmSpot.usdCop.toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} COP/USD`
              : `TRM Proyectada: $${projectedTrmInput.toLocaleString('es-CO')} COP/USD`
            : 'Seguimiento y Respuesta'
        }
        badgeTone="info"
        title={
          canSeeMoney
            ? 'Control de Pagos APC y Bolsa Presupuestal'
            : 'Seguimiento y Solicitudes de Apoyo APC'
        }
        description={
          canSeeMoney
            ? 'Ejecución financiera por vigencia, bandeja de solicitudes, impacto en cuartiles SCImago (Q1–Q4), convenios Read & Publish y auditoría Scopus.'
            : 'Bandeja operativa para responder solicitudes de apoyo APC de tus grupos e investigadores, seguimiento de indexación en Scopus y convenios Read & Publish.'
        }
        metadata={
          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
            <span>Líder: Fernando A. Peñaranda</span>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => setShowLiveScopusModal(true)}
              className="inline-flex items-center gap-1 font-medium text-info hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
            >
              <RefreshCw className="size-3" aria-hidden="true" />
              <span className="tabular-nums">
                Scopus en vivo ({scopusCoverage.totalScopus.toLocaleString('es-CO')})
              </span>
            </button>
          </div>
        }
        actions={
          <>
            <MetrikShareViewButton
              title={
                canSeeMoney
                  ? 'Pagos APC y Bolsa Presupuestal — Unisimón'
                  : 'Seguimiento de Solicitudes APC — Unisimón'
              }
            />
            {canSeeMoney ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  loading={exportingExcel}
                  leftIcon={<FileSpreadsheet className="size-4" aria-hidden="true" />}
                  onClick={handleExportExcel}
                >
                  Exportar Excel
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  loading={exportingWord}
                  leftIcon={<FileText className="size-4" aria-hidden="true" />}
                  onClick={handleExportWord}
                >
                  Informe Word
                </Button>
              </>
            ) : null}
            {canEdit ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                leftIcon={<Plus className="size-4" aria-hidden="true" />}
                onClick={handleOpenCreateSheet}
              >
                Registrar Pago APC
              </Button>
            ) : null}
          </>
        }
      />

      {/* ─── 2. BARRA FIJA (STICKY) MULTI-AÑO DE VIGENCIA + FILTROS ACTIVOS ─── */}
      <MetrikVigenciaBar
        items={yearChipItems}
        selectedYears={selectedYears}
        onToggleYear={(val) =>
          setSelectedYears((prev) => toggleVigenciaYear(prev, val))
        }
        onClear={() => setSelectedYears([])}
      />

      <MetrikActiveFilterBar
        visible={hasAnyActiveFilter}
        summary={activeFilterSummary}
        onReset={resetFilters}
      />

      {/* ─── 3. WIDGET EJECUTIVO DE BOLSA PRESUPUESTAL ANUAL (SOLO CUENTAS FINANCIERAS) ─── */}
      {canSeeMoney ? (
      <MetrikSectionCard
        eyebrow={
          hasSubFilters
            ? 'CONCILIACIÓN FILTRADA EN VIVO'
            : 'EJECUCIÓN PRESUPUESTAL · DEPARTAMENTO DE PUBLICACIONES'
        }
        title={
          <div className="flex flex-wrap items-center gap-2">
            <span>
              {hasSubFilters
                ? `Ejecución APC Filtrada (${formatVigenciaSelectionLabel(selectedYears, '2020–2026')})`
                : selectedYears.length === 0
                  ? 'Bolsa de Presupuesto Anual (Consolidado 2020–2026)'
                  : selectedYears.length === 1
                    ? `Bolsa de Presupuesto Anual — Vigencia ${budgetInfo.periodLabel}`
                    : `Bolsa de Presupuesto Acumulada — Vigencias ${budgetInfo.periodLabel}`}
            </span>
            <Badge tone={budgetBadge.tone} size="sm" dot>
              {budgetBadge.text}
            </Badge>
          </div>
        }
        description={
          hasSubFilters
            ? `Participación del segmento activo frente a la bolsa institucional de $${budgetInfo.allocated_budget.toLocaleString('es-CO')} COP.`
            : 'Asignación presupuestal institucional para el financiamiento de cargos por procesamiento de artículos (APC).'
        }
        actions={
          <>
            <Badge tone="neutral" size="sm" className="font-mono tabular-nums">
              {hasSubFilters
                ? `${budgetInfo.share_of_executed_pct}% del gasto · ${budgetInfo.execution_pct}% bolsa`
                : `Consumo: ${budgetInfo.execution_pct}%`}
            </Badge>
            {canEdit ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                leftIcon={
                  <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                }
                onClick={() => openBudgetEditor()}
              >
                Ajustar Bolsa
              </Button>
            ) : null}
          </>
        }
        contentClassName="space-y-4"
      >
        <Progress
          value={Math.min(
            100,
            Math.max(
              0,
              hasSubFilters
                ? budgetInfo.share_of_executed_pct
                : budgetInfo.execution_pct,
            ),
          )}
          tone={budgetProgressTone}
          aria-label="Porcentaje de ejecución de la bolsa presupuestal APC"
        />

        <MetrikKpiStrip
          columns={4}
          items={[
            {
              id: 'bolsa-asignado',
              label: hasSubFilters
                ? 'Total Adjudicado (Filtro)'
                : 'Presupuesto Asignado',
              value: `$${(hasSubFilters ? budgetInfo.executed_budget : budgetInfo.allocated_budget).toLocaleString('es-CO')}`,
              hint: hasSubFilters
                ? `Bolsa periodo: $${(budgetInfo.allocated_budget / 1000000).toFixed(0)}M COP`
                : 'Fondo anual institucional COP',
              icon: <Wallet aria-hidden="true" />,
            },
            {
              id: 'bolsa-ejecutado',
              label: 'Ejecutado en Firme',
              value: `$${budgetInfo.paid_firm_budget.toLocaleString('es-CO')}`,
              hint: `${budgetInfo.paid_firm_count} giros desembolsados · Ticket medio $${(stats.avgCostCOP / 1000000).toFixed(2)}M`,
              icon: <CheckCircle2 aria-hidden="true" />,
            },
            {
              id: 'bolsa-saldo',
              label:
                budgetInfo.remaining_budget >= 0
                  ? 'Saldo Disponible'
                  : 'Balance vs. Bolsa Inicial',
              value: `$${budgetInfo.remaining_budget.toLocaleString('es-CO')}`,
              hint:
                budgetInfo.remaining_budget >= 0
                  ? `Rango paper: $${stats.minCostCOP > 0 ? `${Math.round(stats.minCostCOP / 1000)}K` : '0'} – $${(stats.maxCostCOP / 1000000).toFixed(1)}M COP`
                  : 'Sobreejecución por alta demanda Q1/Q2',
              badge:
                budgetInfo.remaining_budget < 0
                  ? { text: 'Sobreejecución', tone: 'danger' }
                  : undefined,
            },
            {
              id: 'bolsa-proyeccion',
              label: 'Proyección TRM Pendiente',
              value: `$${budgetInfo.projected_pending_budget.toLocaleString('es-CO')}`,
              hint:
                budgetInfo.projected_pending_count > 0
                  ? `${budgetInfo.projected_pending_count} autorizados por girar · TRM $${projectedTrmInput.toLocaleString('es-CO')}`
                  : 'Sin giros pendientes de liquidación cambiaria',
              icon: <Clock aria-hidden="true" />,
            },
          ]}
        />

        {budgetInfo.projected_pending_count > 0 ? (
          <div className="rounded-xl border border-border bg-surface-muted/50 px-4 py-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 min-w-0">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-fg">
                <Clock
                  className="size-4 text-warning shrink-0"
                  aria-hidden="true"
                />
                <span>
                  Proyección Cambiaria Próxima Semana (
                  <span className="tabular-nums">
                    {budgetInfo.projected_pending_count}
                  </span>{' '}
                  artículos pendientes de giro)
                </span>
              </div>
              <p className="text-xs text-fg-muted leading-relaxed tabular-nums">
                TRM Oficial Superfinanciera ({liveTrmSpot?.vigenciaDesde || 'Hoy'}):{' '}
                <strong className="font-mono text-fg">
                  $
                  {(liveTrmSpot?.usdCop || 3630.89).toLocaleString('es-CO', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}{' '}
                  COP/USD
                </strong>{' '}
                · Tasas cruzadas proyectadas (Holt + BCE):{' '}
                <span className="font-mono text-fg">
                  USD ${projectedTrmInput.toLocaleString('es-CO')} · CHF $
                  {Math.round(projectedTrmInput * FX_CROSS_USD.CHF).toLocaleString(
                    'es-CO',
                  )}{' '}
                  · EUR $
                  {Math.round(projectedTrmInput * FX_CROSS_USD.EUR).toLocaleString(
                    'es-CO',
                  )}{' '}
                  · GBP $
                  {Math.round(projectedTrmInput * FX_CROSS_USD.GBP).toLocaleString(
                    'es-CO',
                  )}
                </span>
              </p>
            </div>

            {canEdit ? (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {[
                  ...(liveTrmSpot?.usdCop
                    ? [
                        {
                          label: `Spot $${Math.round(liveTrmSpot.usdCop).toLocaleString('es-CO')}`,
                          val: Number(liveTrmSpot.usdCop.toFixed(2)),
                        },
                      ]
                    : [{ label: 'Spot $3.631', val: 3630.89 }]),
                  { label: 'Holt $3.708,5', val: 3708.5 },
                  { label: '$3.750', val: 3750 },
                  { label: '$3.800', val: 3800 },
                ].map((preset) => {
                  const active = Math.abs(projectedTrmInput - preset.val) < 0.5;
                  return (
                    <Button
                      key={preset.label}
                      type="button"
                      size="sm"
                      variant={active ? 'secondary' : 'outline'}
                      disabled={savingProjection}
                      onClick={() => handleApplyProjectedTrm(preset.val)}
                      className="tabular-nums"
                    >
                      {preset.label}
                    </Button>
                  );
                })}
                <Input
                  type="number"
                  step="0.01"
                  size="sm"
                  aria-label="TRM USD proyectada personalizada"
                  value={projectedTrmInput}
                  onChange={(e) => setProjectedTrmInput(Number(e.target.value))}
                  className="w-28 font-mono tabular-nums"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  loading={savingProjection}
                  onClick={() => handleApplyProjectedTrm(projectedTrmInput)}
                >
                  Aplicar
                </Button>
              </div>
            ) : null}
          </div>
        ) : null}
      </MetrikSectionCard>
      ) : null}

      {/* ─── 4. NAVEGACIÓN PRINCIPAL ────────────────────────────────────────── */}
      <Tabs
        value={activeTab}
        onValueChange={(val) => setActiveTab(val as ApcTab)}
        className="w-full min-w-0"
      >
        <MetrikScrollableTabsList>
          {!canSeeMoney ? (
            <TabsTrigger value="bandeja" className="gap-1.5">
              <Inbox className="size-4" aria-hidden="true" />
              <span>Bandeja de Solicitudes</span>
            </TabsTrigger>
          ) : null}
          {canSeeMoney ? (
            <>
              <TabsTrigger value="dashboard" className="gap-1.5">
                <TrendingUp className="size-4" aria-hidden="true" />
                <span>Analítica e Impacto</span>
              </TabsTrigger>
              <TabsTrigger value="comparativo" className="gap-1.5">
                <BarChart3 className="size-4" aria-hidden="true" />
                <span>Comparativo por Años</span>
              </TabsTrigger>
              <TabsTrigger value="proyeccion" className="gap-1.5">
                <Target className="size-4" aria-hidden="true" />
                <span>Proyección 2027</span>
                <Badge tone="primary" size="sm" className="ml-0.5 font-mono tabular-nums">
                  {projection2027Evaluation.totalProjected}
                </Badge>
              </TabsTrigger>
              <TabsTrigger value="top10" className="gap-1.5">
                <Trophy className="size-4" aria-hidden="true" />
                <span>Top Investigadores y Grupos</span>
              </TabsTrigger>
            </>
          ) : null}
          <TabsTrigger value="tabla" className="gap-1.5">
            <BookOpen className="size-4" aria-hidden="true" />
            <span>
              {canSeeMoney ? 'Registro Nominal APC' : 'Seguimiento de Artículos APC'}
            </span>
            <Badge tone="neutral" size="sm" className="ml-1 font-mono tabular-nums">
              {fullyFilteredPayments.length}
            </Badge>
          </TabsTrigger>
          {canSeeMoney ? (
            <TabsTrigger value="bolsa" className="gap-1.5">
              <Wallet className="size-4" aria-hidden="true" />
              <span>Bolsas Anuales</span>
            </TabsTrigger>
          ) : null}
          <TabsTrigger value="rnp" className="gap-1.5">
            <ShieldCheck className="size-4" aria-hidden="true" />
            <span>Convenios Read &amp; Publish</span>
          </TabsTrigger>
          {canSeeMoney ? (
            <TabsTrigger value="bandeja" className="gap-1.5">
              <Inbox className="size-4" aria-hidden="true" />
              <span>Bandeja de Solicitudes</span>
            </TabsTrigger>
          ) : null}
        </MetrikScrollableTabsList>

        {/* ─── PESTAÑA 0: BANDEJA OPERATIVA DE SOLICITUDES APC Y RESPUESTA DEL MENTOR ─── */}
        <TabsContent value="bandeja" className="mt-4 space-y-4 sm:space-y-6 min-w-0">
          <OperationalServiceInboxPanel
            service="APC"
            selectedYears={selectedYears}
            externalFacultyFilter={effectiveFaculty}
          />
        </TabsContent>

        {/* ─── PESTAÑA 1: ANALÍTICA E IMPACTO (DASHBOARD) ──────────────────── */}
        <TabsContent value="dashboard" className="mt-4 space-y-4 sm:space-y-6 min-w-0">
          {/* Fila 1: 6 KPIs principales */}
          <MetrikKpiStrip
            columns={6}
            items={[
              {
                id: 'kpi-articulos',
                label: 'Artículos Financiados',
                value: stats.totalArticles,
                hint:
                  selectedYears.length === 0
                    ? 'Consolidado 7 vigencias'
                    : `Vigencia: ${formatVigenciaSelectionLabel(selectedYears)}`,
                icon: <BookOpen aria-hidden="true" />,
              },
              {
                id: 'kpi-q1q2',
                label: 'Alto Impacto (Q1 + Q2)',
                value: `${stats.highImpactPct}%`,
                hint: `${stats.highImpactCount} artículos Q1/Q2`,
                icon: <Award aria-hidden="true" />,
                active: selectedQuartile === 'Q1',
                onClick: () =>
                  setSelectedQuartile((prev) => (prev === 'Q1' ? 'all' : 'Q1')),
              },
              {
                id: 'kpi-correspondencia',
                label: 'Liderazgo Unisimón',
                value: `${stats.correspondenciaPct}%`,
                hint: `${stats.correspondenciaUnisimon} autor correspondencia`,
                icon: <ShieldCheck aria-hidden="true" />,
              },
              {
                id: 'kpi-investigadores',
                label: 'Investigadores',
                value: stats.uniqueResearchers,
                hint: 'Autores principales apoyados',
                icon: <Users aria-hidden="true" />,
                onClick: () => setActiveTab('top10'),
              },
              {
                id: 'kpi-facultades',
                label: 'Facultades Activas',
                value: stats.benefitedFaculties,
                hint: 'Unidades académicas apoyadas',
                icon: <Building2 aria-hidden="true" />,
              },
              {
                id: 'kpi-subsidio-scopus',
                label: 'Subsidio en Scopus',
                value: `${scopusCoverage.pct}%`,
                hint: `${scopusCoverage.apcCount} de ${scopusCoverage.totalScopus} en Scopus`,
                icon: <TrendingUp aria-hidden="true" />,
                onClick: () => setShowLiveScopusModal(true),
              },
            ]}
          />

          {/* Fila 2: Eficiencia operativa */}
          <MetrikKpiStrip
            columns={4}
            items={[
              {
                id: 'eff-q1-cost',
                label: 'Costo Medio Q1 (Top)',
                value: `$${(stats.q1AvgCost / 1000000).toFixed(2)}M`,
                hint: 'COP · Revistas primer cuartil SCImago',
                icon: <Sparkles aria-hidden="true" />,
              },
              {
                id: 'eff-lead-time',
                label: 'Ciclo Medio de Pago',
                value: `${stats.avgLeadTimeDays} días`,
                hint: 'Autorización a giro Tesorería',
                icon: <Clock aria-hidden="true" />,
              },
              {
                id: 'eff-retenciones',
                label: 'Retenciones Fiscales',
                value: `$${(stats.totalRetencionCOP / 1000000).toFixed(2)}M`,
                hint: 'COP · Retención en origen editoriales',
                icon: <Wallet aria-hidden="true" />,
              },
              {
                id: 'eff-scopus-verified',
                label: 'Verificados en Scopus',
                value: `${stats.inScopusCount} / ${stats.totalArticles}`,
                badge: { text: `${stats.inScopusPct}%`, tone: 'success' },
                hint: `${stats.totalScopusCitations.toLocaleString('es-CO')} citas · ${stats.inPressCount} en prensa`,
              },
            ]}
          />

          {/* Conciliación bibliométrica Scopus interactiva + barras segmentadas */}
          <MetrikSectionCard
            eyebrow="AUDITORÍA BIBLIOMÉTRICA · AF-ID 60106970 / 60112687"
            title="Trazabilidad de Indexación Efectiva en Elsevier Scopus"
            description="Haz clic en cualquier estado para filtrar los artículos correspondientes; conciliación de producción subsidiada y calidad SCImago."
            actions={
              <Button
                type="button"
                variant="outline"
                size="sm"
                leftIcon={<RefreshCw className="size-3.5" aria-hidden="true" />}
                onClick={() => setShowLiveScopusModal(true)}
              >
                Producción Scopus en Vivo
              </Button>
            }
            contentClassName="space-y-4"
          >
            <MetrikKpiStrip
              columns={4}
              items={[
                {
                  id: 'scopus-usb',
                  label: 'En Scopus Unisimón',
                  value: stats.inScopusUsbAfidCount,
                  hint: 'Indexados con AF-ID institucional',
                  badge: { text: 'AF-ID OK', tone: 'success' },
                  active: selectedScopusState === 'en_scopus',
                  onClick: () =>
                    setSelectedScopusState((prev) =>
                      prev === 'en_scopus' ? 'all' : 'en_scopus',
                    ),
                },
                {
                  id: 'scopus-sin-afid',
                  label: 'Scopus sin AF-ID USB',
                  value: stats.inScopusMissingAfidCount,
                  hint: 'Vincular en Scopus Affiliation Wizard',
                  badge:
                    stats.inScopusMissingAfidCount > 0
                      ? { text: 'Revisar', tone: 'warning' }
                      : { text: 'Al día', tone: 'neutral' },
                  active: selectedScopusState === 'sin_afid',
                  onClick: () =>
                    setSelectedScopusState((prev) =>
                      prev === 'sin_afid' ? 'all' : 'sin_afid',
                    ),
                },
                {
                  id: 'scopus-transito',
                  label: 'Publicados en Tránsito',
                  value: stats.publishedTransitCount,
                  hint: 'Con DOI activo en proceso de ingesta',
                  badge: { text: 'Tránsito', tone: 'info' },
                  active: selectedScopusState === 'en_transito',
                  onClick: () =>
                    setSelectedScopusState((prev) =>
                      prev === 'en_transito' ? 'all' : 'en_transito',
                    ),
                },
                {
                  id: 'scopus-prensa',
                  label: 'En Prensa / Proceso',
                  value: stats.inPressCount,
                  hint: 'Edición o pruebas de galera',
                  badge: { text: 'Editorial', tone: 'neutral' },
                  active: selectedScopusState === 'en_prensa',
                  onClick: () =>
                    setSelectedScopusState((prev) =>
                      prev === 'en_prensa' ? 'all' : 'en_prensa',
                    ),
                },
              ]}
            />

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1 min-w-0">
              <div className="rounded-xl border border-border bg-bg/60 p-3.5 space-y-2 min-w-0">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono uppercase tracking-wider text-fg-subtle">
                    Portafolio Scopus: Subsidiado APC vs. Orgánico
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-fg">
                    {scopusCoverage.totalScopus.toLocaleString('es-CO')} docs
                  </span>
                </div>
                <MetrikSegmentedBar
                  ariaLabel="Proporción de producción Scopus subsidiada con APC frente a producción orgánica"
                  segments={[
                    {
                      id: 'seg-apc',
                      label: 'Subsidiado APC',
                      value: scopusCoverage.apcCount,
                      tone: 'primary',
                      detail: `${scopusCoverage.apcCount} (${scopusCoverage.pct}%)`,
                    },
                    {
                      id: 'seg-organico',
                      label: 'Orgánico / R&P',
                      value: Math.max(
                        0,
                        scopusCoverage.totalScopus - scopusCoverage.apcCount,
                      ),
                      tone: 'info',
                      detail: `${Math.max(0, scopusCoverage.totalScopus - scopusCoverage.apcCount)} (${Math.max(0, 100 - scopusCoverage.pct).toFixed(1)}%)`,
                    },
                  ]}
                />
              </div>

              <div className="rounded-xl border border-border bg-bg/60 p-3.5 space-y-2 min-w-0">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono uppercase tracking-wider text-fg-subtle">
                    Calidad SCImago: Q1+Q2 vs. Q3+Q4
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-fg">
                    {stats.highImpactPct}% Alto Impacto
                  </span>
                </div>
                <MetrikSegmentedBar
                  ariaLabel="Distribución de calidad Q1 y Q2 frente a Q3, Q4 y sin cuartil"
                  segments={[
                    {
                      id: 'seg-q1q2',
                      label: 'Q1 + Q2',
                      value: stats.highImpactCount,
                      tone: 'success',
                      detail: `${stats.highImpactCount} (${stats.highImpactPct}%)`,
                    },
                    {
                      id: 'seg-q3q4',
                      label: 'Q3 + Q4',
                      value: stats.q3Count + stats.q4Count,
                      tone: 'warning',
                      detail: `${stats.q3Count + stats.q4Count}`,
                    },
                    ...(stats.scCount > 0
                      ? [
                          {
                            id: 'seg-sc',
                            label: 'S/C',
                            value: stats.scCount,
                            tone: 'neutral' as const,
                            detail: `${stats.scCount}`,
                          },
                        ]
                      : []),
                  ]}
                />
              </div>
            </div>
          </MetrikSectionCard>

          {/* Gráficos Analíticos 1 y 2 */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
            <MetrikSectionCard
              eyebrow="TICKET UNITARIO POR IMPACTO"
              title="Costo Promedio de APC por Cuartil ($M COP)"
              description="Relación entre cuartil de impacto SCImago y valor medio liquidado"
              contentClassName="space-y-4"
            >
              <div className="h-60 sm:h-72 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={quartileCostChartData}
                    margin={{ top: 8, right: 12, left: -12, bottom: 4 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke={METRIK_CHART_COLORS.border}
                    />
                    <XAxis
                      dataKey="cuartil"
                      tickLine={false}
                      axisLine={false}
                      tick={METRIK_CHART_AXIS_TICK}
                    />
                    <YAxis
                      tickLine={false}
                      axisLine={false}
                      tick={METRIK_CHART_AXIS_TICK}
                      unit="M"
                    />
                    <RechartsTooltip
                      contentStyle={METRIK_CHART_TOOLTIP_STYLE}
                      formatter={(_val, _name, item) => {
                        const row = item?.payload as
                          | { avgCostCOP?: number; paidCount?: number }
                          | undefined;
                        return [
                          `$${(row?.avgCostCOP ?? 0).toLocaleString('es-CO')} COP (${row?.paidCount ?? 0} artículos)`,
                          'Costo Promedio',
                        ];
                      }}
                    />
                    <Bar
                      dataKey="avgCostM"
                      name="Costo Promedio ($M COP)"
                      radius={[6, 6, 0, 0]}
                      barSize={40}
                    >
                      {quartileCostChartData.map((entry) => (
                        <Cell key={entry.cuartil} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-border">
                {quartileCostChartData.map((c) => {
                  const isActive = selectedQuartile === c.cuartil;
                  return (
                    <button
                      key={c.cuartil}
                      type="button"
                      onClick={() =>
                        setSelectedQuartile((prev) =>
                          prev === c.cuartil ? 'all' : c.cuartil,
                        )
                      }
                      className={cn(
                        'rounded-lg border px-2.5 py-2 text-center transition-colors duration-fast tabular-nums',
                        isActive
                          ? 'border-primary bg-primary-soft/35'
                          : 'border-border bg-bg/60 hover:bg-surface-muted/60',
                      )}
                    >
                      <Badge tone={getQuartileBadgeTone(c.cuartil)} size="sm">
                        {c.cuartil}
                      </Badge>
                      <div className="font-display text-sm font-bold text-fg mt-1">
                        ${(c.avgCostCOP / 1000000).toFixed(1)}M
                      </div>
                      <div className="font-mono text-[10.5px] text-fg-muted">
                        {c.paidCount} art.
                      </div>
                    </button>
                  );
                })}
              </div>
            </MetrikSectionCard>

            <MetrikSectionCard
              eyebrow="CLASIFICACIÓN INDEXADA"
              title="Distribución por Cuartil de Impacto"
              description="Participación de artículos financiados en Q1, Q2, Q3 y Q4"
              actions={
                <Badge tone="success" size="sm" className="tabular-nums">
                  {stats.highImpactPct}% Q1/Q2
                </Badge>
              }
            >
              <div className="h-60 sm:h-72 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={quartileChartData}
                      cx="50%"
                      cy="50%"
                      innerRadius={56}
                      outerRadius={92}
                      paddingAngle={3}
                      dataKey="value"
                    >
                      {quartileChartData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <RechartsTooltip
                      contentStyle={METRIK_CHART_TOOLTIP_STYLE}
                      formatter={(val) => {
                        const n = Number(val) || 0;
                        const pct = Math.round(
                          (n / (stats.totalArticles || 1)) * 100,
                        );
                        return [`${n} artículos (${pct}%)`, 'Cantidad'];
                      }}
                    />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </MetrikSectionCard>
          </div>

          {/* Gráfico 3: Benchmark Scopus vs APC + Gráfico 4: Evolución Interanual */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
            <MetrikSectionCard
              eyebrow="BENCHMARK OFICIAL SCOPUS"
              title="Apalancamiento APC sobre Producción Scopus"
              description="Total documentos Scopus Unisimón frente a artículos financiados APC"
              actions={
                <Badge tone="primary" size="sm" className="tabular-nums">
                  {scopusCoverage.pct}% subsidiado
                </Badge>
              }
              contentClassName="space-y-4"
            >
              <div className="h-60 sm:h-72 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={scopusCoverage.yearlyScopusComparison}
                    margin={{ top: 8, right: 8, left: -14, bottom: 4 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke={METRIK_CHART_COLORS.border}
                    />
                    <XAxis
                      dataKey="year"
                      tickLine={false}
                      axisLine={false}
                      tick={METRIK_CHART_AXIS_TICK}
                    />
                    <YAxis
                      yAxisId="left"
                      tickLine={false}
                      axisLine={false}
                      tick={METRIK_CHART_AXIS_TICK}
                    />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      tickLine={false}
                      axisLine={false}
                      tick={METRIK_CHART_AXIS_TICK}
                      unit="%"
                    />
                    <RechartsTooltip
                      contentStyle={METRIK_CHART_TOOLTIP_STYLE}
                      formatter={(val, name) => [
                        name === '% Subsidiado con APC' || name === 'coveragePct'
                          ? `${val}%`
                          : `${val} artículos`,
                        String(name ?? ''),
                      ]}
                    />
                    <Legend />
                    <Bar
                      yAxisId="left"
                      dataKey="scopusTotal"
                      name="Total Scopus Unisimón"
                      fill={METRIK_CHART_COLORS.slate}
                      radius={[4, 4, 0, 0]}
                      barSize={20}
                      className="cursor-pointer"
                      onClick={handleAnnualBarClick}
                    />
                    <Bar
                      yAxisId="left"
                      dataKey="apcTotal"
                      name="Financiados APC"
                      fill={METRIK_CHART_COLORS.teal}
                      radius={[4, 4, 0, 0]}
                      barSize={20}
                      className="cursor-pointer"
                      onClick={handleAnnualBarClick}
                    />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="coveragePct"
                      name="% Subsidiado con APC"
                      stroke={METRIK_CHART_COLORS.blue}
                      strokeWidth={2.5}
                      dot={{ r: 4, fill: METRIK_CHART_COLORS.blue }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </MetrikSectionCard>

            <MetrikSectionCard
              eyebrow="SERIE HISTÓRICA 2020–2026"
              title="Evolución Interanual de Apoyos APC"
              description="Volumen de artículos financiados frente a inversión anual ($M COP)"
            >
              <div className="h-60 sm:h-72 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={yearlyTrendData}
                    margin={{ top: 8, right: 8, left: -14, bottom: 4 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke={METRIK_CHART_COLORS.border}
                    />
                    <XAxis
                      dataKey="year"
                      tickLine={false}
                      axisLine={false}
                      tick={METRIK_CHART_AXIS_TICK}
                    />
                    <YAxis
                      yAxisId="left"
                      tickLine={false}
                      axisLine={false}
                      tick={METRIK_CHART_AXIS_TICK}
                    />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      tickLine={false}
                      axisLine={false}
                      tick={METRIK_CHART_AXIS_TICK}
                      unit="M"
                    />
                    <RechartsTooltip
                      contentStyle={METRIK_CHART_TOOLTIP_STYLE}
                      formatter={(val, name) => [
                        String(name).includes('Inversión') || name === 'inversionM'
                          ? `$${val}M COP`
                          : `${val} artículos`,
                        String(name ?? ''),
                      ]}
                    />
                    <Legend />
                    <Bar
                      yAxisId="left"
                      dataKey="articulos"
                      name="Artículos"
                      fill={METRIK_CHART_COLORS.blue}
                      radius={[5, 5, 0, 0]}
                      barSize={26}
                      className="cursor-pointer"
                      onClick={handleAnnualBarClick}
                    />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="inversionM"
                      name="Inversión ($M COP)"
                      stroke={METRIK_CHART_COLORS.teal}
                      strokeWidth={2.5}
                      dot={{ r: 4, fill: METRIK_CHART_COLORS.teal }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </MetrikSectionCard>
          </div>

          {/* Gráfico 5 (Facultades Horizontal con YAxis width=112) + CrossFilter Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
            <MetrikSectionCard
              eyebrow="UNIDADES ACADÉMICAS"
              title="Publicaciones por Facultad Beneficiada"
              description="Adjudicación de artículos financiados por facultad"
            >
              <div className="h-60 sm:h-72 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={facultyChartData}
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
                      tickLine={false}
                      axisLine={false}
                      tick={METRIK_CHART_AXIS_TICK}
                    />
                    <YAxis
                      dataKey="facultadShort"
                      type="category"
                      tickLine={false}
                      axisLine={false}
                      tick={METRIK_CHART_AXIS_TICK}
                      width={112}
                    />
                    <RechartsTooltip
                      contentStyle={METRIK_CHART_TOOLTIP_STYLE}
                      labelFormatter={(_label, payload) => {
                        const row = payload?.[0]?.payload as
                          | { facultad?: string }
                          | undefined;
                        return row?.facultad ?? String(_label ?? '');
                      }}
                      formatter={(val, _name, item) => {
                        const row = item?.payload as
                          | { inversionM?: number }
                          | undefined;
                        return [
                          `${val} artículos ($${row?.inversionM ?? 0}M COP)`,
                          'Ejecución',
                        ];
                      }}
                    />
                    <Bar
                      dataKey="count"
                      name="Artículos"
                      fill={METRIK_CHART_COLORS.teal}
                      radius={[0, 6, 6, 0]}
                      barSize={20}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </MetrikSectionCard>

            <MetrikCrossFilterCard
              eyebrow="FILTRO CRUZADO · CASAS EDITORIALES"
              title="Principales Editoriales y Liquidación Multi-Divisa"
              icon={<Globe aria-hidden="true" />}
              selectedId={selectedPublisher === 'all' ? null : selectedPublisher}
              onSelect={(pub) =>
                setSelectedPublisher((prev) => (prev === pub ? 'all' : pub))
              }
              rows={topPublishersData.map((item) => ({
                id: item.name,
                label: item.name,
                primaryMetric: `${item.count} art.`,
                secondaryLeft: `$${(item.totalCOP / 1000000).toFixed(1)}M COP`,
                secondaryRight: `${item.q1q2Pct}% Q1/Q2`,
                sharePct: item.sharePct,
                tone: 'primary',
              }))}
              footer={
                <div className="pt-2 border-t border-border space-y-2">
                  <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                    Liquidación Multi-Divisa a Pesos (TRM Pago + BCE)
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {currencyBreakdown.map(([curr, info]) => (
                      <div
                        key={curr}
                        className="rounded-lg border border-border bg-bg/70 px-2.5 py-2 text-xs tabular-nums"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono font-bold text-primary">
                            {curr}
                          </span>
                          <span className="text-fg-muted">
                            {info.count} fact.
                          </span>
                        </div>
                        <div className="font-mono text-[11px] font-semibold text-fg mt-0.5">
                          ${(info.copTotal / 1000000).toFixed(2)}M COP
                        </div>
                        {info.pendingCount > 0 ? (
                          <div className="text-[10.5px] text-warning font-medium">
                            {info.pendingCount} por girar
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>
              }
            />
          </div>

          {/* Tarjetas Cross-Filter adicionales: Facultades y Top Investigadores rápidos */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
            <MetrikCrossFilterCard
              eyebrow="FILTRO CRUZADO · FACULTADES UNISIMÓN"
              title="Participación Presupuestal por Facultad"
              icon={<Building2 aria-hidden="true" />}
              selectedId={effectiveFaculty === 'all' ? null : effectiveFaculty}
              onSelect={(fac) =>
                handleFacultyChange(effectiveFaculty === fac ? 'all' : fac)
              }
              rows={facultyChartData.map((f) => ({
                id: f.facultad,
                label: f.facultad,
                primaryMetric: `$${f.inversionM}M COP`,
                secondaryLeft: `${f.count} artículos financiados`,
                secondaryRight: `${f.sharePct.toFixed(1)}% del total`,
                sharePct: f.sharePct,
                tone: 'info',
              }))}
            />

            <MetrikCrossFilterCard
              eyebrow="LIDERAZGO INVESTIGATIVO"
              title="Top Investigadores con Mayor Demanda APC"
              icon={<Trophy aria-hidden="true" />}
              selectedId={selectedResearcher || null}
              onSelect={(inv) => handleFilterByResearcher(inv)}
              rows={top10Researchers.slice(0, 6).map((prof) => ({
                id: prof.name,
                label: `#${prof.rank} ${prof.name}`,
                primaryMetric: `${prof.articlesCount} art.`,
                secondaryLeft: prof.faculty,
                secondaryRight: `$${(prof.totalCOP / 1000000).toFixed(1)}M COP`,
                sharePct: Math.round(
                  (prof.articlesCount /
                    (top10Researchers[0]?.articlesCount || 1)) *
                    100,
                ),
                tone: 'success',
              }))}
              footer={
                <div className="flex justify-end">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    rightIcon={<ArrowRight className="size-3.5" aria-hidden="true" />}
                    onClick={() => setActiveTab('top10')}
                  >
                    Ver ranking completo y grupos
                  </Button>
                </div>
              }
            />
          </div>
        </TabsContent>

        {/* ─── PESTAÑA 1B: COMPARATIVO INTERANUAL Y CUARTILES POR AÑO ──────── */}
        {canSeeMoney ? (
          <TabsContent value="comparativo" className="mt-4 min-w-0">
            <ApcYearComparisonTab
              historicalPeriods={historicalComparisonSeries}
              projected2027Period={comparisonProjected2027Period}
              selectedComparisonYears={comparisonYears}
              onChangeComparisonYears={setComparisonYears}
              comparisonFaculty={comparisonFaculty}
              onChangeComparisonFaculty={setComparisonFaculty}
              availableFaculties={availableFaculties}
              onDrillDownQuartileYear={handleDrillDownComparisonQuartile}
              onJumpToProjectionTab={() => setActiveTab('proyeccion')}
            />
          </TabsContent>
        ) : null}

        {/* ─── PESTAÑA 1C: PROYECCIÓN ESTRATÉGICA 2027 ──────────────────────── */}
        {canSeeMoney ? (
          <TabsContent value="proyeccion" className="mt-4 min-w-0">
            <ApcProjection2027Tab
              historicalPeriods={historicalAllFacultiesSeries}
              presets={projection2027Presets}
              activeScenarioKey={effectiveProjectionParams.scenarioKey}
              evaluation={projection2027Evaluation}
              savedOfficialConfig={savedOfficial2027}
              isDirtyFromOfficial={isDirtyFromOfficial2027}
              canEdit={canEdit}
              savingOfficial={savingOfficial2027}
              liveTrmSpot={liveTrmSpot?.usdCop ?? null}
              onSelectPreset={handleSelect2027Preset}
              onChangeQuartileTarget={handleChange2027QuartileTarget}
              onChangeProjectedTrm={handleChange2027Trm}
              onChangeEditorialInflationPct={handleChange2027Inflation}
              onChangeTargetBudget2027COP={handleChange2027TargetBudget}
              onRestoreOfficialOrBase={() => setUserProjectionDraft(null)}
              onSaveOfficial2027Scenario={handleSaveOfficial2027Scenario}
              onOpenInComparison={handleOpen2027InComparison}
            />
          </TabsContent>
        ) : null}

        {/* ─── PESTAÑA 2: TOP INVESTIGADORES Y GRUPOS ──────────────────────── */}
        <TabsContent value="top10" className="mt-4 space-y-4 sm:space-y-6 min-w-0">
          <MetrikKpiStrip
            columns={3}
            items={[
              {
                id: 'top-total-inv',
                label: 'Investigadores Apoyados',
                value: rankedResearchers.length,
                hint:
                  selectedYears.length === 0
                    ? 'Histórico consolidado 2020–2026'
                    : `Vigencia: ${formatVigenciaSelectionLabel(selectedYears)}`,
                icon: <Users aria-hidden="true" />,
              },
              {
                id: 'top-concentracion',
                label: 'Concentración Top 10',
                value: `${Math.round((top10Researchers.reduce((acc, r) => acc + r.articlesCount, 0) / (activeFilteredPayments.length || 1)) * 100)}%`,
                hint: `${top10Researchers.reduce((acc, r) => acc + r.articlesCount, 0)} de ${activeFilteredPayments.length} artículos`,
                icon: <Trophy aria-hidden="true" />,
              },
              {
                id: 'top-grupos-count',
                label: 'Grupos Destacados',
                value: topGroups.length,
                hint: 'Colectivos de investigación líderes',
                icon: <Award aria-hidden="true" />,
              },
            ]}
          />

          {/* Podio Superior Responsive (grid-cols-1 md:grid-cols-3 gap-4) */}
          {top10Researchers.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 min-w-0">
              {top10Researchers.slice(0, 3).map((prof, idx) => {
                const placeBadges: Array<{
                  label: string;
                  tone: MetrikBadgeTone;
                }> = [
                  { label: '1° Lugar Institucional', tone: 'warning' },
                  { label: '2° Lugar Institucional', tone: 'info' },
                  { label: '3° Lugar Institucional', tone: 'primary' },
                ];
                const badgeInfo = placeBadges[idx] ?? placeBadges[2];

                return (
                  <Card
                    key={prof.name}
                    onClick={() => handleFilterByResearcher(prof.name)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleFilterByResearcher(prof.name);
                      }
                    }}
                    className="rounded-xl border border-border bg-surface hover:bg-surface-muted/50 transition-colors duration-fast cursor-pointer min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <CardContent className="p-5 flex flex-col justify-between gap-4 h-full min-w-0">
                      <div className="space-y-3 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex size-8 items-center justify-center rounded-lg bg-primary-soft text-primary shrink-0">
                            <Trophy className="size-4" aria-hidden="true" />
                          </span>
                          <Badge tone={badgeInfo.tone} size="sm">
                            {badgeInfo.label}
                          </Badge>
                        </div>

                        <div className="min-w-0">
                          <h3 className="font-display text-base font-bold text-fg break-words">
                            {prof.name}
                          </h3>
                          <p className="text-xs text-fg-muted mt-0.5">
                            {prof.faculty}
                          </p>
                        </div>

                        {prof.scopusAuthorId || prof.orcid ? (
                          <div
                            className="flex flex-wrap gap-2"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {prof.scopusAuthorId ? (
                              <a
                                href={`https://www.scopus.com/authid/detail.uri?authorId=${prof.scopusAuthorId}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-mono text-[11px] text-info hover:underline"
                              >
                                <span>AU-ID: {prof.scopusAuthorId}</span>
                                <ExternalLink
                                  className="size-3"
                                  aria-hidden="true"
                                />
                              </a>
                            ) : null}
                            {prof.orcid ? (
                              <a
                                href={prof.orcid}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-mono text-[11px] text-primary hover:underline"
                              >
                                <span>ORCID</span>
                                <ExternalLink
                                  className="size-3"
                                  aria-hidden="true"
                                />
                              </a>
                            ) : null}
                          </div>
                        ) : null}

                        <div className="grid grid-cols-2 gap-2.5 tabular-nums">
                          <div className="rounded-lg border border-border bg-bg/70 p-2.5">
                            <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                              Artículos
                            </div>
                            <div className="font-display text-lg font-bold text-fg mt-0.5">
                              {prof.articlesCount}
                            </div>
                            <div className="text-[11px] text-fg-muted">
                              {prof.q1Count} Q1 · {prof.q2Count} Q2
                            </div>
                          </div>
                          <div className="rounded-lg border border-border bg-bg/70 p-2.5">
                            <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                              Inversión
                            </div>
                            <div className="font-display text-lg font-bold text-primary mt-0.5">
                              ${(prof.totalCOP / 1000000).toFixed(1)}M
                            </div>
                            <div className="text-[11px] text-fg-muted">
                              Prom. ${(prof.avgCOP / 1000000).toFixed(1)}M
                            </div>
                          </div>
                        </div>
                      </div>

                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        fullWidth
                        rightIcon={
                          <ArrowRight className="size-3.5" aria-hidden="true" />
                        }
                        onClick={(e) => {
                          e.stopPropagation();
                          handleFilterByResearcher(prof.name);
                        }}
                      >
                        Ver sus {prof.articlesCount} artículos
                      </Button>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          ) : null}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 min-w-0 items-start">
            <div className="lg:col-span-2 min-w-0">
              <MetrikSectionCard
                eyebrow="RANKING DE INVESTIGADORES"
                title="Tabla Detallada de Investigadores Beneficiados"
                description="Búsqueda por autor, facultad o identificador; ordenamiento matemático por artículos e inversión."
              >
                <MetrikDataTable
                  stackOnMobile
                  pageSize={15}
                  resetKey={tableResetKey}
                  columns={researcherColumns}
                  data={rankedResearchers}
                  searchFn={(row, q) => {
                    const norm = normalizeSearchText(q);
                    return normalizeSearchText(
                      `${row.name} ${row.faculty} ${row.cedula || ''} ${row.scopusAuthorId || ''}`,
                    ).includes(norm);
                  }}
                  searchPlaceholder="Buscar investigador, facultad, cédula o AU-ID..."
                  searchAriaLabel="Buscar investigadores en el ranking APC"
                  onClearFilters={hasAnyActiveFilter ? resetFilters : undefined}
                />
              </MetrikSectionCard>
            </div>

            <div className="space-y-4 min-w-0">
              <MetrikCrossFilterCard
                eyebrow="COLECTIVOS DE INVESTIGACIÓN"
                title="Top Grupos de Investigación Financiados"
                icon={<Users aria-hidden="true" />}
                selectedId={selectedGroup || null}
                onSelect={(grp) => handleFilterByGroup(grp)}
                rows={topGroups.map((g, idx) => ({
                  id: g.name,
                  label: `${idx + 1}. ${g.name}`,
                  primaryMetric: `${g.count} art.`,
                  secondaryLeft: `$${(g.totalCOP / 1000000).toFixed(1)}M COP`,
                  secondaryRight: `${g.q1q2Pct}% Q1/Q2`,
                  sharePct: g.sharePct,
                  tone: 'primary',
                }))}
              />

              <Alert
                tone="info"
                icon={<Sparkles className="size-4" aria-hidden="true" />}
              >
                <AlertTitle className="font-display text-sm font-semibold">
                  Síntesis de Demanda e Impacto
                </AlertTitle>
                <AlertDescription className="text-xs space-y-1.5 leading-relaxed tabular-nums">
                  {top10Researchers[0] ? (
                    <p>
                      <strong className="text-fg">Liderazgo productivo:</strong>{' '}
                      {top10Researchers[0].name} lidera con{' '}
                      {top10Researchers[0].articlesCount} artículos apoyados (
                      {top10Researchers[0].q1Count} en Q1) y $
                      {(top10Researchers[0].totalCOP / 1000000).toFixed(1)}M COP.
                    </p>
                  ) : null}
                  <p>
                    <strong className="text-fg">Calidad SCImago:</strong> El{' '}
                    {stats.highImpactPct}% ({stats.highImpactCount} de{' '}
                    {stats.totalArticles}) corresponde a revistas Q1 y Q2.
                  </p>
                  <p>
                    <strong className="text-fg">Ticket medio:</strong> $
                    {(stats.avgCostCOP / 1000000).toFixed(2)}M COP por artículo
                    ($
                    {(stats.q1AvgCost / 1000000).toFixed(2)}M COP en Q1).
                  </p>
                </AlertDescription>
              </Alert>
            </div>
          </div>
        </TabsContent>

        {/* ─── PESTAÑA 3: REGISTRO NOMINAL APC (TABLA) ─────────────────────── */}
        <TabsContent value="tabla" className="mt-4 space-y-4 min-w-0">
          <MetrikSectionCard
            eyebrow="EXPLORACIÓN Y AUDITORÍA OPERATIVA"
            title="Registro Nominal de Pagos y Solicitudes APC"
            description="Filtra por facultad, cuartil, casa editorial o estado en Scopus; toca cualquier fila para abrir su soporte completo."
            contentClassName="space-y-4"
          >
            {/* Controles de filtrado estructurados */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 min-w-0">
              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="apc-select-facultad">Facultad</Label>
                <Select
                  value={effectiveFaculty}
                  onValueChange={handleFacultyChange}
                >
                  <SelectTrigger id="apc-select-facultad">
                    <SelectValue placeholder="Todas las facultades" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todas las Facultades</SelectItem>
                    {availableFaculties.map((f) => (
                      <SelectItem key={f} value={f}>
                        {f}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="apc-select-cuartil">Cuartil SCImago</Label>
                <Select
                  value={selectedQuartile}
                  onValueChange={setSelectedQuartile}
                >
                  <SelectTrigger id="apc-select-cuartil">
                    <SelectValue placeholder="Todos los cuartiles" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos los Cuartiles</SelectItem>
                    <SelectItem value="Q1">Q1 (Primer Cuartil)</SelectItem>
                    <SelectItem value="Q2">Q2 (Segundo Cuartil)</SelectItem>
                    <SelectItem value="Q3">Q3 (Tercer Cuartil)</SelectItem>
                    <SelectItem value="Q4">Q4 (Cuarto Cuartil)</SelectItem>
                    <SelectItem value="S/C">Sin Clasificar (S/C)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="apc-select-editorial">
                  Editorial / Beneficiario
                </Label>
                <Select
                  value={selectedPublisher}
                  onValueChange={setSelectedPublisher}
                >
                  <SelectTrigger id="apc-select-editorial">
                    <SelectValue placeholder="Todas las editoriales" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todas las Editoriales</SelectItem>
                    {availablePublishers.map((pub) => (
                      <SelectItem key={pub} value={pub}>
                        {pub}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="apc-select-scopus">Estado Scopus</Label>
                <Select
                  value={selectedScopusState}
                  onValueChange={setSelectedScopusState}
                >
                  <SelectTrigger id="apc-select-scopus">
                    <SelectValue placeholder="Scopus: Todos" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Scopus: Todos</SelectItem>
                    <SelectItem value="en_scopus">
                      Publicados en Scopus
                    </SelectItem>
                    <SelectItem value="sin_afid">
                      En Scopus (Sin AF-ID USB)
                    </SelectItem>
                    <SelectItem value="en_transito">
                      Publicados (Tránsito Scopus)
                    </SelectItem>
                    <SelectItem value="en_prensa">
                      En prensa / Proceso editorial
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="apc-select-estado">Estado Financiero</Label>
                <Select
                  value={selectedStatus}
                  onValueChange={setSelectedStatus}
                >
                  <SelectTrigger id="apc-select-estado">
                    <SelectValue placeholder="Todos los estados" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos los Estados</SelectItem>
                    <SelectItem value="APROBADOS">
                      Aprobados (Pagados + Por girar)
                    </SelectItem>
                    <SelectItem value="PAGADA">PAGADA (Liquidada)</SelectItem>
                    <SelectItem value="PENDIENTE">
                      PENDIENTE (Proyectada)
                    </SelectItem>
                    <SelectItem value="EN PROCESO">EN PROCESO</SelectItem>
                    <SelectItem value="ATENDIDA">ATENDIDA</SelectItem>
                    <SelectItem value="REEMBOLSO">REEMBOLSO</SelectItem>
                    <SelectItem value="NO AVALADA">NO AVALADA</SelectItem>
                    <SelectItem value="NO APROBADO">NO APROBADO</SelectItem>
                    <SelectItem value="ANULADA">ANULADA</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <MetrikDataTable
              stackOnMobile
              pageSize={15}
              resetKey={tableResetKey}
              searchFn={paymentSearchFn}
              searchPlaceholder="Buscar por investigador, título, revista, editorial, factura, ISSN, DOI o EID..."
              searchAriaLabel="Buscar en registro nominal de pagos APC"
              columns={paymentColumns}
              data={fullyFilteredPayments}
              onClearFilters={resetFilters}
            />
          </MetrikSectionCard>
        </TabsContent>

        {/* ─── PESTAÑA 4: BOLSAS PRESUPUESTALES ANUALES ────────────────────── */}
        <TabsContent value="bolsa" className="mt-4 space-y-4 sm:space-y-6 min-w-0">
          <MetrikSectionCard
            eyebrow="HISTÓRICO PRESUPUESTAL 2020–2026"
            title="Configuración y Ejecución de Bolsas Presupuestales Anuales"
            description="Relación anual entre techo presupuestal asignado, desembolsos en firme y saldo disponible."
          >
            <MetrikDataTable
              stackOnMobile
              pageSize={10}
              hideToolbar
              columns={budgetColumns}
              data={annualBudgetRows}
            />
          </MetrikSectionCard>
        </TabsContent>

        {/* ─── PESTAÑA 5: CONVENIOS READ & PUBLISH ─────────────────────────── */}
        <TabsContent value="rnp" className="mt-4 min-w-0">
          <ReadAndPublishAdvisor mode="manager" canEdit={canEdit} />
        </TabsContent>
      </Tabs>

      {/* ─── SHEET 1: DETALLE COMPLETO DE PAGO APC ────────────────────────── */}
      <MetrikResponsiveSheet
        open={Boolean(selectedPayment)}
        onOpenChange={(open) => {
          if (!open) setSelectedPayment(null);
        }}
        eyebrow={
          selectedPayment
            ? `EXPEDIENTE APC · VIGENCIA ${selectedPayment.year}${selectedPayment.consecutive ? ` · #${selectedPayment.consecutive}` : ''}`
            : undefined
        }
        title={selectedPayment?.articulo ?? 'Detalle de Pago APC'}
        description={
          selectedPayment ? (
            <span className="inline-flex flex-wrap items-center gap-1.5 mt-1">
              <Badge tone={getQuartileBadgeTone(selectedPayment.cuartil)} size="sm">
                Cuartil {selectedPayment.cuartil || 'S/C'}
              </Badge>
              <Badge
                tone={getStatusBadgeTone(
                  selectedPayment.estado_final,
                  selectedPayment.es_proyectado,
                )}
                size="sm"
              >
                {selectedPayment.estado_final || 'PAGADA'}
              </Badge>
              {getScopusPublicationBadge(selectedPayment) ? (
                <Badge
                  tone={getScopusPublicationBadge(selectedPayment)!.tone}
                  size="sm"
                  dot
                >
                  {getScopusPublicationBadge(selectedPayment)!.label}
                </Badge>
              ) : null}
            </span>
          ) : null
        }
        desktopClassName="sm:max-w-2xl"
        footer={
          selectedPayment ? (
            <div className="flex flex-wrap items-center justify-between gap-2 w-full">
              <MetrikNativeShareButton
                title={`Soporte APC — ${selectedPayment.investigador}`}
                text={selectedPaymentShareText}
                url={
                  selectedPayment.scopus_doi
                    ? `https://doi.org/${selectedPayment.scopus_doi}`
                    : selectedPayment.link_publicacion || undefined
                }
                label="Compartir soporte"
              />
              <div className="flex flex-wrap items-center gap-2">
                {canEdit ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    leftIcon={<Pencil className="size-3.5" aria-hidden="true" />}
                    onClick={() => handleOpenEditSheet(selectedPayment)}
                  >
                    Editar
                  </Button>
                ) : null}
                <Button asChild variant="secondary" size="sm">
                  <Link
                    href={`/articulos?q=${encodeURIComponent(selectedPayment.scopus_doi || selectedPayment.articulo || '')}`}
                  >
                    <span>Historia 360° del Artículo</span>
                    <ArrowRight className="size-3.5 ml-1" aria-hidden="true" />
                  </Link>
                </Button>
              </div>
            </div>
          ) : null
        }
      >
        {selectedPayment ? (
          <div className="space-y-4 min-w-0">
            {/* Bloque de Trazabilidad Financiera (solo 4 cuentas autorizadas) o Metadatos de Trámite */}
            <div className="rounded-xl border border-border bg-surface-muted/50 p-4 space-y-3 tabular-nums">
              {canSeeMoney ? (
                <div className="flex flex-wrap items-start justify-between gap-2 pb-2 border-b border-border">
                  <div>
                    <div className="font-mono text-[10.5px] uppercase tracking-widest text-fg-subtle">
                      {selectedPayment.es_proyectado
                        ? 'Valor Proyectado Próxima Semana'
                        : 'Valor Liquidado en Pesos (COP)'}
                    </div>
                    <div className="font-display text-2xl font-bold text-fg mt-0.5">
                      {selectedPayment.valor_pagado_pesos > 0
                        ? `$${selectedPayment.valor_pagado_pesos.toLocaleString('es-CO')} COP`
                        : 'Sin desembolso ($0 COP)'}
                    </div>
                  </div>
                  {selectedPayment.valor_factura_divisa ? (
                    <Badge tone="info" size="md" className="font-mono">
                      Factura: {selectedPayment.valor_factura_divisa}
                    </Badge>
                  ) : null}
                </div>
              ) : null}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                {canSeeMoney ? (
                  <>
                    <div>
                      <span className="text-fg-muted">TRM / Tasa Aplicada: </span>
                      <strong className="font-mono text-fg">
                        {selectedPayment.trm_aplicada
                          ? `$${selectedPayment.trm_aplicada.toLocaleString('es-CO')} COP/USD`
                          : 'N/D'}
                      </strong>
                      {selectedPayment.moneda &&
                      selectedPayment.moneda !== 'USD' &&
                      selectedPayment.tasa_divisa_cop ? (
                        <span className="font-mono text-fg-muted">
                          {' '}
                          (${selectedPayment.tasa_divisa_cop.toLocaleString('es-CO')}/
                          {selectedPayment.moneda})
                        </span>
                      ) : null}
                    </div>
                    <div>
                      <span className="text-fg-muted">Retención Fiscal: </span>
                      <strong className="font-mono text-fg">
                        $
                        {(
                          Number(selectedPayment.valor_retenido_pesos) || 0
                        ).toLocaleString('es-CO')}{' '}
                        COP
                      </strong>
                    </div>
                  </>
                ) : null}
                <div>
                  <span className="text-fg-muted">Consecutivo Factura: </span>
                  <strong className="font-mono text-fg">
                    {selectedPayment.consecutivo_factura || 'N/D'}
                  </strong>
                </div>
                <div>
                  <span className="text-fg-muted">Orden de Compra / OC: </span>
                  <strong className="font-mono text-fg">
                    {selectedPayment.orden_compra ||
                      selectedPayment.codigo_interno ||
                      'N/D'}
                  </strong>
                </div>
                <div>
                  <span className="text-fg-muted">Fecha Autorización: </span>
                  <strong className="font-mono text-fg">
                    {selectedPayment.fecha_autorizacion || 'N/D'}
                  </strong>
                </div>
                <div>
                  <span className="text-fg-muted">Fecha de Giro / Pago: </span>
                  <strong className="font-mono text-fg">
                    {selectedPayment.fecha_pago || 'N/D'}
                  </strong>
                </div>
                <div className="sm:col-span-2">
                  <span className="text-fg-muted">Autorizado por: </span>
                  <strong className="text-fg">
                    {selectedPayment.autorizado_por || 'Dto. de Publicaciones'}
                  </strong>
                </div>
              </div>
            </div>

            {/* Investigador, Revista y Editorial */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
              <div className="rounded-xl border border-border bg-surface p-3.5 space-y-1.5 min-w-0">
                <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                  Investigador y Unidad Académica
                </div>
                <div className="font-semibold text-sm text-fg break-words">
                  {selectedPayment.investigador}
                </div>
                {selectedPayment.cedula ? (
                  <div className="font-mono text-xs text-fg-muted">
                    CC / ID: {selectedPayment.cedula}
                  </div>
                ) : null}
                <div className="text-xs text-fg-muted">
                  {normalizeFacultyName(
                    selectedPayment.facultad,
                    selectedPayment.programa_academico,
                  )}
                  {selectedPayment.programa_academico
                    ? ` · ${selectedPayment.programa_academico}`
                    : ''}
                </div>
                {selectedPayment.grupo_investigacion ? (
                  <div className="text-xs text-fg-muted">
                    Grupo: {selectedPayment.grupo_investigacion}
                  </div>
                ) : null}
                <div className="flex flex-wrap gap-2 pt-1">
                  {selectedPayment.scopus_author_id ? (
                    <a
                      href={`https://www.scopus.com/authid/detail.uri?authorId=${selectedPayment.scopus_author_id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-[11px] text-info hover:underline"
                    >
                      <span>AU-ID {selectedPayment.scopus_author_id}</span>
                      <ExternalLink className="size-3" aria-hidden="true" />
                    </a>
                  ) : null}
                  {selectedPayment.orcid ? (
                    <a
                      href={selectedPayment.orcid}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-[11px] text-primary hover:underline"
                    >
                      <span>ORCID</span>
                      <ExternalLink className="size-3" aria-hidden="true" />
                    </a>
                  ) : null}
                </div>
              </div>

              <div className="rounded-xl border border-border bg-surface p-3.5 space-y-1.5 min-w-0">
                <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                  Revista, Editorial e Identificadores
                </div>
                <div className="font-semibold text-sm text-fg break-words">
                  {selectedPayment.revista}
                </div>
                <div className="font-mono text-xs text-fg-muted">
                  ISSN: {selectedPayment.issn || 'N/D'}
                </div>
                <div className="text-xs text-fg">
                  Editorial: <strong>{selectedPayment.beneficiario}</strong>
                  {selectedPayment.pais_origen
                    ? ` (${selectedPayment.pais_origen})`
                    : ''}
                </div>
                <div className="text-xs text-fg-muted">
                  Correspondencia USB:{' '}
                  <strong>{selectedPayment.autor_correspondencia || 'N/D'}</strong>{' '}
                  · Afiliación:{' '}
                  <strong>
                    {selectedPayment.afiliacion_institucional || 'N/D'}
                  </strong>
                </div>
                {selectedPayment.scopus_eid ? (
                  <div className="font-mono text-xs text-fg-muted">
                    EID: {selectedPayment.scopus_eid}
                    {selectedPayment.scopus_cited_by != null
                      ? ` · ${selectedPayment.scopus_cited_by} citas`
                      : ''}
                  </div>
                ) : null}
              </div>
            </div>

            {/* Enlace DOI / Publicación y Verificación Scopus en Vivo */}
            <div className="rounded-xl border border-border bg-surface p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                    Verificación Bibliométrica Elsevier Scopus
                  </div>
                  <div className="text-xs text-fg-muted mt-0.5">
                    {selectedPayment.en_scopus
                      ? selectedPayment.en_scopus_afid_unisimon
                        ? `Indexado en Scopus con AF-ID Unisimón (${selectedPayment.scopus_cover_date || 'Fecha oficial'})`
                        : 'Indexado en Scopus sin AF-ID Unisimón vinculado'
                      : 'Consulta en tiempo real por DOI, EID o título del artículo'}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {selectedPayment.link_publicacion ||
                  selectedPayment.scopus_doi ? (
                    <Button asChild variant="outline" size="sm">
                      <a
                        href={
                          selectedPayment.link_publicacion?.startsWith('http')
                            ? selectedPayment.link_publicacion
                            : `https://doi.org/${selectedPayment.scopus_doi || selectedPayment.link_publicacion}`
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <span>Abrir DOI</span>
                        <ExternalLink
                          className="size-3.5 ml-1"
                          aria-hidden="true"
                        />
                      </a>
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    loading={
                      detailScopusCheck?.paymentId === selectedPayment.id &&
                      detailScopusCheck.loading
                    }
                    leftIcon={
                      <RefreshCw className="size-3.5" aria-hidden="true" />
                    }
                    onClick={() =>
                      handleVerifySelectedPaymentInScopus(selectedPayment)
                    }
                  >
                    Consultar Scopus en Vivo
                  </Button>
                </div>
              </div>

              {detailScopusCheck?.paymentId === selectedPayment.id &&
              !detailScopusCheck.loading ? (
                detailScopusCheck.result ? (
                  <Alert
                    tone="success"
                    icon={<CheckCircle2 className="size-4" aria-hidden="true" />}
                  >
                    <AlertTitle className="font-display text-xs sm:text-sm font-semibold">
                      Localizado en {detailScopusCheck.result.source || 'Scopus'}{' '}
                      · Cuartil {detailScopusCheck.result.quartile || 'S/C'}
                    </AlertTitle>
                    <AlertDescription className="text-xs space-y-0.5 tabular-nums">
                      <div>
                        Revista: {detailScopusCheck.result.journalName || 'N/D'}
                        {detailScopusCheck.result.eid
                          ? ` · EID ${detailScopusCheck.result.eid}`
                          : ''}
                        {detailScopusCheck.result.citedByCount != null
                          ? ` · ${detailScopusCheck.result.citedByCount} citas`
                          : ''}
                      </div>
                      {detailScopusCheck.result.doi ? (
                        <div className="font-mono">
                          DOI: {detailScopusCheck.result.doi}
                        </div>
                      ) : null}
                    </AlertDescription>
                  </Alert>
                ) : detailScopusCheck.error ? (
                  <Alert
                    tone="warning"
                    icon={<AlertTriangle className="size-4" aria-hidden="true" />}
                  >
                    <AlertDescription className="text-xs">
                      {detailScopusCheck.error}
                    </AlertDescription>
                  </Alert>
                ) : null
              ) : null}
            </div>

            {/* ODS / Agenda 2030 */}
            {Array.isArray(selectedPayment.sdg_goals) &&
            selectedPayment.sdg_goals.length > 0 ? (
              <div className="rounded-xl border border-border bg-surface p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                    Objetivos de Desarrollo Sostenible (Agenda 2030 / THE Impact)
                  </span>
                  <Badge tone="neutral" size="sm">
                    {selectedPayment.sdg_source === 'SCOPUS_AURORA_DOI'
                      ? 'Scopus / Aurora DOI'
                      : 'Elsevier Scopus'}
                  </Badge>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(selectedPayment.sdg_details &&
                  selectedPayment.sdg_details.length > 0
                    ? selectedPayment.sdg_details
                    : selectedPayment.sdg_goals.map((g) => ({
                        sdg: g,
                        label: undefined,
                        score: undefined,
                      }))
                  ).map((d) => (
                    <Badge key={d.sdg} tone="primary" size="sm">
                      ODS {d.sdg}
                      {d.label ? ` · ${d.label}` : ''}
                      {d.score ? ` (${Math.round(d.score * 100)}%)` : ''}
                    </Badge>
                  ))}
                </div>
              </div>
            ) : null}

            {/* Observaciones */}
            {selectedPayment.observaciones ? (
              <Alert tone="warning">
                <AlertTitle className="font-display text-xs font-semibold">
                  Observaciones Administrativas
                </AlertTitle>
                <AlertDescription className="text-xs">
                  {selectedPayment.observaciones}
                </AlertDescription>
              </Alert>
            ) : null}
          </div>
        ) : null}
      </MetrikResponsiveSheet>

      {/* ─── SHEET 2: CONSULTA PRODUCCIÓN SCOPUS EN VIVO ──────────────────── */}
      <MetrikResponsiveSheet
        open={showLiveScopusModal}
        onOpenChange={setShowLiveScopusModal}
        eyebrow={
          liveScopus?.isLive
            ? 'CONECTADO EN VIVO · ELSEVIER SCOPUS API'
            : 'CACHÉ INSTITUCIONAL · ELSEVIER SCOPUS'
        }
        title="Producción Científica Unisimón en Vivo (Scopus)"
        description={`AF-ID 60106970 (Barranquilla) + AF-ID 60112687 (Cúcuta) · Última sincronización: ${liveScopus?.syncedAt ? new Date(liveScopus.syncedAt).toLocaleString('es-CO') : 'Reciente'}`}
        desktopClassName="sm:max-w-2xl"
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={syncingScopus}
              leftIcon={<RefreshCw className="size-3.5" aria-hidden="true" />}
              onClick={handleForceRefreshScopus}
            >
              {syncingScopus ? 'Consultando Scopus...' : 'Sincronizar Ahora'}
            </Button>
            <Button asChild variant="secondary" size="sm">
              <Link href="/scopus">
                <span>Abrir Explorador Completo Scopus</span>
                <ArrowRight className="size-3.5 ml-1" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        }
      >
        <div className="space-y-4 min-w-0">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 tabular-nums">
            {[2020, 2021, 2022, 2023, 2024, 2025, 2026].map((yr) => (
              <div
                key={yr}
                className={cn(
                  'rounded-xl border p-3 text-center',
                  yr === 2026
                    ? 'border-primary bg-primary-soft/30'
                    : 'border-border bg-bg/60',
                )}
              >
                <div className="font-mono text-[11px] text-fg-subtle">{yr}</div>
                <div className="font-display text-xl font-bold text-fg mt-0.5">
                  {(
                    liveScopus?.yearlyScopusTotals?.[String(yr)] || 0
                  ).toLocaleString('es-CO')}
                </div>
                <div className="text-[11px] text-fg-muted">documentos</div>
              </div>
            ))}
          </div>

          {Array.isArray(liveScopus?.latestArticles) &&
          liveScopus.latestArticles.length > 0 ? (
            <div className="space-y-2.5">
              <div className="font-mono text-[10.5px] uppercase tracking-widest text-fg-subtle">
                Últimos {liveScopus.latestArticles.length} Artículos Indexados en
                Scopus
              </div>
              <div className="space-y-2">
                {liveScopus.latestArticles.map((art, i) => (
                  <Card
                    key={art.eid || `${art.title}-${i}`}
                    className="rounded-xl border border-border bg-surface"
                  >
                    <CardContent className="p-3.5 space-y-1.5">
                      <div className="font-semibold text-xs sm:text-sm text-fg leading-snug">
                        {art.title}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-fg-muted tabular-nums">
                        {art.journal ? (
                          <span className="font-medium text-primary">
                            {art.journal}
                          </span>
                        ) : null}
                        {art.coverDate ? <span>{art.coverDate}</span> : null}
                        {art.creator ? <span>Autor: {art.creator}</span> : null}
                        <span>
                          Citas: <strong>{art.citedByCount ?? 0}</strong>
                        </span>
                        {art.eid ? (
                          <span className="font-mono">EID: {art.eid}</span>
                        ) : null}
                        {art.doi ? (
                          <a
                            href={`https://doi.org/${art.doi}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-mono font-medium text-info hover:underline"
                          >
                            <span>DOI: {art.doi}</span>
                            <ExternalLink
                              className="size-3"
                              aria-hidden="true"
                            />
                          </a>
                        ) : null}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </MetrikResponsiveSheet>

      {/* ─── SHEET 3: REGISTRAR / EDITAR PAGO APC ─────────────────────────── */}
      <MetrikResponsiveSheet
        open={showPaymentSheet}
        onOpenChange={setShowPaymentSheet}
        eyebrow={
          editingPayment
            ? `EDICIÓN DE EXPEDIENTE · ${editingPayment.id}`
            : 'NUEVO REGISTRO · FONDO INSTITUCIONAL APC'
        }
        title={
          editingPayment ? 'Editar Pago / Solicitud APC' : 'Registrar Pago APC'
        }
        description="Autocompleta por DOI/EID desde Scopus o Crossref, verifica convenios Read & Publish y liquida automáticamente en pesos."
        desktopClassName="sm:max-w-2xl"
      >
        <div className="space-y-4 min-w-0">
          {/* Autocompletado por DOI / EID / Título */}
          <div className="rounded-xl border border-border bg-surface-muted/50 p-3.5 space-y-2.5">
            <Label
              htmlFor="apc-doi-lookup"
              className="text-xs font-semibold text-fg"
            >
              Autocompletar Artículo con API Oficial de Scopus / Crossref (DOI,
              EID o título)
            </Label>
            <div className="flex flex-col sm:flex-row gap-2">
              <Input
                id="apc-doi-lookup"
                value={doiLookupQuery}
                onChange={(e) => setDoiLookupQuery(e.target.value)}
                placeholder="Ej: 10.1038/s41598-026-43638-x o 2-s2.0-85185721685"
                className="flex-1 min-w-0 font-mono text-xs"
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={doiLookupLoading}
                disabled={!doiLookupQuery.trim()}
                leftIcon={<Search className="size-3.5" aria-hidden="true" />}
                onClick={handleLookupArticleForForm}
                className="shrink-0"
              >
                Autocompletar
              </Button>
            </div>
            {doiLookupMsg ? (
              <Alert tone={doiLookupMsg.tone}>
                <AlertDescription className="text-xs">
                  {doiLookupMsg.text}
                </AlertDescription>
              </Alert>
            ) : null}
          </div>

          {/* Alerta automática Read & Publish */}
          <ReadAndPublishAdvisor
            mode="inline_alert"
            journalQuery={formState.issn || formState.revista}
            publisherQuery={formState.beneficiario}
          />

          <form onSubmit={handleSubmitPaymentForm} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="apc-form-year" required>
                  Año / Vigencia
                </Label>
                <Select
                  value={formState.year}
                  onValueChange={(v) => updateFormWithFx({ year: v })}
                >
                  <SelectTrigger id="apc-form-year">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[2026, 2025, 2024, 2023, 2022, 2021, 2020].map((yr) => (
                      <SelectItem key={yr} value={String(yr)}>
                        {yr}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="apc-form-cuartil" required>
                  Cuartil SCImago
                </Label>
                <Select
                  value={formState.cuartil}
                  onValueChange={(v) => updateFormWithFx({ cuartil: v })}
                >
                  <SelectTrigger id="apc-form-cuartil">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Q1">Q1 (Primer Cuartil)</SelectItem>
                    <SelectItem value="Q2">Q2 (Segundo Cuartil)</SelectItem>
                    <SelectItem value="Q3">Q3 (Tercer Cuartil)</SelectItem>
                    <SelectItem value="Q4">Q4 (Cuarto Cuartil)</SelectItem>
                    <SelectItem value="S/C">Sin Clasificar (S/C)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="apc-form-investigador" required>
                  Investigador y Equipo ({docentesOptions.length || 763} docentes)
                </Label>
                <Input
                  id="apc-form-investigador"
                  required
                  list="unisimon-authors-datalist"
                  value={formState.investigador}
                  placeholder="Nombre o cédula para autocompletar..."
                  onChange={(e) => {
                    const val = e.target.value;
                    const match = docentesOptions.find(
                      (a) =>
                        `${a.name} y equipo` === val ||
                        a.name === val ||
                        a.legalName === val,
                    );
                    if (match) {
                      updateFormWithFx({
                        investigador: val,
                        cedula: match.docId || formState.cedula,
                        facultad: match.faculty || formState.facultad,
                      });
                    } else {
                      updateFormWithFx({ investigador: val });
                    }
                  }}
                />
                <datalist id="unisimon-authors-datalist">
                  {docentesOptions.map((a) => (
                    <option
                      key={`${a.id}`}
                      value={`${a.name} y equipo`}
                      label={`CC ${a.docId || 'S/D'}${a.scopusAuthorId ? ` · AU-ID ${a.scopusAuthorId}` : ''} · ${a.faculty || ''}`}
                    />
                  ))}
                </datalist>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="apc-form-cedula">Cédula / Documento</Label>
                <Input
                  id="apc-form-cedula"
                  value={formState.cedula}
                  onChange={(e) => updateFormWithFx({ cedula: e.target.value })}
                  placeholder="Autocompletado o manual..."
                  className="font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="apc-form-articulo" required>
                Título del Artículo
              </Label>
              <Textarea
                id="apc-form-articulo"
                required
                rows={2}
                value={formState.articulo}
                onChange={(e) => updateFormWithFx({ articulo: e.target.value })}
                placeholder="Título completo del artículo científico..."
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="apc-form-revista" required>
                  Revista Científica
                </Label>
                <Input
                  id="apc-form-revista"
                  required
                  value={formState.revista}
                  onChange={(e) => updateFormWithFx({ revista: e.target.value })}
                  placeholder="Ej: Scientific Reports"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="apc-form-issn">ISSN (opcional)</Label>
                <Input
                  id="apc-form-issn"
                  value={formState.issn}
                  onChange={(e) => updateFormWithFx({ issn: e.target.value })}
                  placeholder="Ej: 2045-2322"
                  className="font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="apc-form-beneficiario" required>
                  Editorial / Beneficiario
                </Label>
                <Input
                  id="apc-form-beneficiario"
                  required
                  value={formState.beneficiario}
                  onChange={(e) =>
                    updateFormWithFx({ beneficiario: e.target.value })
                  }
                  placeholder="Ej: MDPI AG, Springer Nature, Elsevier"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="apc-form-facultad">Facultad</Label>
                <Select
                  value={formState.facultad}
                  onValueChange={(v) => updateFormWithFx({ facultad: v })}
                >
                  <SelectTrigger id="apc-form-facultad">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {OFFICIAL_UNISIMON_FACULTIES.map((fac) => (
                      <SelectItem key={fac} value={fac}>
                        {fac}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Conversión automática Divisa -> COP */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="apc-form-moneda">Divisa de Factura</Label>
                <Select
                  value={formState.moneda}
                  onValueChange={(v) => updateFormWithFx({ moneda: v }, true)}
                >
                  <SelectTrigger id="apc-form-moneda">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="USD">USD (Dólar EE. UU.)</SelectItem>
                    <SelectItem value="CHF">CHF (Franco Suizo)</SelectItem>
                    <SelectItem value="EUR">EUR (Euro)</SelectItem>
                    <SelectItem value="GBP">GBP (Libra Esterlina)</SelectItem>
                    <SelectItem value="COP">COP (Pesos Colombianos)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="apc-form-monto-divisa">
                  Monto en Divisa (calcula COP)
                </Label>
                <Input
                  id="apc-form-monto-divisa"
                  type="number"
                  step="0.01"
                  value={formState.monto_divisa}
                  onChange={(e) =>
                    updateFormWithFx({ monto_divisa: e.target.value }, true)
                  }
                  placeholder="Ej: 2400"
                  className="font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="apc-form-trm">TRM Aplicada (COP/USD)</Label>
                <Input
                  id="apc-form-trm"
                  type="number"
                  step="0.01"
                  value={formState.trm_aplicada}
                  onChange={(e) =>
                    updateFormWithFx({ trm_aplicada: e.target.value }, true)
                  }
                  className="font-mono tabular-nums"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="apc-form-cop">Valor Liquidado en Pesos (COP)</Label>
                <Input
                  id="apc-form-cop"
                  type="number"
                  value={formState.valor_pagado_pesos}
                  onChange={(e) =>
                    updateFormWithFx({ valor_pagado_pesos: e.target.value })
                  }
                  placeholder="Ej: 10500000"
                  className="font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="apc-form-factura">
                  Consecutivo Factura / Soporte
                </Label>
                <Input
                  id="apc-form-factura"
                  value={formState.consecutivo_factura}
                  onChange={(e) =>
                    updateFormWithFx({ consecutivo_factura: e.target.value })
                  }
                  placeholder="Ej: INV-2026-0491"
                  className="font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="apc-form-estado">Estado Final</Label>
                <Select
                  value={formState.estado_final}
                  onValueChange={(v) => updateFormWithFx({ estado_final: v })}
                >
                  <SelectTrigger id="apc-form-estado">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="PAGADA">PAGADA</SelectItem>
                    <SelectItem value="PENDIENTE">
                      PENDIENTE (Proyectada)
                    </SelectItem>
                    <SelectItem value="EN PROCESO">EN PROCESO</SelectItem>
                    <SelectItem value="ATENDIDA">ATENDIDA</SelectItem>
                    <SelectItem value="REEMBOLSO">REEMBOLSO</SelectItem>
                    <SelectItem value="NO AVALADA">NO AVALADA</SelectItem>
                    <SelectItem value="ANULADA">ANULADA</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="apc-form-fecha-pago">Fecha de Pago</Label>
                <Input
                  id="apc-form-fecha-pago"
                  type="date"
                  value={formState.fecha_pago}
                  onChange={(e) =>
                    updateFormWithFx({ fecha_pago: e.target.value })
                  }
                  className="font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="apc-form-link">Enlace / DOI Publicación</Label>
                <Input
                  id="apc-form-link"
                  value={formState.link_publicacion}
                  onChange={(e) =>
                    updateFormWithFx({ link_publicacion: e.target.value })
                  }
                  placeholder="https://doi.org/10.xxxx/..."
                  className="font-mono text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-border">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowPaymentSheet(false)}
              >
                Cancelar
              </Button>
              <Button type="submit" variant="primary" loading={savingPayment}>
                {editingPayment ? 'Guardar Cambios' : 'Guardar Pago APC'}
              </Button>
            </div>
          </form>
        </div>
      </MetrikResponsiveSheet>

      {/* ─── DIALOG 4: AJUSTAR BOLSA PRESUPUESTAL ANUAL ───────────────────── */}
      <Dialog open={showBudgetModal} onOpenChange={setShowBudgetModal}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Ajustar Bolsa de Presupuesto Anual</DialogTitle>
            <DialogDescription>
              Modifica el techo presupuestal asignado al fondo institucional de
              apoyos APC para la vigencia seleccionada.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="apc-budget-year">Vigencia Fiscal (Año)</Label>
              <Select
                value={String(budgetEditYear)}
                onValueChange={(val) => {
                  const yr = parseInt(val, 10);
                  setBudgetEditYear(yr);
                  const found = budgets.find((b) => b.year === yr);
                  if (found) setBudgetEditAmount(found.allocated_budget);
                }}
              >
                <SelectTrigger id="apc-budget-year">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {availableYears.map((yr) => (
                    <SelectItem key={yr} value={String(yr)}>
                      {yr}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="apc-budget-amount">
                Monto de la Bolsa Asignada (COP)
              </Label>
              <Input
                id="apc-budget-amount"
                type="number"
                value={budgetEditAmount}
                onChange={(e) => setBudgetEditAmount(Number(e.target.value))}
                className="font-mono tabular-nums"
              />
              <p className="font-mono text-xs font-semibold text-primary tabular-nums">
                ${budgetEditAmount.toLocaleString('es-CO')} COP
              </p>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowBudgetModal(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="primary"
              loading={savingBudget}
              onClick={handleSaveBudget}
            >
              Guardar Ajuste
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </MetrikPageShell>
  );
}
