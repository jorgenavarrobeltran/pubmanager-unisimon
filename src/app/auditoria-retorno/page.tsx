'use client';

import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  Award,
  Bell,
  BookOpen,
  Building2,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  Languages,
  Layers,
  Mail,
  RefreshCw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  Target,
  Users,
  Wallet,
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
import {
  canManageScopusAfidTickets,
  canViewProfessorFinancialInvestment,
  isLibraryScopusDirectorRole,
  isZeroPriceTwoTabAuditor,
} from '@/lib/roleAccessMatrix';
import { PUBLICACIONES_TEAM_MASTER } from '@/lib/unisimonTeamMaster';
import { logExportDownload } from '@/lib/exportAuditClient';
import { downloadStyledInstitutionalWorkbook } from '@/lib/institutionalExcelStyler';
import {
  readInstantClientCache,
  writeInstantClientCache,
} from '@/lib/clientFastCache';
import { readInitialUrlParam, syncParamsToUrl } from '@/lib/useUrlSyncedState';
import {
  VIGENCIA_LE_2019,
  buildVigenciaItemsFromCounts,
  formatVigenciaSelectionLabel,
  matchesAnyVigenciaYear,
  matchesVigenciaYear,
  parseInitialVigenciaYears,
  serializeVigenciaYears,
  toggleVigenciaYear,
} from '@/lib/vigenciaMultiSelect';
import type {
  DimensionsAuditInfo,
  GlobalSummary,
  TranslationAuditItem,
} from '@/components/TranslationsBilingualAuditTab';
import type { HistoricalDiscontinuedPayload } from '@/components/HistoricalDiscontinuedTab';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  Input,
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
  MetrikVigenciaBar,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tabs,
  TabsContent,
  TabsTrigger,
  Textarea,
  toast,
  type MetrikBadgeTone,
  type MetrikChipFilterItem,
  type MetrikCrossFilterRow,
  type MetrikKpiItem,
  type MetrikSegmentItem,
} from '@/components/ui/metrik-patterns';

const TranslationsBilingualAuditTab = dynamic(
  () => import('@/components/TranslationsBilingualAuditTab'),
  { loading: () => <MetrikLoadingState kpiCount={4} rows={5} /> },
);

const HistoricalDiscontinuedTab = dynamic(
  () => import('@/components/HistoricalDiscontinuedTab'),
  { loading: () => <MetrikLoadingState kpiCount={4} rows={5} /> },
);

/* ─── Types Matching GET /api/auditoria-retorno ──────────────────────────── */

type AuditTabKey =
  | 'resumen'
  | 'afid'
  | 'apc-watchlist'
  | 'traducciones'
  | 'historico-descontinuadas';

type AfidFilterKey =
  | 'ACTIVOS'
  | 'HOMONIMIA_USB_VENEZUELA'
  | 'AFID_TEMPORAL'
  | 'MDPI'
  | 'EN_TRAMITE'
  | 'RECUPERADO_VERIFICADO'
  | 'TODOS';

type AfidOriginScopeFilter =
  | 'TODOS_ALCANCES'
  | 'APC_FINANCIADO'
  | 'PRODUCCION_SIN_APC';

type WatchFilterKey =
  | 'TODAS'
  | 'EN_DIMENSIONS'
  | 'VIGENTES'
  | 'DESCONTINUADAS'
  | 'CON_SEGUIMIENTO';

type WatchViewMode = 'articulos' | 'revistas';

interface FacultyAuditRow {
  faculty: string;
  apcExecutedCount: number;
  apcExecutedCOP: number;
  consolidatedApcCount: number;
  consolidatedApcCOP: number;
  missingAfidCount: number;
  missingAfidCOP: number;
  watchlistCount: number;
  watchlistCOP: number;
  discontinuedCOP: number;
  translationsNominalCount: number;
  translationsNominalCOP: number;
  translationsConfirmedCount: number;
  translationsConfirmedCOP: number;
  translationsSuggestedCount: number;
  translationsInTransitCount: number;
  translationsOverdueCount: number;
}

interface ScopusAfidAuditInfo {
  issueType?: string | null;
  articleIndexedAffiliation?: string | null;
  articleRawAffiliationText?: string | null;
  authorCurrentProfileAffiliation?: string | null;
  scopusAuthorId?: string | null;
}

interface AfidRecoveryItem {
  id: string;
  apc_payment_id?: string | null;
  manuscript_id?: string | null;
  year: number;
  author_name: string;
  author_email?: string | null;
  faculty_name: string;
  campus: string;
  target_afid: string;
  title: string;
  journal?: string | null;
  quartile?: string | null;
  scopus_eid?: string | null;
  scopus_doi?: string | null;
  scopus_author_id?: string | null;
  paid_cop: number;
  citations: number;
  recovery_status: string;
  elsevier_ticket_code?: string | null;
  notes?: string | null;
  assigned_staff_name: string;
  assigned_staff_email: string;
  scopus_afid_audit?: ScopusAfidAuditInfo | null;
  origin_scope?: 'APC_FINANCIADO' | 'PRODUCCION_SIN_APC' | string;
  literal_affiliation_evidence?: string | null;
  detected_afid?: string | null;
  isMdpi: boolean;
  profileHealth: string;
  issueCategory: string;
}

type AfidForensicCode =
  | 'HOMONIMIA_PARSER_SCOPUS'
  | 'MACONDOLAB_CORREO_UNISIMON'
  | 'AFID_TEMPORAL_COLOMBIA';

type AfidTemplatePreviewTab = 'autor_es' | 'elsevier_en';

interface AfidForensicDiagnosis {
  code: AfidForensicCode;
  badgeLabel: string;
  tone: 'success' | 'info' | 'warning';
  title: string;
  guidanceForFernando: string;
  needsPublisherXmlFix: boolean;
  needsProfileWizard: boolean;
}

interface AfidAuthorCluster {
  key: string;
  authorName: string;
  auId: string | null;
  campus: string;
  totalCOP: number;
  items: AfidRecoveryItem[];
}

interface ScopusJournalAuditInfo {
  officialTitle?: string | null;
  publisher?: string | null;
  issns?: string[];
  sourceId?: string | null;
  scopusSourceUrl?: string | null;
  status?: string | null;
  discontinuedDateLabel?: string | null;
  latestScopusDocDate?: string | null;
  coverageStartYear?: number | null;
  coverageEndYear?: number | null;
  citeScoreCurrent?: string | null;
  citeScoreTracker?: string | null;
  citeScoreTrackerYear?: number | null;
  statusReason?: string | null;
  hijackAlert?: string | null;
}

interface ApcWatchlistTracking {
  trackingStatus: string;
  reportedDoi: string | null;
  notes: string | null;
  updatedBy: string | null;
  updatedAt: string | null;
  reminderCount?: number;
  lastReminderAt?: string | null;
}

interface ApcWatchlistItem {
  id: string;
  year: number;
  authorName: string;
  cedula?: string | null;
  faculty: string;
  title: string;
  journal?: string | null;
  issn?: string | null;
  quartile: string;
  paidCOP: number;
  paidDate?: string | null;
  cutoffDate?: string | null;
  paidAfterCutoff: boolean;
  forensicBucket: string;
  status: string;
  journalAudit?: ScopusJournalAuditInfo | null;
  tracking: ApcWatchlistTracking;
  reminderCount?: number;
  lastReminderAt?: string | null;
  dimensionsAudit?: DimensionsAuditInfo | null;
}

interface ApcJournalSummaryItem {
  key: string;
  officialTitle: string;
  publisher: string | null;
  issns: string[];
  sourceId: string | null;
  scopusSourceUrl: string | null;
  status: string;
  discontinuedDateLabel: string | null;
  latestScopusDocDate: string | null;
  coverageStartYear: number | null;
  coverageEndYear: number | null;
  citeScoreCurrent: string | null;
  citeScoreTracker: string | null;
  citeScoreTrackerYear: number | null;
  statusReason: string | null;
  hijackAlert: string | null;
  articlesCount: number;
  paidAfterCutoffCount: number;
  paidBeforeCutoffCount: number;
  totalCOP: number;
  years: number[];
  faculties: string[];
  forensicBuckets: string[];
}

interface ApcAnnualSummaryRow {
  year: number;
  faculty: string;
  executedCount: number;
  executedCOP: number;
  consolidatedCount: number;
  consolidatedCOP: number;
  citations: number;
}

interface DoubleInvestedItem {
  year: number;
  apcCOP: number;
  transCOP: number;
}

interface LastVigiaRunInfo {
  id: string;
  job_name: string;
  execution_id: string;
  trigger_source: string;
  status: string;
  started_at: string;
  finished_at?: string | null;
  duration_ms?: number | null;
  summary?: Record<string, unknown> | null;
  error_message?: string | null;
}

interface AuditoriaRetornoApiResponse {
  canEdit: boolean;
  canEditAfid?: boolean;
  canEditWatchlist?: boolean;
  hidePrices?: boolean;
  marioTwoTabMode?: boolean;
  restrictedTabs?: AuditTabKey[];
  afidOnlyMode?: boolean;
  updatedAt: string;
  globalSummary: GlobalSummary;
  byFaculty: FacultyAuditRow[];
  apcAnnualSummary?: ApcAnnualSummaryRow[];
  doubleInvestedItems?: DoubleInvestedItem[];
  afidRecoveries: AfidRecoveryItem[];
  apcWatchlist: ApcWatchlistItem[];
  apcJournalSummary: ApcJournalSummaryItem[];
  translationAuditItems: TranslationAuditItem[];
  historicalDiscontinued?: HistoricalDiscontinuedPayload;
  lastVigiaRun?: LastVigiaRunInfo | null;
}

interface EnrichedFacultyChartRow extends FacultyAuditRow {
  shortLabel: string;
  totalAuditedCOP: number;
  consolidatedTotalCOP: number;
  recoverableTotalCOP: number;
  consolidatedM: number;
  recoverableM: number;
  discontinuedM: number;
  returnPct: number;
}

/* ─── Constants & Pure Helpers ───────────────────────────────────────────── */

const CACHE_KEY = 'auditoria-retorno-v8';

const ELSEVIER_SCOPUS_CONTACT_URL = 'https://www.elsevier.support/scopus/contact';
const SIGED_HELP_FLOWS_URL =
  'https://pubmanager-unisimon.vercel.app/ayuda?tab=flujos';

const STANDARD_VIGENCIA_YEARS = [
  2026,
  2025,
  2024,
  2023,
  2022,
  2021,
  2020,
] as const;

const ALLOWED_TABS: readonly AuditTabKey[] = [
  'resumen',
  'afid',
  'apc-watchlist',
  'traducciones',
  'historico-descontinuadas',
] as const;

const FACULTY_SHORT_LABELS: Record<string, string> = {
  'Administración y Negocios': 'Adm. y Negocios',
  'Ciencias Jurídicas y Sociales': 'Jurídicas y Soc.',
  'Ciencias Básicas y Biomédicas': 'Básicas y Biom.',
  'Ciencias de la Salud': 'C. de la Salud',
  'Facultad de Ingenierías': 'Ingenierías',
  'Departamento de Ciencias Sociales y Humanas': 'Soc. y Humanas',
};

const AFID_STATUS_META: Record<
  string,
  { label: string; tone: MetrikBadgeTone }
> = {
  DETECTADO_SIN_AFID: { label: 'Detectado sin AF-ID', tone: 'danger' },
  NOTIFICADO_AUTOR: { label: 'Notificado al Autor', tone: 'warning' },
  RADICADO_ELSEVIER: { label: 'Radicado en Elsevier', tone: 'info' },
  RECUPERADO_VERIFICADO: { label: 'AF-ID Recuperado', tone: 'success' },
  DESCARTADO_EXTERNO: { label: 'No aplica / Externo', tone: 'neutral' },
};

const FORENSIC_BUCKET_META: Record<
  string,
  { label: string; shortLabel: string; tone: MetrikBadgeTone; guide: string }
> = {
  DESCONTINUADA_TRAS_CORTE: {
    label: 'Descontinuada tras corte Scopus',
    shortLabel: 'Descontinuada (Post-corte)',
    tone: 'danger',
    guide:
      'El desembolso APC ocurrió cuando la revista ya había cerrado su cobertura indexada en Scopus. Documentar siniestro editorial y soporte de autorización.',
  },
  DESCONTINUADA_ANTES_CORTE: {
    label: 'Descontinuada antes del corte (Reclamable)',
    shortLabel: 'Descontinuada (Pre-corte)',
    tone: 'warning',
    guide:
      'El pago ocurrió antes de la fecha oficial de corte en Scopus. Si el artículo se publicó dentro de la ventana cubierta, procede reclamo de indexación retroactiva ante Elsevier.',
  },
  ALERTA_CLONACION: {
    label: 'Alerta portal clonado / secuestro ISSN',
    shortLabel: 'Alerta Clonación',
    tone: 'warning',
    guide:
      'La revista oficial sigue vigente en Scopus pero registra alertas internacionales de portales espejo (hijacked journal). Verificar dominio exacto y validez del DOI.',
  },
  TRANSITO_RECIENTE: {
    label: 'En tránsito editorial reciente (2025–2026)',
    shortLabel: 'Tránsito Reciente',
    tone: 'success',
    guide:
      'La revista permanece vigente en Scopus. Hacer seguimiento a galeras, publicación definitiva e indexación automática del DOI con AF-ID institucional.',
  },
  REZAGADO_VIGENTE: {
    label: 'Rezago crítico (≤ 2024) en revista activa',
    shortLabel: 'Rezagado Vigente',
    tone: 'primary',
    guide:
      'La revista sigue activa en Scopus pero el desembolso data de 2024 o antes. Requerir al docente el DOI definitivo, cambio de título o estado del proceso editorial.',
  },
  OPEN_PEER_REVIEW: {
    label: 'Revisión abierta F1000Research',
    shortLabel: 'Open Peer Review',
    tone: 'info',
    guide:
      'En F1000Research el artículo ingresa a Scopus únicamente tras recibir los dictámenes aprobatorios de pares abiertos. Verificar rondas de arbitraje.',
  },
  NO_SCOPUS_O_LIBRO: {
    label: 'No indexada en Scopus / Capítulo de libro',
    shortLabel: 'No Scopus / Libro',
    tone: 'neutral',
    guide:
      'El pago corresponde a fuente no seriada en Scopus o capítulo de libro.',
  },
};

const WATCH_TRACKING_META: Record<
  string,
  { label: string; tone: MetrikBadgeTone }
> = {
  PENDIENTE_REVISION: { label: 'Sin gestión', tone: 'neutral' },
  SIN_GESTION: { label: 'Sin gestión', tone: 'neutral' },
  RECLAMADO_DOI_DOCENTE: { label: 'Reclamado DOI al docente', tone: 'warning' },
  EN_GALERAS_EDITORIAL: { label: 'En galeras / proceso editorial', tone: 'info' },
  INDEXADO_RECUPERADO: { label: 'Indexado y recuperado', tone: 'success' },
  DESCARGO_PRE_CORTE: { label: 'Descargo pre-corte documentado', tone: 'primary' },
  SINIESTRO_POST_CORTE: { label: 'Siniestro post-corte', tone: 'danger' },
};

const JOURNAL_STATUS_META: Record<
  string,
  { label: string; tone: MetrikBadgeTone }
> = {
  VIGENTE_SCOPUS: { label: 'Vigente en Scopus', tone: 'success' },
  DESCONTINUADA_SCOPUS: { label: 'Descontinuada de Scopus', tone: 'danger' },
  NO_INDEXADA_SCOPUS: { label: 'No indexada en Scopus', tone: 'warning' },
  CAPITULO_LIBRO: { label: 'Capítulo de libro', tone: 'neutral' },
  SIN_VERIFICAR: { label: 'Sin verificar', tone: 'neutral' },
};

const formatCOP = (n: number) =>
  new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(n || 0);

const formatCompactCOP = (n: number) => {
  const v = Number(n || 0);
  if (v >= 1_000_000_000) return `$ ${(v / 1_000_000_000).toFixed(2)} mil M`;
  if (v >= 1_000_000) return `$ ${(v / 1_000_000).toFixed(1)} M`;
  return formatCOP(v);
};

const formatUSD = (n: number) =>
  new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n || 0);

const formatInt = (n: number) => new Intl.NumberFormat('es-CO').format(n || 0);

const pctStr = (part: number, total: number) =>
  total > 0 ? `${((part / total) * 100).toFixed(1)}%` : '0.0%';

const normalizeSearch = (raw?: string | null) =>
  String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

function getQuartileTone(q?: string | null): MetrikBadgeTone {
  if (q === 'Q1') return 'success';
  if (q === 'Q2') return 'info';
  if (q === 'Q3') return 'warning';
  if (q === 'Q4') return 'primary';
  return 'neutral';
}

function normalizeWatchTrackingForSelect(raw?: string | null): string {
  if (!raw || raw === 'PENDIENTE_REVISION') return 'SIN_GESTION';
  return raw;
}

function isWatchCaseActivelyTracked(status?: string | null): boolean {
  return Boolean(
    status && status !== 'PENDIENTE_REVISION' && status !== 'SIN_GESTION',
  );
}

function buildScopusRecordUrl(eid: string): string {
  return `https://www.scopus.com/record/display.uri?eid=${encodeURIComponent(eid)}&origin=resultslist`;
}

function buildDoiUrl(doi: string): string {
  const clean = doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').trim();
  return `https://doi.org/${clean}`;
}

function normalizeAfidAuthorName(raw?: string | null): string {
  return normalizeSearch(raw).replace(/\s+/g, ' ');
}

function getAfidItemAuId(item: AfidRecoveryItem): string {
  return String(
    item.scopus_afid_audit?.scopusAuthorId || item.scopus_author_id || '',
  ).trim();
}

function areSameAfidAuthor(a: AfidRecoveryItem, b: AfidRecoveryItem): boolean {
  const auA = getAfidItemAuId(a);
  const auB = getAfidItemAuId(b);
  if (auA && auB && auA === auB) return true;
  const nmA = normalizeAfidAuthorName(a.author_name);
  const nmB = normalizeAfidAuthorName(b.author_name);
  return Boolean(nmA && nmB && nmA === nmB);
}

function getAfidLiteralEvidence(item: AfidRecoveryItem): string {
  return String(
    item.literal_affiliation_evidence ||
      item.scopus_afid_audit?.articleRawAffiliationText ||
      '',
  ).trim();
}

function isNonApcGeneralScope(item: AfidRecoveryItem): boolean {
  return item.origin_scope === 'PRODUCCION_SIN_APC';
}

function matchesAfidOriginScope(
  item: AfidRecoveryItem,
  scopeFilter: AfidOriginScopeFilter,
): boolean {
  if (scopeFilter === 'TODOS_ALCANCES') return true;
  const isGeneral = isNonApcGeneralScope(item);
  return scopeFilter === 'PRODUCCION_SIN_APC' ? isGeneral : !isGeneral;
}

interface BatchClaimSignerInfo {
  signerCapacity: string;
  signerName: string;
  signerTitle: string;
  signerEmail: string;
}

function resolveBatchClaimSigner(options: {
  isLibraryDirector: boolean;
  profileEmail?: string | null;
  profileFullName?: string | null;
}): BatchClaimSignerInfo {
  const targetRole = options.isLibraryDirector ? 'dir_biblioteca' : 'admin';
  const teamSigner =
    PUBLICACIONES_TEAM_MASTER.find(
      (m) => m.active && m.appRole === targetRole,
    ) ||
    PUBLICACIONES_TEAM_MASTER.find((m) => m.active && m.appRole === 'admin');
  const signerEmail =
    (options.profileEmail || '').trim() || teamSigner?.email || '';
  const signerName =
    (options.profileFullName || '').trim() ||
    teamSigner?.canonicalName ||
    (options.isLibraryDirector
      ? 'Dirección de Biblioteca'
      : 'Jefatura del Departamento de Publicaciones');
  const signerCapacity = options.isLibraryDirector
    ? 'Director of the University Library and Institutional Scopus Account Administrator (Role: Librarian / Administrator)'
    : 'Head of the Department of Publications (Role: Librarian / Administrator)';
  const signerTitle = options.isLibraryDirector
    ? 'Director of the University Library — Institutional Scopus Account Administrator (Director de Biblioteca)'
    : 'Head of the Department of Publications (Jefe del Departamento de Publicaciones)';
  return { signerCapacity, signerName, signerTitle, signerEmail };
}

function buildInstitutionalBatchCoverLetterEn(
  items: AfidRecoveryItem[],
  signer: BatchClaimSignerInfo,
): string {
  const total = items.length;
  const caracasCount = items.filter(
    (r) => r.issueCategory === 'HOMONIMIA_USB_VENEZUELA',
  ).length;
  const temporalCount = Math.max(0, total - caracasCount);
  const bqCount = items.filter((r) => r.campus !== 'Cúcuta').length;
  const cucCount = items.filter((r) => r.campus === 'Cúcuta').length;
  const totalCitations = items.reduce((s, r) => s + (r.citations || 0), 0);
  const { signerCapacity, signerName, signerTitle, signerEmail } = signer;

  return [
    `Subject: Institutional Batch Affiliation Correction (${total} Scopus Records) & Homonym Disambiguation Rule — Universidad Simón Bolívar, Colombia (AF-ID 60106970 & AF-ID 60112687)`,
    '',
    'Dear Elsevier Scopus Content Support & Affiliation Disambiguation Engineering Team,',
    '',
    `I am writing in my official capacity as ${signerCapacity} at Universidad Simón Bolívar, Colombia, to submit an institutional batch affiliation correction request and a permanent homonym disambiguation request.`,
    '',
    '1. OFFICIAL SCOPUS INSTITUTIONAL PROFILES (COLOMBIA vs. VENEZUELA HOMONYM):',
    '   - Official Profile 1 (Main Campus): AF-ID 60106970 — Universidad Simón Bolívar, Barranquilla, Colombia',
    '   - Official Profile 2 (Cúcuta Campus): AF-ID 60112687 — Universidad Simón Bolívar, Cúcuta, Colombia',
    '   - Distinct Foreign Homonym (NOT our institution): AF-ID 60026438 — Universidad Simón Bolívar, Caracas, Venezuela',
    '',
    `2. PART A — BATCH AFFILIATION RE-LINKING REQUEST (${total} VERIFIED PUBLICATIONS · ${totalCitations} CITATIONS):`,
    `Please find attached the structured Excel file ("Elsevier_Scopus_Batch_Affiliation_Correction_Unisimon_Colombia.xlsx") detailing ${total} Scopus-indexed publications authored by our faculty whose published PDFs and publisher XML explicitly state Colombia ("Barranquilla, Colombia", "Cúcuta, Colombia", "Carrera 59", or official institutional emails "@unisimon.edu.co"), yet are currently unlinked from our official Colombian AF-IDs:`,
    `   - ${caracasCount} publications erroneously routed by Scopus's automated homonym parser to AF-ID 60026438 (Universidad Simón Bolívar, Caracas, Venezuela) despite printing "Colombia" on the published article.`,
    `   - ${temporalCount} publications assigned to temporary/unlinked affiliation variants in Colombia instead of our canonical profiles.`,
    `   - Target breakdown: ${bqCount} records to link to AF-ID 60106970 (Barranquilla, Colombia) and ${cucCount} records to link to AF-ID 60112687 (Cúcuta, Colombia).`,
    '',
    'Under Scopus\'s official "as published" affiliation policy, each row in Sheet 1 of the attached workbook provides the exact Scopus EID, DOI, Scopus Author ID (AU-ID), literal printed affiliation string from the published article, current erroneous AF-ID, and target official AF-ID (60106970 or 60112687).',
    '',
    '3. PART B — REQUEST FOR PERMANENT AUTOMATED DISAMBIGUATION RULE (SCOPUS CONTENT ENGINEERING):',
    'Because "Universidad Simón Bolívar" exists in both Colombia and Venezuela, Scopus\'s automated ingestion parser frequently overwrites the country to "Venezuela" (AF-ID 60026438) even when the publisher XML/PDF explicitly contains Colombian geographic markers or our Colombian institutional domain. We respectfully request escalating Sheet 2 of the attached workbook to your Affiliation Disambiguation Engineering team so that any affiliation string containing "Simón Bolívar" / "Simon Bolivar" / "Unisimón" combined with:',
    '   - Positive Barranquilla tokens ("Barranquilla", "Atlántico", "Carrera 59", "Carrera 54", "080002", "080005", "Macondolab", "Centro de Investigaciones en Ciencias de la Vida") -> routes strictly to AF-ID 60106970 (Barranquilla, Colombia).',
    '   - Positive Cúcuta tokens ("Cúcuta", "Cucuta", "Norte de Santander", "Avenida 3") -> routes strictly to AF-ID 60112687 (Cúcuta, Colombia).',
    '   - Institutional email domains ("@unisimon.edu.co", "@unisimonbolivar.edu.co") -> never routes to AF-ID 60026438 (Caracas, Venezuela).',
    '',
    'Please let us know if any additional verification or sample PDFs are required. Thank you very much for your assistance in ensuring accurate institutional attribution in Scopus.',
    '',
    'Sincerely,',
    '',
    signerName,
    signerTitle,
    'Universidad Simón Bolívar — Barranquilla & Cúcuta, Colombia',
    `Official Email: ${signerEmail}`,
    'Official Institutional Profiles: AF-ID 60106970 (Barranquilla) | AF-ID 60112687 (Cúcuta)',
  ].join('\n');
}

function classifyAfidForensicCase(item: AfidRecoveryItem): AfidForensicDiagnosis {
  const rawText = getAfidLiteralEvidence(item);
  const normRaw = normalizeSearch(rawText);
  const normDoi = String(item.scopus_doi || '').toLowerCase();
  const isEcohumanism6358 =
    normDoi.includes('10.62754/joe.v4i1.6358') ||
    item.id === 'afid-apc-2025-007';
  const isMacondolabCase =
    normDoi.includes('10.1155/er/3189967') || normRaw.includes('macondolab');
  const needsProfileWizard = Boolean(
    item.profileHealth && item.profileHealth !== 'UNISIMON_OK',
  );

  if (item.issueCategory === 'HOMONIMIA_USB_VENEZUELA') {
    return {
      code: 'HOMONIMIA_PARSER_SCOPUS',
      badgeLabel: 'Aprobación Directa · PDF dice Colombia',
      tone: 'success',
      title:
        'Error del parser automático de Scopus (el PDF publicado sí dice Colombia)',
      guidanceForFernando: isEcohumanism6358
        ? 'Aunque la API interna de Scopus muestra "Venezuela", se verificó en el PDF original publicado (pág. 4593) que las notas al pie ¹ (Raúl Prada Núñez, r_prada@unisimon.edu.co) y ² (Mariana Peñaloza, mariana.penaloza@unisimon.edu.co) imprimen explícitamente "Universidad Simón Bolívar, Colombia" (AF-ID 60112687 Cúcuta). No requiere pedir corrección a la revista: basta adjuntar el PDF en elsevier.support/scopus/contact (Document Correction, ~21 días hábiles).'
        : 'Aunque la API interna de Scopus muestra "Venezuela", se verificó que la Página 1 del PDF original sí imprime "Colombia" y correo institucional @unisimon.edu.co; fue el parser automático de Scopus el que sobreescribió internamente "Venezuela" al enlazar por homonimia con USB Caracas (60026438). No requiere pedir corrección a la revista: basta que el autor adjunte el PDF en elsevier.support/scopus/contact (Document Correction, ~21 días hábiles).',
      needsPublisherXmlFix: false,
      needsProfileWizard,
    };
  }

  if (isMacondolabCase) {
    return {
      code: 'MACONDOLAB_CORREO_UNISIMON',
      badgeLabel: 'Centro Macondolab + @unisimon.edu.co en Pág. 1',
      tone: 'warning',
      title:
        'Omitió nombre de Universidad en superíndice 4, pero incluye @unisimon.edu.co en correspondencia',
      guidanceForFernando:
        'En la Página 1 del PDF de Wiley el superíndice 4 dice "Center for Business Growth—Macondolab, Barranquilla, Colombia" (AF-ID temporal 133421111), pero justo debajo la línea de correspondencia imprime juan.rivera@unisimon.edu.co. Sin requerir Corrigendum editorial, la plantilla en inglés ya cita ambas líneas de la Página 1 para enlazar el documento y fusionar el AF-ID temporal al AF-ID 60106970.',
      needsPublisherXmlFix: false,
      needsProfileWizard,
    };
  }

  return {
    code: 'AFID_TEMPORAL_COLOMBIA',
    badgeLabel: 'Aprobación Directa · Variante en Colombia',
    tone: 'success',
    title: 'Variante ortográfica o en inglés en Colombia (AF-ID temporal)',
    guidanceForFernando:
      'El PDF publicado ya ubica a la institución en Colombia y solo creó un AF-ID temporal no canónico por variante ortográfica o traducción al inglés. Procede aprobación directa en ~21 días hábiles en elsevier.support/scopus/contact (Document Correction) adjuntando el PDF publicado.',
    needsPublisherXmlFix: false,
    needsProfileWizard,
  };
}

function buildElsevierSupportTemplate(
  item: AfidRecoveryItem,
  siblingItems?: AfidRecoveryItem[],
): string {
  const effectiveItems =
    siblingItems && siblingItems.length > 1 ? siblingItems.slice(0, 9) : [item];
  const isConsolidated = effectiveItems.length > 1;
  const primaryCity = item.campus === 'Cúcuta' ? 'Cúcuta' : 'Barranquilla';
  const targetAfid =
    item.target_afid || (item.campus === 'Cúcuta' ? '60112687' : '60106970');

  const analyzed = effectiveItems.map((it) => ({
    item: it,
    diag: classifyAfidForensicCase(it),
    normDoi: String(it.scopus_doi || '').toLowerCase(),
  }));

  const hasHomonimiaParser = analyzed.some(
    (x) => x.diag.code === 'HOMONIMIA_PARSER_SCOPUS',
  );
  const hasEcohumanism6358 = analyzed.some(
    (x) =>
      x.normDoi.includes('10.62754/joe.v4i1.6358') ||
      x.item.id === 'afid-apc-2025-007',
  );
  const hasMacondolab = analyzed.some(
    (x) => x.diag.code === 'MACONDOLAB_CORREO_UNISIMON',
  );
  const hasTemporalVariant = analyzed.some(
    (x) => x.diag.code === 'AFID_TEMPORAL_COLOMBIA',
  );

  const clarificationBlocks: string[] = [];

  if (hasHomonimiaParser) {
    const emailHint = item.author_email || '@unisimon.edu.co';
    const homonimiaLines = [
      'Published PDF Evidence ("As Published" Policy — Colombia, NOT Venezuela):',
      `As shown on Page 1 of the attached official published PDF (and institutional email ${emailHint}), the printed affiliation explicitly states 'Colombia' (Universidad Simón Bolívar, ${primaryCity}, Colombia), NOT 'Venezuela'. Scopus's automated affiliation parser erroneously overwrote the country field as 'Venezuela' due to homonymy with Universidad Simón Bolívar in Caracas (AF-ID 60026438). Under Scopus's 'as published' policy, please link ${isConsolidated ? 'these publications' : 'this publication'} to AF-ID ${targetAfid} (Universidad Simón Bolívar, ${primaryCity}, Colombia).`,
    ];
    if (hasEcohumanism6358) {
      homonimiaLines.push(
        "Specifically, Footnotes 1 (r_prada@unisimon.edu.co) and 2 (mariana.penaloza@unisimon.edu.co) at the bottom of Page 4593 of the attached PDF explicitly state 'Universidad Simón Bolívar, Colombia' (Cúcuta campus, AF-ID 60112687).",
      );
    }
    clarificationBlocks.push(homonimiaLines.join('\n'));
  }

  if (hasMacondolab) {
    clarificationBlocks.push(
      [
        'Published PDF Evidence (Macondolab Center & Institutional Email on Page 1):',
        "Specifically, on Page 1 of the attached Wiley PDF, Affiliation 4 lists 'College of Business and Administration, Center for Business Growth—Macondolab, Barranquilla, Colombia' (temporary AF-ID 133421111) and the Correspondence line immediately below prints the official institutional email juan.rivera@unisimon.edu.co, confirming that Macondolab is the official innovation center of Universidad Simón Bolívar (AF-ID 60106970, Barranquilla, Colombia).",
      ].join('\n'),
    );
  }

  if (hasTemporalVariant) {
    clarificationBlocks.push(
      [
        'Institutional Name Variant Clarification:',
        `As shown on Page 1 of the attached published PDF, the printed affiliation in Colombia corresponds to a spelling or English name variant of Universidad Simón Bolívar (${primaryCity}, Colombia), which generated a temporary non-canonical affiliation ID instead of our official institutional profile AF-ID ${targetAfid}.`,
      ].join('\n'),
    );
  }

  if (isConsolidated) {
    const articlesBlock = effectiveItems
      .map((art, idx) => {
        const artCity = art.campus === 'Cúcuta' ? 'Cúcuta' : 'Barranquilla';
        const artTargetAfid =
          art.target_afid ||
          (art.campus === 'Cúcuta' ? '60112687' : '60106970');
        const artAudit = art.scopus_afid_audit || {};
        const artAuId = getAfidItemAuId(art) || 'N/A';
        const artLiteral =
          getAfidLiteralEvidence(art) ||
          `Universidad Simón Bolívar, ${artCity}, Colombia`;

        return [
          `${idx + 1}. Title: ${art.title}`,
          `   - Journal: ${art.journal || 'N/A'} (${art.year})`,
          `   - EID: ${art.scopus_eid || 'N/A'}`,
          `   - DOI: ${art.scopus_doi || 'N/A'}`,
          `   - Scopus Author ID (AU-ID): ${artAuId}`,
          `   - Currently Indexed Affiliation in Scopus: ${artAudit.articleIndexedAffiliation || 'Unlinked / Temporary AF-ID'}`,
          `   - Literal Affiliation Printed on Published Article: "${artLiteral}"`,
          `   - Target Official AF-ID: ${artTargetAfid} (Universidad Simón Bolívar, ${artCity}, Colombia)`,
        ].join('\n');
      })
      .join('\n\n');

    return [
      `Subject: Document Correction — Affiliation Link to AF-ID ${targetAfid} (Universidad Simón Bolívar, Colombia) [${effectiveItems.length} Articles]`,
      '',
      'Dear Elsevier Scopus Support Team,',
      '',
      `I am writing as an author (Role: Author / Contact Reason: Document Correction) to request linking the following ${effectiveItems.length} Scopus-indexed publications to the official institutional profile of Universidad Simón Bolívar (${primaryCity}, Colombia, AF-ID ${targetAfid}):`,
      '',
      articlesBlock,
      '',
      clarificationBlocks.join('\n\n'),
      '',
      'I have attached the official published PDF files of the articles as direct documentary evidence. Thank you very much for updating the institutional affiliation link.',
      '',
      'Sincerely,',
      item.author_name,
      `Universidad Simón Bolívar (${primaryCity}, Colombia)`,
    ].join('\n');
  }

  const audit = item.scopus_afid_audit || {};
  const auId = getAfidItemAuId(item) || 'N/A';
  const literalText =
    getAfidLiteralEvidence(item) ||
    `Universidad Simón Bolívar, ${primaryCity}, Colombia`;

  return [
    `Subject: Document Correction — Affiliation Link to AF-ID ${targetAfid} (Universidad Simón Bolívar, ${primaryCity}, Colombia) — EID ${item.scopus_eid || 'N/A'}`,
    '',
    'Dear Elsevier Scopus Support Team,',
    '',
    `I am writing as an author (Role: Author / Contact Reason: Document Correction) to request linking the following Scopus-indexed publication to the official institutional profile of Universidad Simón Bolívar (${primaryCity}, Colombia, AF-ID ${targetAfid}):`,
    '',
    `- Title: ${item.title}`,
    `- Journal: ${item.journal || 'N/A'} (${item.year})`,
    `- EID: ${item.scopus_eid || 'N/A'}`,
    `- DOI: ${item.scopus_doi || 'N/A'}`,
    `- Author Name: ${item.author_name}`,
    `- Scopus Author ID (AU-ID): ${auId}`,
    `- Currently Indexed Affiliation in Scopus: ${audit.articleIndexedAffiliation || 'Unlinked / Temporary AF-ID'}`,
    `- Literal Affiliation Printed on Published Article: "${literalText}"`,
    `- Target Official Affiliation: Universidad Simón Bolívar, ${primaryCity}, Colombia (AF-ID ${targetAfid})`,
    '',
    clarificationBlocks.join('\n\n'),
    '',
    'I have attached the official published PDF of the article as direct documentary evidence. Thank you very much for updating the institutional affiliation link.',
    '',
    'Sincerely,',
    item.author_name,
    `Universidad Simón Bolívar (${primaryCity}, Colombia)`,
  ].join('\n');
}

function buildAuthorAfidNotice(
  item: AfidRecoveryItem,
  siblingItems?: AfidRecoveryItem[],
): string {
  const effectiveItems =
    siblingItems && siblingItems.length > 1 ? siblingItems.slice(0, 9) : [item];
  const isConsolidated = effectiveItems.length > 1;
  const city = item.campus === 'Cúcuta' ? 'Cúcuta' : 'Barranquilla';
  const targetAfid =
    item.target_afid || (item.campus === 'Cúcuta' ? '60112687' : '60106970');
  const diags = effectiveItems.map((it) => classifyAfidForensicCase(it));
  const anyNeedsWizard = diags.some((d) => d.needsProfileWizard);
  const auId = getAfidItemAuId(item);
  const authorEmailHint = item.author_email || 'su correo @unisimon.edu.co';
  const elsevierTemplate = buildElsevierSupportTemplate(item, effectiveItems);

  const anyHasApc = effectiveItems.some((it) => !isNonApcGeneralScope(it));
  const subjectPrefix = anyHasApc ? 'Acompañamiento APC' : 'Acompañamiento Institucional';
  const subjectLine = isConsolidated
    ? `Asunto: ${subjectPrefix}: vinculación de ${effectiveItems.length} artículos al AF-ID Unisimón en Scopus`
    : `Asunto: ${subjectPrefix}: vinculación de su artículo al AF-ID Unisimón en Scopus (${item.scopus_eid || 'Publicación Scopus'})`;

  const articlesSummary = isConsolidated
    ? effectiveItems
        .map((art, idx) => {
          const artCity = art.campus === 'Cúcuta' ? 'Cúcuta' : 'Barranquilla';
          const artAfid =
            art.target_afid ||
            (art.campus === 'Cúcuta' ? '60112687' : '60106970');
          return [
            `${idx + 1}) Título: ${art.title}`,
            `   - Revista: ${art.journal || 'N/D'} (${art.year})`,
            `   - EID Scopus: ${art.scopus_eid || 'N/D'} · DOI: ${art.scopus_doi || 'N/D'}`,
            `   - AF-ID meta: ${artAfid} (Universidad Simón Bolívar, ${artCity}, Colombia)`,
          ].join('\n');
        })
        .join('\n')
    : [
        `- Título: ${item.title}`,
        `- Revista: ${item.journal || 'N/D'} (${item.year})`,
        `- EID Scopus: ${item.scopus_eid || 'N/D'}${item.scopus_doi ? ` · DOI: ${item.scopus_doi}` : ''}`,
        `- AF-ID meta: ${targetAfid} (Universidad Simón Bolívar, ${city}, Colombia)`,
      ].join('\n');

  const wizardBlock = anyNeedsWizard
    ? [
        '',
        `PASO COMPLEMENTARIO OPCIONAL EN SU PERFIL SCOPUS${auId ? ` (AU-ID ${auId})` : ''}: Si al abrir su perfil de autor en Scopus observa una institución externa como afiliación actual, puede pulsar "Edit profile" (Author Feedback Wizard, ~5 a 7 días hábiles) para fijar "Universidad Simón Bolívar, ${city}, Colombia" y evitar desvíos automáticos en futuros artículos.`,
      ]
    : [];

  const coordMember = PUBLICACIONES_TEAM_MASTER.find(
    (m) => m.active && m.appRole === 'coord_proyectos',
  );
  const coordSignatureName = coordMember?.shortName || 'Coordinación de Proyectos';

  return [
    subjectLine,
    '',
    `Estimado(a) investigador(a) ${item.author_name}:`,
    '',
    `Reciba un cordial saludo desde el Departamento de Publicaciones. ${anyHasApc ? 'En el seguimiento a las publicaciones apoyadas con recursos institucionales de APC' : 'En el monitoreo institucional de visibilidad científica en Scopus'}, verificamos que ${isConsolidated ? `sus siguientes ${effectiveItems.length} artículos ya están indexados en Scopus y cuentan con respaldo válido de Colombia en sus PDF originales, por lo que pueden vincularse directamente en un solo trámite` : 'su artículo ya está indexado en Scopus y su PDF original respalda correctamente la vinculación con Colombia, por lo que puede asociarse directamente'} al perfil institucional de la Universidad Simón Bolívar (no requiere solicitar ningún cambio a la revista):`,
    '',
    articlesSummary,
    '',
    `PASO A PASO RÁPIDO EN EL FORMULARIO OFICIAL (${ELSEVIER_SCOPUS_CONTACT_URL}):`,
    `1) Ingresar a ${ELSEVIER_SCOPUS_CONTACT_URL}`,
    `2) En "Your Role", seleccionar "Author" e ingresar su correo institucional (${authorEmailHint}).`,
    '3) En "Contact Reason", seleccionar "Document Correction".',
    '4) En "Subject" y "Your question", copiar y pegar literalmente el bloque en inglés incluido más abajo.',
    `5) En "Attachments", adjuntar ${isConsolidated ? 'los PDF originales publicados de los artículos (descargables desde cada enlace DOI)' : 'el PDF original publicado del artículo (descargable desde el enlace DOI)'} y pulsar "Send".`,
    '6) Responder a este correo compartiéndonos el número de ticket asignado por Elsevier (tiempo oficial de respuesta de Scopus: ~21 días hábiles).',
    ...wizardBlock,
    '',
    `Guía visual en SIGED: ${SIGED_HELP_FLOWS_URL}`,
    '',
    'Cordialmente,',
    `${coordSignatureName} — Coordinación de Proyectos de Publicaciones · Departamento de Publicaciones — Universidad Simón Bolívar`,
    '',
    '------------------------------------------------------------------------',
    `BLOQUE EN INGLÉS PARA COPIAR Y PEGAR EN ${ELSEVIER_SCOPUS_CONTACT_URL}`,
    '------------------------------------------------------------------------',
    elsevierTemplate,
  ].join('\n');
}

function buildAuthorMailtoHref(
  item: AfidRecoveryItem,
  fullSpanishNotice: string,
): string {
  const cleanEmail = String(item.author_email || '')
    .trim()
    .replace(/[^\w.+@-]/g, '');
  const lines = fullSpanishNotice.split('\n');
  const subject = (lines[0] || '').replace(/^Asunto:\s*/i, '').trim();
  const rawBody = lines.slice(1).join('\n').replace(/^\n+/, '');

  const maxEncodedBodyLength = 1550;
  let safeBody = rawBody;
  if (encodeURIComponent(safeBody).length > maxEncodedBodyLength) {
    const suffix =
      '\n\n[Pegue aquí el bloque técnico completo copiado con el botón "Copiar guía completa al autor (ES)" en SIGED Unisimón]';
    let cut = Math.min(safeBody.length, 950);
    while (
      cut > 200 &&
      encodeURIComponent(safeBody.slice(0, cut) + suffix).length >
        maxEncodedBodyLength
    ) {
      cut -= 80;
    }
    const breakIdx = safeBody.lastIndexOf('\n', cut);
    const sliceEnd = breakIdx > 200 ? breakIdx : cut;
    safeBody = `${safeBody.slice(0, sliceEnd).trimEnd()}${suffix}`;
  }

  return `mailto:${cleanEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(safeBody)}`;
}

/* ─── Contextual Guides: Elsevier Scopus Support SLAs & Coverage Rules ───── */

function ElsevierAfidSlaGuide({ compact = false }: { compact?: boolean }) {
  return (
    <section
      aria-label="Tiempos y canales oficiales de Elsevier Scopus Support"
      className="bg-surface-muted/50 border border-border rounded-xl p-3.5 space-y-2.5 min-w-0 tabular-nums"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <Clock className="size-4 text-info shrink-0" aria-hidden="true" />
          <span className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle break-words">
            Tiempos y Canales Oficiales de Elsevier Scopus Support (Oct 2025 / Guía Junio 2026)
          </span>
        </div>
        <Link
          href="/ayuda?tab=metodologia"
          className="text-xs font-semibold text-info hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
        >
          Ver Guía Metodológica Scopus 2026
        </Link>
      </div>

      <div
        className={
          compact
            ? 'grid grid-cols-1 gap-2 min-w-0'
            : 'grid grid-cols-1 md:grid-cols-3 gap-2.5 min-w-0'
        }
      >
        <div className="rounded-lg border border-border bg-surface p-2.5 space-y-1 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
              Filiación AF-ID en Documento
            </span>
            <Badge tone="info" size="sm" className="font-mono tabular-nums">
              ~21 días hábiles
            </Badge>
          </div>
          <p className="text-xs text-fg-muted leading-relaxed break-words">
            <strong className="text-fg">
              Corrección de filiación <span className="font-mono">AF-ID</span> en
              documento publicado
            </strong>{' '}
            (<em>&ldquo;Document Correction&rdquo;</em> en{' '}
            <a
              href={ELSEVIER_SCOPUS_CONTACT_URL}
              target="_blank"
              rel="noreferrer"
              className="font-mono text-info hover:underline"
            >
              elsevier.support/scopus/contact
            </a>
            ): SLA oficial Elsevier{' '}
            <strong className="font-mono text-fg">~21 días hábiles</strong>{' '}
            (permite agrupar hasta{' '}
            <span className="font-mono font-semibold text-fg">&lt;10</span>{' '}
            artículos del mismo autor sin extender el SLA).
          </p>
        </div>

        <div className="rounded-lg border border-border bg-surface p-2.5 space-y-1 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
              Perfil de Autor AU-ID (AFW)
            </span>
            <Badge tone="primary" size="sm" className="font-mono tabular-nums">
              ~5 a 7 días hábiles
            </Badge>
          </div>
          <p className="text-xs text-fg-muted leading-relaxed break-words">
            <strong className="text-fg">
              Corrección/unificación de perfil{' '}
              <span className="font-mono">AU-ID</span> desviado
            </strong>{' '}
            (<em>Scopus Author Feedback Wizard — AFW</em>):{' '}
            <strong className="font-mono text-fg">~5 a 7 días hábiles</strong> +
            sincronización mensual con{' '}
            <span className="font-mono font-semibold text-fg">ORCID</span>.
          </p>
        </div>

        <div className="rounded-lg border border-border bg-surface p-2.5 space-y-1 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
              Variantes Institucionales
            </span>
            <Badge tone="neutral" size="sm" className="font-mono tabular-nums">
              Canal IPW
            </Badge>
          </div>
          <p className="text-xs text-fg-muted leading-relaxed break-words">
            <strong className="text-fg">
              Variantes institucionales recurrentes:
            </strong>{' '}
            gestión institucional vía{' '}
            <strong className="text-fg">
              Institution Profile Wizard (<span className="font-mono">IPW</span>)
            </strong>{' '}
            sobre{' '}
            <span className="font-mono font-semibold text-primary">
              AF-ID 60106970
            </span>{' '}
            (Barranquilla) y{' '}
            <span className="font-mono font-semibold text-primary">60112687</span>{' '}
            (Cúcuta).
          </p>
        </div>
      </div>
    </section>
  );
}

function ElsevierWatchlistAdmissibilityGuide({
  compact = false,
}: {
  compact?: boolean;
}) {
  return (
    <section
      aria-label="Criterios oficiales de admisibilidad de Elsevier antes de radicar reclamo"
      className="bg-surface-muted/50 border border-border rounded-xl p-3.5 space-y-2.5 min-w-0 tabular-nums"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <ShieldCheck className="size-4 text-info shrink-0" aria-hidden="true" />
          <span className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle break-words">
            Criterios Oficiales de Admisibilidad de Elsevier antes de Radicar Reclamo (Scopus Coverage Guide 2026)
          </span>
        </div>
        <Link
          href="/ayuda?tab=metodologia"
          className="text-xs font-semibold text-info hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
        >
          Ver Guía Metodológica Scopus 2026
        </Link>
      </div>

      <div
        className={
          compact
            ? 'grid grid-cols-1 gap-2 min-w-0'
            : 'grid grid-cols-1 lg:grid-cols-2 gap-2.5 min-w-0'
        }
      >
        <div className="rounded-lg border border-border bg-surface p-2.5 space-y-1 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
              1. Ventana Mínima de Ingesta (4 Semanas)
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone="info" size="sm" className="font-mono tabular-nums">
                Mín. 4 semanas
              </Badge>
              <Badge tone="primary" size="sm" className="font-mono tabular-nums">
                SLA ~17 días hábiles
              </Badge>
            </div>
          </div>
          <p className="text-xs text-fg-muted leading-relaxed break-words">
            <strong className="text-fg">
              Ventana mínima de ingesta (
              <span className="font-mono">4 semanas</span>):
            </strong>{' '}
            En revistas activas con entrega electrónica XML (
            <span className="font-mono text-fg">e-Feeds</span>,{' '}
            <span className="font-mono text-fg">&gt;95 %</span>), Scopus indexa en
            promedio en <strong className="font-mono text-fg">2–3 semanas</strong>{' '}
            (<span className="font-mono text-fg">~4 días</span> si la editorial
            envía <em>Article-in-Press</em> FTP;{' '}
            <span className="font-mono text-fg">4–5 semanas</span> en entregas
            físicas). Elsevier exige{' '}
            <strong className="text-fg">
              esperar mínimo <span className="font-mono">4 semanas</span> desde la
              publicación online
            </strong>{' '}
            antes de abrir ticket por{' '}
            <em>&ldquo;Some of my documents are missing&rdquo;</em> (SLA oficial:{' '}
            <strong className="font-mono text-fg">~17 días hábiles</strong>).
          </p>
        </div>

        <div className="rounded-lg border border-border bg-surface p-2.5 space-y-1 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
              2. Reevaluación CSAB y Descontinuación
            </span>
            <Badge tone="warning" size="sm" className="font-mono">
              CSAB / Out of scope
            </Badge>
          </div>
          <p className="text-xs text-fg-muted leading-relaxed break-words">
            <strong className="text-fg">
              Efecto de Reevaluación CSAB y Descontinuación:
            </strong>{' '}
            Durante una reevaluación del CSAB por <em>Outlier Performance</em> o
            ética, Scopus{' '}
            <strong className="text-fg">
              suspende temporalmente el flujo de indexación
            </strong>
            ; si la revista fue descontinuada, los artículos previos al corte se
            conservan, pero cualquier pago/publicación posterior al corte o en
            tipologías excluidas (<em>Preprints</em>, <em>Book reviews</em>,{' '}
            <em>Meeting abstracts</em>) es cerrado por Elsevier como{' '}
            <strong className="text-danger">
              fuera de alcance (<em>Out of scope</em>)
            </strong>
            .
          </p>
        </div>
      </div>
    </section>
  );
}

function AuditoriaUrlTabSync({
  onTabChange,
}: {
  onTabChange: Dispatch<SetStateAction<AuditTabKey>>;
}) {
  const sp = useSearchParams();
  const urlTab = sp.get('tab');

  useEffect(() => {
    if (urlTab && (ALLOWED_TABS as readonly string[]).includes(urlTab)) {
      const nextTab = urlTab as AuditTabKey;
      const timer = window.setTimeout(() => {
        onTabChange((prev) => (prev === nextTab ? prev : nextTab));
      }, 0);
      return () => window.clearTimeout(timer);
    }
  }, [urlTab, onTabChange]);

  return null;
}

/* ─── Page Component ─────────────────────────────────────────────────────── */

export default function AuditoriaRetornoPage() {
  const { profile } = useAuth();
  const [activeTab, setActiveTab] = useState<AuditTabKey>(() =>
    readInitialUrlParam<AuditTabKey>('tab', 'resumen', ALLOWED_TABS),
  );
  const [facultyFilter, setFacultyFilter] = useState<string>(() =>
    readInitialUrlParam<string>('facultad', 'all'),
  );
  const [selectedYears, setSelectedYears] = useState<string[]>(() =>
    parseInitialVigenciaYears('year'),
  );

  // AF-ID tab filters & sheet state
  const [afidScopeFilter, setAfidScopeFilter] =
    useState<AfidOriginScopeFilter>('TODOS_ALCANCES');
  const [afidFilter, setAfidFilter] = useState<AfidFilterKey>('ACTIVOS');
  const [afidCampusFilter, setAfidCampusFilter] = useState<string>('all');
  const [batchKitOpen, setBatchKitOpen] = useState<boolean>(false);
  const [exportingBatchElsevier, setExportingBatchElsevier] =
    useState<boolean>(false);
  const [selectedAfidId, setSelectedAfidId] = useState<string | null>(null);
  const [draftAfidStatus, setDraftAfidStatus] = useState<string>('DETECTADO_SIN_AFID');
  const [draftAfidTicket, setDraftAfidTicket] = useState<string>('');
  const [draftAfidNotes, setDraftAfidNotes] = useState<string>('');
  const [savingAfid, setSavingAfid] = useState(false);
  const [verifyingLiveAfid, setVerifyingLiveAfid] = useState(false);
  const [liveVerifyBanner, setLiveVerifyBanner] = useState<{
    verified: boolean;
    message: string;
  } | null>(null);
  const [consolidateAuthorCases, setConsolidateAuthorCases] =
    useState<boolean>(true);
  const [templatePreviewTab, setTemplatePreviewTab] =
    useState<AfidTemplatePreviewTab>('autor_es');

  // Watchlist APC tab filters & sheet state
  const [watchViewMode, setWatchViewMode] = useState<WatchViewMode>('articulos');
  const [watchFilter, setWatchFilter] = useState<WatchFilterKey>('TODAS');
  const [watchJournalKey, setWatchJournalKey] = useState<string>('all');
  const [selectedWatchId, setSelectedWatchId] = useState<string | null>(null);
  const [draftWatchStatus, setDraftWatchStatus] = useState<string>('SIN_GESTION');
  const [draftWatchDoi, setDraftWatchDoi] = useState<string>('');
  const [draftWatchNotes, setDraftWatchNotes] = useState<string>('');
  const [savingWatch, setSavingWatch] = useState(false);

  // Master data state
  const [data, setData] = useState<AuditoriaRetornoApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [exportingIntegral, setExportingIntegral] = useState(false);
  const [syncingDimensionsAudit, setSyncingDimensionsAudit] = useState(false);
  const [runningVigiaNow, setRunningVigiaNow] = useState(false);
  const [huntingGlobalAfidLeaks, setHuntingGlobalAfidLeaks] = useState(false);
  const [sendingWatchReminderId, setSendingWatchReminderId] = useState<
    string | null
  >(null);

  const isLibraryDirectorProfile = isLibraryScopusDirectorRole(profile?.role);
  const isTwoTabZeroPriceProfile = isZeroPriceTwoTabAuditor(profile?.role);
  const canRoleManageAfidTickets = canManageScopusAfidTickets(profile?.role);
  const scopedCacheKey = `${CACHE_KEY}:${profile?.role || 'staff'}:${profile?.id || profile?.email || 'anon'}`;

  const loadAuditData = useCallback(async (forceRefresh = false) => {
    if (forceRefresh) {
      setRefreshing(true);
    } else {
      const cached = readInstantClientCache<AuditoriaRetornoApiResponse>(scopedCacheKey);
      if (cached && cached.globalSummary) {
        setData(cached);
        setLoading(false);
      } else {
        setLoading(true);
      }
    }

    try {
      const url = `/api/auditoria-retorno${forceRefresh ? '?refresh=1' : ''}`;
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        const msg =
          errBody?.error ||
          `No fue posible consultar el módulo de Auditoría y Retorno (HTTP ${res.status}).`;
        setLoadError(msg);
        if (forceRefresh) toast.error(msg);
        return;
      }

      const json = (await res.json()) as AuditoriaRetornoApiResponse;
      writeInstantClientCache(scopedCacheKey, json);
      setData(json);
      setLoadError(null);
    } catch {
      const msg = 'Error de conexión al sincronizar el portafolio de Auditoría y Retorno.';
      setLoadError(msg);
      if (forceRefresh) toast.error(msg);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [scopedCacheKey]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadAuditData(false);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadAuditData]);

  /* ─── Derived Datasets & Single-Pass Aggregations ──────────────────────── */

  const canEdit = Boolean(data?.canEdit);
  const canEditAfid = profile?.role
    ? canRoleManageAfidTickets && Boolean(data?.canEditAfid ?? true)
    : Boolean(data?.canEditAfid ?? data?.canEdit);
  const canEditWatchlist = profile?.role
    ? canRoleManageAfidTickets && Boolean(data?.canEditWatchlist ?? true)
    : Boolean(data?.canEditWatchlist ?? data?.canEdit);
  const isMarioTwoTab =
    isTwoTabZeroPriceProfile || Boolean(data?.marioTwoTabMode);
  const hidePrices =
    isMarioTwoTab ||
    Boolean(data?.hidePrices) ||
    !canViewProfessorFinancialInvestment(profile?.role);
  const effectiveTab: AuditTabKey = isMarioTwoTab
    ? activeTab === 'apc-watchlist'
      ? 'apc-watchlist'
      : 'afid'
    : activeTab;
  const vigenciaResetToken = serializeVigenciaYears(selectedYears, 'ALL');

  useEffect(() => {
    syncParamsToUrl(
      {
        tab: effectiveTab,
        facultad: facultyFilter,
        year: serializeVigenciaYears(selectedYears, 'ALL'),
      },
      {
        tab: isMarioTwoTab ? '' : 'resumen',
        facultad: 'all',
        year: 'ALL',
      },
    );
  }, [effectiveTab, isMarioTwoTab, facultyFilter, selectedYears]);

  const handleManualRefresh = async () => {
    await loadAuditData(true);
    toast.success('Portafolio de Auditoría y Retorno actualizado.');
  };

  const handleSyncDimensionsAudit = async () => {
    try {
      setSyncingDimensionsAudit(true);
      const res = await fetch('/api/auditoria-retorno', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync_dimensions_audit' }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        result?: {
          apcMatchedInDimensions?: number;
          translationsMatchedInDimensions?: number;
        };
        error?: string;
      };
      if (!res.ok || !json.ok) {
        throw new Error(
          json.error || 'No se pudo completar el cruce con Dimensions AI.',
        );
      }
      const apcFound = Number(json.result?.apcMatchedInDimensions || 0);
      const transFound = Number(json.result?.translationsMatchedInDimensions || 0);
      toast.success(
        `Dimensions AI: ${apcFound} artículo${apcFound === 1 ? '' : 's'} APC y ${transFound} manuscrito${transFound === 1 ? '' : 's'} ENAGO detectados publicados con DOI.`,
      );
      await loadAuditData(true);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Error consultando Dimensions AI.';
      toast.error(msg);
    } finally {
      setSyncingDimensionsAudit(false);
    }
  };

  const handleRunVigiaNow = async () => {
    try {
      setRunningVigiaNow(true);
      const res = await fetch('/api/auditoria-retorno', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'run_vigia_retorno_now' }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        result?: {
          summary?: {
            apcConsolidatedInScopus?: number;
            apcDetectedWithoutAfid?: number;
            translationsConsolidatedInScopus?: number;
            translationsDetectedWithoutAfid?: number;
            liveDoisVerifiedInElsevier?: number;
          };
        };
        error?: string;
      };
      if (!res.ok || !json.ok) {
        throw new Error(
          json.error || 'No se pudo ejecutar el Vigía Semanal de Retorno.',
        );
      }
      const s = json.result?.summary;
      const apcOk = Number(s?.apcConsolidatedInScopus || 0);
      const transOk = Number(s?.translationsConsolidatedInScopus || 0);
      const noAfid =
        Number(s?.apcDetectedWithoutAfid || 0) +
        Number(s?.translationsDetectedWithoutAfid || 0);
      const doisChecked = Number(s?.liveDoisVerifiedInElsevier || 0);
      toast.success(
        `Vigía Semanal completado (${doisChecked} DOIs verificados en Elsevier): ${apcOk} APC y ${transOk} ENAGO consolidados en Scopus · ${noAfid} nuevos casos sin AF-ID.`,
      );
      await loadAuditData(true);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Error ejecutando el Vigía Semanal de Retorno.';
      toast.error(msg);
    } finally {
      setRunningVigiaNow(false);
    }
  };

  const handleHuntGlobalAfidLeaks = async () => {
    try {
      setHuntingGlobalAfidLeaks(true);
      const res = await fetch('/api/auditoria-retorno', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'hunt_global_afid_leaks' }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        result?: {
          scannedResearchers?: number;
          newLeaksInserted?: number;
          usbCaracasFound?: number;
          temporalAfidFound?: number;
          totalActiveRecoveries?: number;
        };
        error?: string;
      };
      if (!res.ok || !json.ok) {
        throw new Error(
          json.error ||
            'No se pudo completar el barrido global de fugas de filiación AF-ID.',
        );
      }
      const r = json.result;
      const scanned = Number(r?.scannedResearchers || 0);
      const inserted = Number(r?.newLeaksInserted || 0);
      const caracas = Number(r?.usbCaracasFound || 0);
      const temporal = Number(r?.temporalAfidFound || 0);
      if (inserted > 0) {
        toast.success(
          `Cazador Global (${formatInt(scanned)} docentes): ${inserted} nueva${inserted === 1 ? '' : 's'} fuga${inserted === 1 ? '' : 's'} detectada${inserted === 1 ? '' : 's'} (${caracas} USB Caracas · ${temporal} AF-ID temporal).`,
        );
      } else {
        toast.info(
          `Barrido completado sobre ${formatInt(scanned)} docentes: sin nuevas fugas adicionales fuera de los ${formatInt(Number(r?.totalActiveRecoveries || 0))} casos activos.`,
        );
      }
      await loadAuditData(true);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Error ejecutando el Cazador Global de Fugas AF-ID.';
      toast.error(msg);
    } finally {
      setHuntingGlobalAfidLeaks(false);
    }
  };

  const handleSendWatchReminder = useCallback(
    async (item: ApcWatchlistItem) => {
      try {
        setSendingWatchReminderId(item.id);
        const res = await fetch('/api/auditoria-retorno', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'send_return_reminder',
            kind: 'apc',
            recordId: item.id,
          }),
        });
        const json = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          reminderCount?: number;
          lastReminderAt?: string;
          emailStatus?: string;
          mailtoFallbackHref?: string | null;
          error?: string;
        };
        if (!res.ok || !json.ok) {
          throw new Error(
            json.error || 'No fue posible enviar el recordatorio APC al docente.',
          );
        }
        const count = Number(json.reminderCount || 1);
        const msg =
          json.emailStatus === 'sent'
            ? `Recordatorio APC #${count} enviado a campana SIGED y correo institucional de ${item.authorName}.`
            : `Recordatorio APC #${count} enviado a campana SIGED de ${item.authorName}.`;

        if (json.mailtoFallbackHref) {
          const href = json.mailtoFallbackHref;
          toast.success(msg, {
            action: {
              label: 'Abrir correo',
              onClick: () => {
                window.location.href = href;
              },
            },
          });
        } else {
          toast.success(msg);
        }
        await loadAuditData(true);
      } catch (err: unknown) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Error enviando recordatorio APC.';
        toast.error(msg);
      } finally {
        setSendingWatchReminderId(null);
      }
    },
    [loadAuditData],
  );

  const vigenciaItems = useMemo(() => {
    if (!data) return [];

    const historicalArticles = data.historicalDiscontinued?.articles ?? [];

    const hasGlobalLe2019 =
      (data.apcAnnualSummary ?? []).some(
        (r) => r.year > 0 && r.year <= 2019 && r.executedCount > 0,
      ) ||
      data.translationAuditItems.some((t) => t.year > 0 && t.year <= 2019) ||
      data.afidRecoveries.some((r) => r.year > 0 && r.year <= 2019) ||
      data.apcWatchlist.some((w) => w.year > 0 && w.year <= 2019) ||
      historicalArticles.some((a) => a.year > 0 && a.year <= 2019);

    const counts = new Map<number, number>();
    let totalCount = 0;

    if (effectiveTab === 'resumen') {
      if (data.apcAnnualSummary) {
        for (const row of data.apcAnnualSummary) {
          if (row.executedCount > 0) {
            totalCount += row.executedCount;
            if (row.year > 0) {
              counts.set(
                row.year,
                (counts.get(row.year) ?? 0) + row.executedCount,
              );
            }
          }
        }
      } else {
        totalCount += data.globalSummary.apcExecutedCount;
      }
      for (const t of data.translationAuditItems) {
        totalCount += 1;
        if (t.year > 0) {
          counts.set(t.year, (counts.get(t.year) ?? 0) + 1);
        }
      }
    } else if (effectiveTab === 'afid') {
      for (const r of data.afidRecoveries) {
        if (!matchesAfidOriginScope(r, afidScopeFilter)) continue;
        totalCount += 1;
        if (r.year > 0) {
          counts.set(r.year, (counts.get(r.year) ?? 0) + 1);
        }
      }
    } else if (effectiveTab === 'apc-watchlist') {
      for (const w of data.apcWatchlist) {
        totalCount += 1;
        if (w.year > 0) {
          counts.set(w.year, (counts.get(w.year) ?? 0) + 1);
        }
      }
    } else if (effectiveTab === 'historico-descontinuadas') {
      for (const a of historicalArticles) {
        totalCount += 1;
        if (a.year > 0) {
          counts.set(a.year, (counts.get(a.year) ?? 0) + 1);
        }
      }
    } else {
      for (const t of data.translationAuditItems) {
        totalCount += 1;
        if (t.year > 0) {
          counts.set(t.year, (counts.get(t.year) ?? 0) + 1);
        }
      }
    }

    return buildVigenciaItemsFromCounts(counts, totalCount, {
      alwaysIncludeYears: STANDARD_VIGENCIA_YEARS,
      includeLe2019IfZero:
        hasGlobalLe2019 || selectedYears.includes(VIGENCIA_LE_2019),
    });
  }, [data, effectiveTab, selectedYears, afidScopeFilter]);

  const yearScopedAfidRecoveries = useMemo(() => {
    const all = data?.afidRecoveries ?? [];
    if (selectedYears.length === 0) return all;
    return all.filter((r) => matchesVigenciaYear(r.year, selectedYears));
  }, [data, selectedYears]);

  const yearScopedWatchlist = useMemo(() => {
    const all = data?.apcWatchlist ?? [];
    if (selectedYears.length === 0) return all;
    return all.filter((w) => matchesVigenciaYear(w.year, selectedYears));
  }, [data, selectedYears]);

  const yearScopedJournalSummary = useMemo<ApcJournalSummaryItem[]>(() => {
    const baseJournals = data?.apcJournalSummary ?? [];
    if (selectedYears.length === 0) return baseJournals;

    const baseByKey = new Map<string, ApcJournalSummaryItem>();
    for (const j of baseJournals) {
      baseByKey.set(j.key, j);
    }

    const journalGroupMap = new Map<string, ApcJournalSummaryItem>();

    for (const item of yearScopedWatchlist) {
      const ja = item.journalAudit;
      const gKey =
        ja?.sourceId ||
        ja?.officialTitle ||
        String(item.journal || 'Sin revista').trim();
      const baseMeta = baseByKey.get(gKey);
      const st = baseMeta?.status || ja?.status || 'SIN_VERIFICAR';

      let grp = journalGroupMap.get(gKey);
      if (!grp) {
        grp = {
          key: gKey,
          officialTitle:
            baseMeta?.officialTitle ||
            ja?.officialTitle ||
            item.journal ||
            'Sin revista',
          publisher: baseMeta?.publisher ?? ja?.publisher ?? null,
          issns:
            baseMeta?.issns ??
            (Array.isArray(ja?.issns) && ja.issns.length > 0
              ? ja.issns
              : item.issn
                ? [item.issn]
                : []),
          sourceId: baseMeta?.sourceId ?? ja?.sourceId ?? null,
          scopusSourceUrl:
            baseMeta?.scopusSourceUrl ?? ja?.scopusSourceUrl ?? null,
          status: st,
          discontinuedDateLabel:
            baseMeta?.discontinuedDateLabel ?? ja?.discontinuedDateLabel ?? null,
          latestScopusDocDate:
            baseMeta?.latestScopusDocDate ?? ja?.latestScopusDocDate ?? null,
          coverageStartYear:
            baseMeta?.coverageStartYear ?? ja?.coverageStartYear ?? null,
          coverageEndYear:
            baseMeta?.coverageEndYear ?? ja?.coverageEndYear ?? null,
          citeScoreCurrent:
            baseMeta?.citeScoreCurrent ?? ja?.citeScoreCurrent ?? null,
          citeScoreTracker:
            baseMeta?.citeScoreTracker ?? ja?.citeScoreTracker ?? null,
          citeScoreTrackerYear:
            baseMeta?.citeScoreTrackerYear ?? ja?.citeScoreTrackerYear ?? null,
          statusReason: baseMeta?.statusReason ?? ja?.statusReason ?? null,
          hijackAlert: baseMeta?.hijackAlert ?? ja?.hijackAlert ?? null,
          articlesCount: 0,
          paidAfterCutoffCount: 0,
          paidBeforeCutoffCount: 0,
          totalCOP: 0,
          years: [],
          faculties: [],
          forensicBuckets: [],
        };
        journalGroupMap.set(gKey, grp);
      }

      grp.articlesCount += 1;
      if (st === 'DESCONTINUADA_SCOPUS') {
        if (item.paidAfterCutoff) grp.paidAfterCutoffCount += 1;
        else grp.paidBeforeCutoffCount += 1;
      }
      grp.totalCOP += item.paidCOP;
      if (item.year && !grp.years.includes(Number(item.year))) {
        grp.years.push(Number(item.year));
        grp.years.sort((a, b) => a - b);
      }
      if (item.faculty && !grp.faculties.includes(item.faculty)) {
        grp.faculties.push(item.faculty);
      }
      if (
        item.forensicBucket &&
        !grp.forensicBuckets.includes(item.forensicBucket)
      ) {
        grp.forensicBuckets.push(item.forensicBucket);
      }
    }

    const statusOrder: Record<string, number> = {
      DESCONTINUADA_SCOPUS: 1,
      VIGENTE_SCOPUS: 2,
      NO_INDEXADA_SCOPUS: 3,
      CAPITULO_LIBRO: 4,
      SIN_VERIFICAR: 5,
    };

    return Array.from(journalGroupMap.values()).sort((a, b) => {
      if (a.status !== b.status) {
        return (statusOrder[a.status] || 9) - (statusOrder[b.status] || 9);
      }
      if (a.status === 'DESCONTINUADA_SCOPUS') {
        return String(b.latestScopusDocDate || '').localeCompare(
          String(a.latestScopusDocDate || ''),
        );
      }
      return b.totalCOP - a.totalCOP;
    });
  }, [data, selectedYears, yearScopedWatchlist]);

  const yearScopedTranslations = useMemo(() => {
    const all = data?.translationAuditItems ?? [];
    if (selectedYears.length === 0) return all;
    return all.filter((t) => matchesVigenciaYear(t.year, selectedYears));
  }, [data, selectedYears]);

  const effectivePortfolio = useMemo<{
    globalSummary: GlobalSummary | undefined;
    byFaculty: FacultyAuditRow[];
  }>(() => {
    if (!data) {
      return { globalSummary: undefined, byFaculty: [] };
    }
    if (selectedYears.length === 0 || !data.apcAnnualSummary) {
      return {
        globalSummary: data.globalSummary,
        byFaculty: data.byFaculty,
      };
    }

    const facultyBuckets = new Map<string, FacultyAuditRow>();
    for (const fac of OFFICIAL_UNISIMON_FACULTIES) {
      facultyBuckets.set(fac, {
        faculty: fac,
        apcExecutedCount: 0,
        apcExecutedCOP: 0,
        consolidatedApcCount: 0,
        consolidatedApcCOP: 0,
        missingAfidCount: 0,
        missingAfidCOP: 0,
        watchlistCount: 0,
        watchlistCOP: 0,
        discontinuedCOP: 0,
        translationsNominalCount: 0,
        translationsNominalCOP: 0,
        translationsConfirmedCount: 0,
        translationsConfirmedCOP: 0,
        translationsSuggestedCount: 0,
        translationsInTransitCount: 0,
        translationsOverdueCount: 0,
      });
    }

    let apcExecutedCount = 0;
    let apcExecutedCOP = 0;
    let consolidatedApcCount = 0;
    let consolidatedApcCOP = 0;
    let consolidatedApcCitations = 0;

    for (const row of data.apcAnnualSummary) {
      if (!matchesVigenciaYear(row.year, selectedYears)) continue;
      apcExecutedCount += row.executedCount;
      apcExecutedCOP += row.executedCOP;
      consolidatedApcCount += row.consolidatedCount;
      consolidatedApcCOP += row.consolidatedCOP;
      consolidatedApcCitations += row.citations;

      const fb = facultyBuckets.get(row.faculty);
      if (fb) {
        fb.apcExecutedCount += row.executedCount;
        fb.apcExecutedCOP += row.executedCOP;
        fb.consolidatedApcCount += row.consolidatedCount;
        fb.consolidatedApcCOP += row.consolidatedCOP;
      }
    }

    let missingAfidCount = 0;
    let missingAfidCOP = 0;
    let missingAfidCitations = 0;
    let recoveredVerifiedAfidCount = 0;
    let recoveredVerifiedAfidCOP = 0;
    let generalNonApcAfidCount = 0;
    let generalNonApcAfidCitations = 0;

    for (const r of yearScopedAfidRecoveries) {
      if (isNonApcGeneralScope(r)) {
        if (
          r.recovery_status !== 'RECUPERADO_VERIFICADO' &&
          r.recovery_status !== 'DESCARTADO_EXTERNO'
        ) {
          generalNonApcAfidCount += 1;
          generalNonApcAfidCitations += r.citations;
        }
        continue;
      }
      if (r.recovery_status === 'RECUPERADO_VERIFICADO') {
        recoveredVerifiedAfidCount += 1;
        recoveredVerifiedAfidCOP += r.paid_cop;
      } else if (r.recovery_status !== 'DESCARTADO_EXTERNO') {
        missingAfidCount += 1;
        missingAfidCOP += r.paid_cop;
        missingAfidCitations += r.citations;
        const fb = facultyBuckets.get(r.faculty_name);
        if (fb) {
          fb.missingAfidCount += 1;
          fb.missingAfidCOP += r.paid_cop;
        }
      }
    }

    let apcWatchlistTotalCount = 0;
    let apcWatchlistTotalCOP = 0;
    let apcWatchlistActiveCount = 0;
    let apcWatchlistActiveCOP = 0;
    let apcDiscontinuedCount = 0;
    let apcDiscontinuedCOP = 0;
    let apcNonScopusCount = 0;
    let apcNonScopusCOP = 0;

    for (const w of yearScopedWatchlist) {
      apcWatchlistTotalCount += 1;
      apcWatchlistTotalCOP += w.paidCOP;

      const fb = facultyBuckets.get(w.faculty);
      if (fb) {
        fb.watchlistCount += 1;
        fb.watchlistCOP += w.paidCOP;
      }

      const jStatus = w.journalAudit?.status;
      if (jStatus === 'VIGENTE_SCOPUS') {
        apcWatchlistActiveCount += 1;
        apcWatchlistActiveCOP += w.paidCOP;
      } else if (jStatus === 'DESCONTINUADA_SCOPUS') {
        apcDiscontinuedCount += 1;
        apcDiscontinuedCOP += w.paidCOP;
        if (fb) {
          fb.discontinuedCOP += w.paidCOP;
        }
      } else {
        apcNonScopusCount += 1;
        apcNonScopusCOP += w.paidCOP;
      }
    }

    let translationsTotalCount = 0;
    let translationsTotalUSD = 0;
    let translationsTotalCOP = 0;
    let consolidatedTranslationsCount = 0;
    let consolidatedTranslationsCOP = 0;
    let exemptTranslationsCount = 0;
    let exemptTranslationsCOP = 0;
    let historicPreNominalTranslationsCount = 0;
    let historicPreNominalTranslationsCOP = 0;
    let translationsNominal2024_2026Count = 0;
    let translationsNominal2024_2026COP = 0;
    let translationsSuggestedMatchCount = 0;
    let translationsSuggestedMatchCOP = 0;
    let translationsInTransitCount = 0;
    let translationsInTransitCOP = 0;
    let translationsOverdueCount = 0;
    let translationsOverdueCOP = 0;

    for (const t of yearScopedTranslations) {
      translationsTotalCount += 1;
      translationsTotalUSD += t.feeUSD;
      translationsTotalCOP += t.feeCOP;

      if (t.reconciliationStatus === 'EXENTO_INSTITUCIONAL') {
        exemptTranslationsCount += 1;
        exemptTranslationsCOP += t.feeCOP;
        continue;
      }

      if (t.reconciliationStatus === 'HISTORICO_SIN_TITULO') {
        historicPreNominalTranslationsCount += 1;
        historicPreNominalTranslationsCOP += t.feeCOP;
        continue;
      }

      translationsNominal2024_2026Count += 1;
      translationsNominal2024_2026COP += t.feeCOP;

      const fb = facultyBuckets.get(t.faculty);
      if (fb) {
        fb.translationsNominalCount += 1;
        fb.translationsNominalCOP += t.feeCOP;
      }

      if (t.reconciliationStatus === 'CONCILIADO_SCOPUS') {
        consolidatedTranslationsCount += 1;
        consolidatedTranslationsCOP += t.feeCOP;
        if (fb) {
          fb.translationsConfirmedCount += 1;
          fb.translationsConfirmedCOP += t.feeCOP;
        }
      } else if (t.reconciliationStatus === 'SUGERENCIA_BILINGUE') {
        translationsSuggestedMatchCount += 1;
        translationsSuggestedMatchCOP += t.feeCOP;
        if (fb) fb.translationsSuggestedCount += 1;
      } else if (t.reconciliationStatus === 'REZAGADO_12M') {
        translationsOverdueCount += 1;
        translationsOverdueCOP += t.feeCOP;
        if (fb) fb.translationsOverdueCount += 1;
      } else {
        translationsInTransitCount += 1;
        translationsInTransitCOP += t.feeCOP;
        if (fb) fb.translationsInTransitCount += 1;
      }
    }

    translationsTotalUSD = Math.round(translationsTotalUSD * 100) / 100;

    let doubleInvestedCount = 0;
    let doubleInvestedCOP = 0;
    for (const exp of data.doubleInvestedItems ?? []) {
      if (!matchesVigenciaYear(exp.year, selectedYears)) continue;
      doubleInvestedCount += 1;
      doubleInvestedCOP += exp.apcCOP + exp.transCOP;
    }

    const translationsRecoverableCount =
      translationsSuggestedMatchCount +
      translationsInTransitCount +
      translationsOverdueCount;
    const translationsRecoverableCOP =
      translationsSuggestedMatchCOP +
      translationsInTransitCOP +
      translationsOverdueCOP;

    const totalPortfolioCOP = apcExecutedCOP + translationsTotalCOP;
    const recoverableTotalCOP =
      missingAfidCOP + apcWatchlistActiveCOP + translationsRecoverableCOP;

    return {
      globalSummary: {
        totalPortfolioCOP,
        apcExecutedCount,
        apcExecutedCOP,
        translationsTotalCount,
        translationsTotalUSD,
        translationsTotalCOP,
        consolidatedApcCount,
        consolidatedApcCOP,
        consolidatedApcCitations,
        consolidatedTranslationsCount,
        consolidatedTranslationsCOP,
        doubleInvestedCount,
        doubleInvestedCOP,
        exemptTranslationsCount,
        exemptTranslationsCOP,
        historicPreNominalTranslationsCount,
        historicPreNominalTranslationsCOP,
        recoverableTotalCOP,
        translationsRecoverableCount,
        translationsRecoverableCOP,
        missingAfidCount,
        missingAfidCOP,
        missingAfidCitations,
        recoveredVerifiedAfidCount,
        recoveredVerifiedAfidCOP,
        generalNonApcAfidCount,
        generalNonApcAfidCitations,
        totalInstitutionalMissingAfidCount:
          missingAfidCount + generalNonApcAfidCount,
        totalInstitutionalMissingAfidCitations:
          missingAfidCitations + generalNonApcAfidCitations,
        apcWatchlistTotalCount,
        apcWatchlistTotalCOP,
        apcWatchlistActiveCount,
        apcWatchlistActiveCOP,
        apcDiscontinuedCount,
        apcDiscontinuedCOP,
        apcNonScopusCount,
        apcNonScopusCOP,
        translationsNominal2024_2026Count,
        translationsNominal2024_2026COP,
        translationsSuggestedMatchCount,
        translationsSuggestedMatchCOP,
        translationsInTransitCount,
        translationsInTransitCOP,
        translationsOverdueCount,
        translationsOverdueCOP,
      },
      byFaculty: Array.from(facultyBuckets.values()),
    };
  }, [
    data,
    selectedYears,
    yearScopedAfidRecoveries,
    yearScopedWatchlist,
    yearScopedTranslations,
  ]);

  const gs = effectivePortfolio.globalSummary;

  const enrichedFaculties = useMemo<EnrichedFacultyChartRow[]>(() => {
    const rows = effectivePortfolio.byFaculty;
    return rows
      .map((f) => {
        const totalAuditedCOP = f.apcExecutedCOP + f.translationsNominalCOP;
        const consolidatedTotalCOP =
          f.consolidatedApcCOP + f.translationsConfirmedCOP;
        const activeWatchlistCOP = Math.max(0, f.watchlistCOP - f.discontinuedCOP);
        const recoverableTransCOP = Math.max(
          0,
          f.translationsNominalCOP - f.translationsConfirmedCOP,
        );
        const recoverableTotalCOP =
          f.missingAfidCOP + activeWatchlistCOP + recoverableTransCOP;

        return {
          ...f,
          shortLabel: FACULTY_SHORT_LABELS[f.faculty] || f.faculty,
          totalAuditedCOP,
          consolidatedTotalCOP,
          recoverableTotalCOP,
          consolidatedM: Number((consolidatedTotalCOP / 1_000_000).toFixed(1)),
          recoverableM: Number((recoverableTotalCOP / 1_000_000).toFixed(1)),
          discontinuedM: Number((f.discontinuedCOP / 1_000_000).toFixed(1)),
          returnPct:
            totalAuditedCOP > 0
              ? (consolidatedTotalCOP / totalAuditedCOP) * 100
              : 0,
        };
      })
      .sort((a, b) => b.totalAuditedCOP - a.totalAuditedCOP);
  }, [effectivePortfolio.byFaculty]);

  const facultyCrossRows = useMemo<MetrikCrossFilterRow[]>(() => {
    const maxTotal = enrichedFaculties.reduce(
      (mx, r) => Math.max(mx, r.totalAuditedCOP),
      0,
    );
    return enrichedFaculties.map((r) => {
      const sharePct = maxTotal > 0 ? (r.consolidatedTotalCOP / maxTotal) * 100 : 0;
      const secondarySharePct =
        maxTotal > 0 ? (r.recoverableTotalCOP / maxTotal) * 100 : 0;
      return {
        id: r.faculty,
        label: r.faculty,
        primaryMetric: formatCompactCOP(r.totalAuditedCOP),
        secondaryLeft: `${r.consolidatedApcCount + r.translationsConfirmedCount} consolidados`,
        secondaryRight: `${r.missingAfidCount} sin AF-ID · ${r.watchlistCount} APC pend.`,
        sharePct,
        tone: 'success',
        secondarySharePct,
        secondaryTone: 'info',
      };
    });
  }, [enrichedFaculties]);

  /* ─── AF-ID Aggregations & Filtering ───────────────────────────────────── */

  const afidStats = useMemo(() => {
    const all = yearScopedAfidRecoveries;
    const scoped: AfidRecoveryItem[] = [];
    let activeCount = 0;
    let activeCOP = 0;
    let activeCites = 0;
    let activeApcCount = 0;
    let activeGeneralCount = 0;
    let homonimiaCount = 0;
    let homonimiaCOP = 0;
    let homonimiaCites = 0;
    let temporalCount = 0;
    let mdpiCount = 0;
    let inProgressCount = 0;
    let inProgressCOP = 0;
    let recoveredCount = 0;
    let recoveredCOP = 0;

    // Contadores de referencia por alcance (respetando vigencia, facultad y sede)
    let allActiveCount = 0;
    let allActiveCites = 0;
    let apcScopeActiveCount = 0;
    let apcScopeActiveCOP = 0;
    let apcScopeActiveCites = 0;
    let genScopeActiveCount = 0;
    let genScopeActiveCites = 0;

    for (const item of all) {
      if (facultyFilter !== 'all' && item.faculty_name !== facultyFilter) continue;
      if (afidCampusFilter !== 'all' && item.campus !== afidCampusFilter) continue;

      const isActiveCase =
        item.recovery_status !== 'RECUPERADO_VERIFICADO' &&
        item.recovery_status !== 'DESCARTADO_EXTERNO';
      if (isActiveCase) {
        allActiveCount += 1;
        allActiveCites += item.citations;
        if (isNonApcGeneralScope(item)) {
          genScopeActiveCount += 1;
          genScopeActiveCites += item.citations;
        } else {
          apcScopeActiveCount += 1;
          apcScopeActiveCOP += item.paid_cop;
          apcScopeActiveCites += item.citations;
        }
      }

      if (!matchesAfidOriginScope(item, afidScopeFilter)) continue;
      scoped.push(item);

      if (item.recovery_status === 'RECUPERADO_VERIFICADO') {
        recoveredCount += 1;
        recoveredCOP += item.paid_cop;
        continue;
      }
      if (item.recovery_status === 'DESCARTADO_EXTERNO') {
        continue;
      }

      activeCount += 1;
      activeCOP += item.paid_cop;
      activeCites += item.citations;
      if (isNonApcGeneralScope(item)) {
        activeGeneralCount += 1;
      } else {
        activeApcCount += 1;
      }

      if (item.issueCategory === 'HOMONIMIA_USB_VENEZUELA') {
        homonimiaCount += 1;
        homonimiaCOP += item.paid_cop;
        homonimiaCites += item.citations;
      } else {
        temporalCount += 1;
      }

      if (item.isMdpi) mdpiCount += 1;

      if (
        item.recovery_status === 'NOTIFICADO_AUTOR' ||
        item.recovery_status === 'RADICADO_ELSEVIER'
      ) {
        inProgressCount += 1;
        inProgressCOP += item.paid_cop;
      }
    }

    return {
      scoped,
      totalCount: scoped.length,
      activeCount,
      activeCOP,
      activeCites,
      activeApcCount,
      activeGeneralCount,
      homonimiaCount,
      homonimiaCOP,
      homonimiaCites,
      temporalCount,
      mdpiCount,
      inProgressCount,
      inProgressCOP,
      recoveredCount,
      recoveredCOP,
      allActiveCount,
      allActiveCites,
      apcScopeActiveCount,
      apcScopeActiveCOP,
      apcScopeActiveCites,
      genScopeActiveCount,
      genScopeActiveCites,
    };
  }, [
    yearScopedAfidRecoveries,
    facultyFilter,
    afidCampusFilter,
    afidScopeFilter,
  ]);

  const filteredAfidItems = useMemo(() => {
    const base = afidStats.scoped;
    switch (afidFilter) {
      case 'ACTIVOS':
        return base.filter(
          (r) =>
            r.recovery_status !== 'RECUPERADO_VERIFICADO' &&
            r.recovery_status !== 'DESCARTADO_EXTERNO',
        );
      case 'HOMONIMIA_USB_VENEZUELA':
        return base.filter(
          (r) =>
            r.recovery_status !== 'RECUPERADO_VERIFICADO' &&
            r.recovery_status !== 'DESCARTADO_EXTERNO' &&
            r.issueCategory === 'HOMONIMIA_USB_VENEZUELA',
        );
      case 'AFID_TEMPORAL':
        return base.filter(
          (r) =>
            r.recovery_status !== 'RECUPERADO_VERIFICADO' &&
            r.recovery_status !== 'DESCARTADO_EXTERNO' &&
            r.issueCategory !== 'HOMONIMIA_USB_VENEZUELA',
        );
      case 'MDPI':
        return base.filter(
          (r) =>
            r.recovery_status !== 'RECUPERADO_VERIFICADO' &&
            r.recovery_status !== 'DESCARTADO_EXTERNO' &&
            r.isMdpi,
        );
      case 'EN_TRAMITE':
        return base.filter(
          (r) =>
            r.recovery_status === 'NOTIFICADO_AUTOR' ||
            r.recovery_status === 'RADICADO_ELSEVIER',
        );
      case 'RECUPERADO_VERIFICADO':
        return base.filter((r) => r.recovery_status === 'RECUPERADO_VERIFICADO');
      case 'TODOS':
      default:
        return base;
    }
  }, [afidStats.scoped, afidFilter]);

  const selectedAfid = useMemo(
    () =>
      selectedAfidId
        ? (data?.afidRecoveries ?? []).find((x) => x.id === selectedAfidId) ?? null
        : null,
    [data, selectedAfidId],
  );

  const afidAuthorClustering = useMemo(() => {
    const groups: AfidAuthorCluster[] = [];
    const byIdentityKey = new Map<string, AfidAuthorCluster>();
    let activeArticlesCount = 0;

    for (const item of afidStats.scoped) {
      if (
        item.recovery_status === 'RECUPERADO_VERIFICADO' ||
        item.recovery_status === 'DESCARTADO_EXTERNO'
      ) {
        continue;
      }
      activeArticlesCount += 1;

      const auId = getAfidItemAuId(item);
      const normName = normalizeAfidAuthorName(item.author_name);
      const auKey = auId ? `au:${auId}` : '';
      const nmKey = normName ? `nm:${normName}` : '';

      let cluster =
        (auKey ? byIdentityKey.get(auKey) : undefined) ||
        (nmKey ? byIdentityKey.get(nmKey) : undefined);

      if (!cluster) {
        cluster = {
          key: auKey || nmKey || item.id,
          authorName: item.author_name,
          auId: auId || null,
          campus: item.campus,
          totalCOP: 0,
          items: [],
        };
        groups.push(cluster);
      }

      cluster.items.push(item);
      cluster.totalCOP += item.paid_cop;
      if (!cluster.auId && auId) {
        cluster.auId = auId;
      }
      if (auKey) byIdentityKey.set(auKey, cluster);
      if (nmKey) byIdentityKey.set(nmKey, cluster);
    }

    groups.sort(
      (a, b) => b.items.length - a.items.length || b.totalCOP - a.totalCOP,
    );

    return {
      activeArticlesCount,
      uniqueAuthorsCount: groups.length,
      multiCaseAuthors: groups.filter((g) => g.items.length >= 2),
    };
  }, [afidStats.scoped]);

  const authorActiveSiblings = useMemo<AfidRecoveryItem[]>(() => {
    if (!selectedAfid || !data) return [];
    const matches = data.afidRecoveries.filter(
      (candidate) =>
        candidate.recovery_status !== 'RECUPERADO_VERIFICADO' &&
        candidate.recovery_status !== 'DESCARTADO_EXTERNO' &&
        areSameAfidAuthor(selectedAfid, candidate),
    );
    matches.sort((a, b) => {
      if (a.id === selectedAfid.id) return -1;
      if (b.id === selectedAfid.id) return 1;
      return b.year - a.year || b.paid_cop - a.paid_cop;
    });
    return matches;
  }, [selectedAfid, data]);

  const selectedAfidDiag = useMemo(
    () => (selectedAfid ? classifyAfidForensicCase(selectedAfid) : null),
    [selectedAfid],
  );

  const effectiveAfidSiblings = useMemo<AfidRecoveryItem[] | undefined>(() => {
    if (!selectedAfid) return undefined;
    if (consolidateAuthorCases && authorActiveSiblings.length > 1) {
      return authorActiveSiblings;
    }
    return undefined;
  }, [selectedAfid, consolidateAuthorCases, authorActiveSiblings]);

  const activeElsevierTemplateEn = useMemo(
    () =>
      selectedAfid
        ? buildElsevierSupportTemplate(selectedAfid, effectiveAfidSiblings)
        : '',
    [selectedAfid, effectiveAfidSiblings],
  );

  const activeAuthorNoticeEs = useMemo(
    () =>
      selectedAfid
        ? buildAuthorAfidNotice(selectedAfid, effectiveAfidSiblings)
        : '',
    [selectedAfid, effectiveAfidSiblings],
  );

  const authorMailtoHref = useMemo(
    () =>
      selectedAfid
        ? buildAuthorMailtoHref(selectedAfid, activeAuthorNoticeEs)
        : 'mailto:',
    [selectedAfid, activeAuthorNoticeEs],
  );

  const previewTemplateText =
    templatePreviewTab === 'elsevier_en'
      ? activeElsevierTemplateEn
      : activeAuthorNoticeEs;

  /* ─── Watchlist APC Aggregations & Filtering ───────────────────────────── */

  const watchStats = useMemo(() => {
    const all = yearScopedWatchlist;
    const scoped: ApcWatchlistItem[] = [];
    let totalCOP = 0;
    let activeCount = 0;
    let activeCOP = 0;
    let discontinuedCount = 0;
    let discontinuedCOP = 0;
    let postCutoffCount = 0;
    let trackedCount = 0;
    let trackedCOP = 0;
    let dimensionsFoundCount = 0;
    let dimensionsFoundCOP = 0;

    for (const item of all) {
      if (facultyFilter !== 'all' && item.faculty !== facultyFilter) continue;
      if (watchJournalKey !== 'all') {
        const jKey =
          item.journalAudit?.sourceId ||
          item.journalAudit?.officialTitle ||
          String(item.journal || 'Sin revista').trim();
        if (jKey !== watchJournalKey) continue;
      }
      scoped.push(item);
      totalCOP += item.paidCOP;

      if (item.dimensionsAudit?.found) {
        dimensionsFoundCount += 1;
        dimensionsFoundCOP += item.paidCOP;
      }

      const jStatus = item.journalAudit?.status;
      if (jStatus === 'VIGENTE_SCOPUS') {
        activeCount += 1;
        activeCOP += item.paidCOP;
      } else if (jStatus === 'DESCONTINUADA_SCOPUS') {
        discontinuedCount += 1;
        discontinuedCOP += item.paidCOP;
        if (item.paidAfterCutoff) postCutoffCount += 1;
      }

      if (isWatchCaseActivelyTracked(item.tracking?.trackingStatus)) {
        trackedCount += 1;
        trackedCOP += item.paidCOP;
      }
    }

    return {
      scoped,
      totalCount: scoped.length,
      totalCOP,
      activeCount,
      activeCOP,
      discontinuedCount,
      discontinuedCOP,
      postCutoffCount,
      trackedCount,
      trackedCOP,
      dimensionsFoundCount,
      dimensionsFoundCOP,
    };
  }, [yearScopedWatchlist, facultyFilter, watchJournalKey]);

  const filteredWatchItems = useMemo(() => {
    const base = watchStats.scoped;
    switch (watchFilter) {
      case 'EN_DIMENSIONS':
        return base.filter((w) => Boolean(w.dimensionsAudit?.found));
      case 'VIGENTES':
        return base.filter((w) => w.journalAudit?.status === 'VIGENTE_SCOPUS');
      case 'DESCONTINUADAS':
        return base.filter(
          (w) => w.journalAudit?.status === 'DESCONTINUADA_SCOPUS',
        );
      case 'CON_SEGUIMIENTO':
        return base.filter((w) =>
          isWatchCaseActivelyTracked(w.tracking?.trackingStatus),
        );
      case 'TODAS':
      default:
        return base;
    }
  }, [watchStats.scoped, watchFilter]);

  const filteredJournalSummary = useMemo(() => {
    return yearScopedJournalSummary.filter((j) => {
      if (
        selectedYears.length > 0 &&
        !matchesAnyVigenciaYear(j.years, selectedYears)
      ) {
        return false;
      }
      if (facultyFilter !== 'all' && !j.faculties.includes(facultyFilter)) {
        return false;
      }
      if (watchFilter === 'VIGENTES') return j.status === 'VIGENTE_SCOPUS';
      if (watchFilter === 'DESCONTINUADAS') {
        return j.status === 'DESCONTINUADA_SCOPUS';
      }
      return true;
    });
  }, [yearScopedJournalSummary, selectedYears, facultyFilter, watchFilter]);

  const selectedWatch = useMemo(
    () =>
      selectedWatchId
        ? (data?.apcWatchlist ?? []).find((x) => x.id === selectedWatchId) ?? null
        : null,
    [data, selectedWatchId],
  );

  /* ─── Event Handlers: Sheets, Clipboard, Mutations & Export ────────────── */

  const openAfidSheet = useCallback((item: AfidRecoveryItem) => {
    setSelectedAfidId(item.id);
    setDraftAfidStatus(item.recovery_status || 'DETECTADO_SIN_AFID');
    setDraftAfidTicket(item.elsevier_ticket_code || '');
    setDraftAfidNotes(item.notes || '');
    setLiveVerifyBanner(null);
    setConsolidateAuthorCases(true);
    setTemplatePreviewTab('autor_es');
  }, []);

  const openWatchSheet = useCallback((item: ApcWatchlistItem) => {
    setSelectedWatchId(item.id);
    setDraftWatchStatus(
      normalizeWatchTrackingForSelect(item.tracking?.trackingStatus),
    );
    setDraftWatchDoi(item.tracking?.reportedDoi || '');
    setDraftWatchNotes(item.tracking?.notes || '');
  }, []);

  const copyTextToClipboard = useCallback(async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label} copiado al portapapeles.`);
    } catch {
      toast.error('No fue posible copiar el texto en este navegador.');
    }
  }, []);

  const handleSaveAfidRecovery = useCallback(async () => {
    if (!selectedAfid) return;
    try {
      setSavingAfid(true);
      const res = await fetch('/api/auditoria-retorno', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_afid_recovery',
          id: selectedAfid.id,
          recovery_status: draftAfidStatus,
          elsevier_ticket_code: draftAfidTicket.trim(),
          notes: draftAfidNotes.trim(),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        throw new Error(
          json.error || 'No se pudo actualizar el caso de recuperación AF-ID.',
        );
      }
      toast.success('Gestión de recuperación AF-ID guardada.');
      await loadAuditData(true);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Error guardando recuperación AF-ID.';
      toast.error(msg);
    } finally {
      setSavingAfid(false);
    }
  }, [selectedAfid, draftAfidStatus, draftAfidTicket, draftAfidNotes, loadAuditData]);

  const handleVerifyLiveAfid = useCallback(async () => {
    if (!selectedAfid) return;
    try {
      setVerifyingLiveAfid(true);
      setLiveVerifyBanner(null);
      const res = await fetch('/api/auditoria-retorno', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'verify_live_afid',
          id: selectedAfid.id,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        verifiedInScopus?: boolean;
        message?: string;
        error?: string;
      };
      if (!res.ok && json.error) {
        throw new Error(json.error);
      }
      const verified = Boolean(json.verifiedInScopus);
      const message =
        json.message ||
        (verified
          ? 'AF-ID institucional verificado en Elsevier Scopus.'
          : 'El artículo aún no refleja el AF-ID institucional en Elsevier Scopus.');
      setLiveVerifyBanner({ verified, message });
      if (verified) {
        setDraftAfidStatus('RECUPERADO_VERIFICADO');
        toast.success(message);
        await loadAuditData(true);
      } else {
        toast.info(message);
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No fue posible consultar Elsevier API en vivo.';
      toast.error(msg);
    } finally {
      setVerifyingLiveAfid(false);
    }
  }, [selectedAfid, loadAuditData]);

  const handleSaveWatchlistCase = useCallback(async () => {
    if (!selectedWatch) return;
    try {
      setSavingWatch(true);
      const res = await fetch('/api/auditoria-retorno', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_apc_watchlist_case',
          id: selectedWatch.id,
          trackingStatus: draftWatchStatus,
          reportedDoi: draftWatchDoi.trim(),
          notes: draftWatchNotes.trim(),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        throw new Error(
          json.error || 'No fue posible actualizar el caso de Watchlist APC.',
        );
      }
      toast.success(
        draftWatchStatus === 'INDEXADO_RECUPERADO'
          ? 'Artículo marcado como indexado y consolidado en el portafolio Scopus.'
          : 'Seguimiento operativo de APC guardado.',
      );
      if (draftWatchStatus === 'INDEXADO_RECUPERADO') {
        setSelectedWatchId(null);
      }
      await loadAuditData(true);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Error actualizando el seguimiento de Watchlist APC.';
      toast.error(msg);
    } finally {
      setSavingWatch(false);
    }
  }, [
    selectedWatch,
    draftWatchStatus,
    draftWatchDoi,
    draftWatchNotes,
    loadAuditData,
  ]);

  const handleExportIntegralExcel = useCallback(async () => {
    if (!data) return;
    try {
      setExportingIntegral(true);
      const XLSX = await import('xlsx');

      const sheetResumen = enrichedFaculties.map((f) => ({
        Facultad_Oficial: f.faculty,
        APC_Ejecutados: f.apcExecutedCount,
        APC_Ejecutado_COP: f.apcExecutedCOP,
        APC_Consolidados_Scopus: f.consolidatedApcCount,
        APC_Consolidado_COP: f.consolidatedApcCOP,
        Sin_AFID_Casos: f.missingAfidCount,
        Sin_AFID_COP: f.missingAfidCOP,
        Watchlist_APC_Casos: f.watchlistCount,
        Watchlist_APC_COP: f.watchlistCOP,
        Revistas_Descontinuadas_COP: f.discontinuedCOP,
        ENAGO_Nominal_2024_2026_Casos: f.translationsNominalCount,
        ENAGO_Nominal_2024_2026_COP: f.translationsNominalCOP,
        ENAGO_Conciliados_Scopus: f.translationsConfirmedCount,
        ENAGO_Conciliado_COP: f.translationsConfirmedCOP,
        ENAGO_Sugerencias_Bilingues: f.translationsSuggestedCount,
        ENAGO_Rezagados_12m: f.translationsOverdueCount,
        Retorno_Consolidado_Pct: Number(f.returnPct.toFixed(1)),
      }));

      const sheetAfid = yearScopedAfidRecoveries.map((r) => ({
        Anio: r.year,
        Alcance_Origen: isNonApcGeneralScope(r)
          ? 'Produccion_General_Sin_APC'
          : 'APC_Financiado_Publicaciones',
        Investigador: r.author_name,
        Correo_Institucional: r.author_email || '',
        Facultad: r.faculty_name,
        Sede: r.campus,
        AFID_Objetivo: r.target_afid,
        Titulo: r.title,
        Revista: r.journal || '',
        Cuartil: r.quartile || '',
        Scopus_EID: r.scopus_eid || '',
        DOI: r.scopus_doi || '',
        Scopus_AU_ID: r.scopus_author_id || '',
        Categoria_Hallazgo: r.issueCategory,
        Filiacion_Indexada_Scopus:
          r.scopus_afid_audit?.articleIndexedAffiliation || '',
        Filiacion_Literal_PDF: getAfidLiteralEvidence(r),
        APC_Pagado_COP: r.paid_cop,
        Citas_Scopus: r.citations,
        Estado_Recuperacion:
          AFID_STATUS_META[r.recovery_status]?.label || r.recovery_status,
        Ticket_Elsevier: r.elsevier_ticket_code || '',
        Notas: r.notes || '',
      }));

      const sheetWatchlist = yearScopedWatchlist.map((w) => ({
        Anio_Pago: w.year,
        Investigador: w.authorName,
        Cedula: w.cedula || '',
        Facultad: w.faculty,
        Titulo_Articulo: w.title,
        Revista_Declarada: w.journal || '',
        Revista_Oficial_Scopus: w.journalAudit?.officialTitle || '',
        ISSN: w.issn || '',
        Cuartil: w.quartile,
        Estado_Revista_Scopus: w.journalAudit?.status || 'SIN_VERIFICAR',
        Fecha_Corte_Scopus:
          w.journalAudit?.discontinuedDateLabel || w.cutoffDate || '',
        Diagnostico_Forense:
          FORENSIC_BUCKET_META[w.forensicBucket]?.label || w.forensicBucket,
        Pagado_Post_Corte: w.paidAfterCutoff ? 'SÍ' : 'NO',
        Monto_Pagado_COP: w.paidCOP,
        Fecha_Pago: w.paidDate || '',
        Seguimiento_Operativo:
          WATCH_TRACKING_META[w.tracking?.trackingStatus]?.label ||
          w.tracking?.trackingStatus ||
          '',
        DOI_Reportado: w.tracking?.reportedDoi || '',
        Notas_Auditoria: w.tracking?.notes || '',
      }));

      const sheetTraducciones = yearScopedTranslations.map((t) => ({
        Orden_ENAGO: t.assignmentNumber,
        Anio: t.year,
        Investigador: t.authorName,
        Cedula: t.cedula || '',
        Facultad: t.faculty,
        Alcance: t.scope,
        Estado_Reconciliacion: t.reconciliationStatus,
        Seguimiento_Editorial: t.trackingStatus,
        Palabras: t.wordCount,
        Monto_USD: t.feeUSD,
        Monto_COP: t.feeCOP,
        Doble_Inversion_APC: t.alsoHasApc ? 'SÍ' : 'NO',
        Meses_Transcurridos: t.monthsElapsed,
        Titulo_ENAGO: t.title || '',
        Scopus_Confirmado_EID: t.confirmedScopus?.eid || '',
        Scopus_Confirmado_Titulo: t.confirmedScopus?.title || '',
        Sugerencia_Score_Pct: t.bestSuggestion?.score ?? '',
        Sugerencia_EID: t.bestSuggestion?.eid || '',
        Sugerencia_Titulo_EN: t.bestSuggestion?.title || '',
        DOI_Reportado: t.reportedDoi || '',
        Notas: t.notes || '',
      }));

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(sheetResumen),
        'Resumen_Facultades',
      );
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(sheetAfid),
        'Recuperacion_AFID',
      );
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(sheetWatchlist),
        'Watchlist_APC',
      );
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(sheetTraducciones),
        'Traducciones_Enago',
      );

      const stamp = new Date().toISOString().slice(0, 10);
      const fileName = `Auditoria_Retorno_Integral_Unisimon_${stamp}.xlsx`;
      await downloadStyledInstitutionalWorkbook(wb, fileName, {
        reportTitle: 'Auditoría Integral de Retorno APC y Traducciones ENAGO',
        subtitle: `Vigencia: ${formatVigenciaSelectionLabel(selectedYears)} · Facultad: ${facultyFilter === 'all' ? 'Todas las facultades' : facultyFilter}`,
        includeBanner: true,
      });
      logExportDownload({
        moduleKey: 'auditoria-retorno',
        fileName,
        rowCount:
          sheetResumen.length +
          sheetAfid.length +
          sheetWatchlist.length +
          sheetTraducciones.length,
        exportFormat: 'xlsx',
        filterSummary: `facultad=${facultyFilter}; vigencias=${serializeVigenciaYears(selectedYears, 'ALL')}`,
      });
      toast.success(
        'Libro Excel integral generado con las 4 hojas de auditoría.',
      );
    } catch {
      toast.error('No fue posible exportar el libro Excel integral.');
    } finally {
      setExportingIntegral(false);
    }
  }, [
    data,
    enrichedFaculties,
    yearScopedAfidRecoveries,
    yearScopedWatchlist,
    yearScopedTranslations,
    facultyFilter,
    selectedYears,
  ]);

  const batchActiveAfidItems = useMemo<AfidRecoveryItem[]>(
    () =>
      afidStats.scoped.filter(
        (r) =>
          r.recovery_status !== 'RECUPERADO_VERIFICADO' &&
          r.recovery_status !== 'DESCARTADO_EXTERNO',
      ),
    [afidStats.scoped],
  );

  const batchClaimSigner = useMemo(
    () =>
      resolveBatchClaimSigner({
        isLibraryDirector: isLibraryDirectorProfile,
        profileEmail: profile?.email,
        profileFullName: profile?.full_name,
      }),
    [isLibraryDirectorProfile, profile?.email, profile?.full_name],
  );

  const batchCoverLetterEn = useMemo(
    () =>
      buildInstitutionalBatchCoverLetterEn(
        batchActiveAfidItems,
        batchClaimSigner,
      ),
    [batchActiveAfidItems, batchClaimSigner],
  );

  const handleDownloadElsevierBatchExcel = useCallback(async () => {
    if (batchActiveAfidItems.length === 0) {
      toast.info('No hay registros activos sin AF-ID en el filtro actual.');
      return;
    }
    try {
      setExportingBatchElsevier(true);
      const XLSX = await import('xlsx');

      const sheetBatchRows = batchActiveAfidItems.map((r, idx) => {
        const isCucuta = r.campus === 'Cúcuta';
        const targetAfid = r.target_afid || (isCucuta ? '60112687' : '60106970');
        const targetCity = isCucuta ? 'Cúcuta' : 'Barranquilla';
        const isCaracas = r.issueCategory === 'HOMONIMIA_USB_VENEZUELA';
        const cleanDoi = String(r.scopus_doi || '')
          .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
          .trim();

        return {
          Item_No: idx + 1,
          Scopus_EID: r.scopus_eid || '',
          Scopus_Record_URL: r.scopus_eid ? buildScopusRecordUrl(r.scopus_eid) : '',
          DOI: cleanDoi,
          Published_Article_URL: cleanDoi ? buildDoiUrl(cleanDoi) : '',
          Publication_Year: r.year,
          Document_Title: r.title,
          Source_Journal: r.journal || '',
          Unisimon_Author_Name: r.author_name,
          Author_Scopus_AUID: getAfidItemAuId(r) || '',
          Author_Institutional_Email: r.author_email || '',
          Current_Erroneous_Scopus_AFID: isCaracas
            ? '60026438 (USB Caracas, Venezuela)'
            : r.detected_afid || 'Unlinked / Temporary AF-ID',
          Current_Affiliation_Displayed_In_Scopus:
            r.scopus_afid_audit?.articleIndexedAffiliation ||
            (isCaracas
              ? 'Universidad Simón Bolívar, Caracas, Venezuela [AF-ID 60026438]'
              : 'Unlinked / Temporary affiliation variant in Colombia'),
          Literal_Affiliation_Printed_On_Published_Article:
            getAfidLiteralEvidence(r) ||
            `Universidad Simón Bolívar, ${targetCity}, Colombia`,
          Requested_Action: isCaracas
            ? `Remove erroneous Venezuela AF-ID 60026438 and link to Colombian official AF-ID ${targetAfid}`
            : `Link unlinked/temporary Colombian variant to official AF-ID ${targetAfid}`,
          Target_Official_Scopus_AFID: targetAfid,
          Target_Official_Institution_Name: 'Universidad Simón Bolívar',
          Target_City: targetCity,
          Target_Country: 'Colombia',
          Scopus_Citations: r.citations,
          Internal_Audit_Ref: r.id,
        };
      });

      const sheetDisambiguationRules = [
        {
          Rule_Section: '1. Official Colombian Institutional Profile — Main Campus',
          Scopus_AFID: '60106970',
          Institution_Name: 'Universidad Simón Bolívar',
          City_Region: 'Barranquilla, Atlántico',
          Country: 'Colombia',
          Positive_Routing_Markers:
            'Barranquilla; Atlántico; Carrera 59; Carrera 54; 080002; 080005; @unisimon.edu.co; Centro de Investigaciones en Ciencias de la Vida (CICV); Macondolab',
          Required_Parser_Behavior:
            'Always route to AF-ID 60106970 (Barranquilla, Colombia). Never route to AF-ID 60026438 (Caracas, Venezuela).',
        },
        {
          Rule_Section: '2. Official Colombian Institutional Profile — Cúcuta Campus',
          Scopus_AFID: '60112687',
          Institution_Name: 'Universidad Simón Bolívar',
          City_Region: 'Cúcuta, Norte de Santander',
          Country: 'Colombia',
          Positive_Routing_Markers:
            'Cúcuta; Cucuta; Norte de Santander; Avenida 3; @unisimon.edu.co; @unisimonbolivar.edu.co',
          Required_Parser_Behavior:
            'Always route to AF-ID 60112687 (Cúcuta, Colombia). Never route to AF-ID 60026438 (Caracas, Venezuela).',
        },
        {
          Rule_Section: '3. Distinct Foreign Homonym (Venezuela — Do Not Confuse)',
          Scopus_AFID: '60026438',
          Institution_Name: 'Universidad Simón Bolívar (Venezuela)',
          City_Region: 'Caracas / Sartenejas, Miranda',
          Country: 'Venezuela',
          Positive_Routing_Markers:
            'Caracas; Sartenejas; Valle de Sartenejas; Baruta; Miranda; La Guaira; 89000; @usb.ve; Venezuela',
          Required_Parser_Behavior:
            'Route to AF-ID 60026438 ONLY when Venezuela / Caracas / Sartenejas / @usb.ve is present, and NEVER when Colombia / Barranquilla / Cúcuta / @unisimon.edu.co is present.',
        },
      ];

      const wsBatch = XLSX.utils.json_to_sheet(sheetBatchRows);
      wsBatch['!cols'] = [
        { wch: 8 },
        { wch: 22 },
        { wch: 44 },
        { wch: 28 },
        { wch: 36 },
        { wch: 16 },
        { wch: 56 },
        { wch: 34 },
        { wch: 30 },
        { wch: 18 },
        { wch: 30 },
        { wch: 32 },
        { wch: 46 },
        { wch: 68 },
        { wch: 52 },
        { wch: 24 },
        { wch: 28 },
        { wch: 16 },
        { wch: 14 },
        { wch: 16 },
        { wch: 20 },
      ];

      const wsRules = XLSX.utils.json_to_sheet(sheetDisambiguationRules);
      wsRules['!cols'] = [
        { wch: 44 },
        { wch: 14 },
        { wch: 34 },
        { wch: 26 },
        { wch: 14 },
        { wch: 64 },
        { wch: 64 },
      ];

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, wsBatch, '1_Batch_Affiliation_List');
      XLSX.utils.book_append_sheet(wb, wsRules, '2_Disambiguation_Rule_Request');

      const batchFileName =
        'Elsevier_Scopus_Batch_Affiliation_Correction_Unisimon_Colombia.xlsx';
      await downloadStyledInstitutionalWorkbook(wb, batchFileName, {
        reportTitle:
          'Elsevier Scopus Batch Affiliation Correction — Universidad Simón Bolívar (Colombia)',
        subtitle: `AF-ID 60106970 (Barranquilla) & AF-ID 60112687 (Cúcuta) · ${batchActiveAfidItems.length} records`,
        includeBanner: false,
      });
      logExportDownload({
        moduleKey: 'auditoria-retorno',
        fileName: batchFileName,
        rowCount: sheetBatchRows.length,
        exportFormat: 'xlsx',
        filterSummary: `alcance=${afidScopeFilter}; facultad=${facultyFilter}; sede=${afidCampusFilter}`,
      });
      toast.success(
        `Archivo oficial Elsevier generado con ${batchActiveAfidItems.length} publicaciones verificadas.`,
      );
    } catch {
      toast.error('No fue posible generar el archivo masivo para Elsevier.');
    } finally {
      setExportingBatchElsevier(false);
    }
  }, [
    batchActiveAfidItems,
    afidScopeFilter,
    facultyFilter,
    afidCampusFilter,
  ]);

  /* ─── Executive Top KPIs & Segmented Bars ──────────────────────────────── */

  const topKpiItems = useMemo<MetrikKpiItem[]>(() => {
    if (!gs) return [];
    return [
      {
        id: 'portafolio-total',
        label: 'Portafolio Total Auditado',
        value: formatCOP(gs.totalPortfolioCOP),
        hint: `${formatInt(gs.apcExecutedCount)} APC + ${formatInt(gs.translationsTotalCount)} ENAGO`,
        icon: <Wallet aria-hidden="true" />,
        active: activeTab === 'resumen',
        onClick: () => setActiveTab('resumen'),
      },
      {
        id: 'capital-recuperable',
        label: 'Capital Recuperable en Gestión',
        value: formatCOP(gs.recoverableTotalCOP),
        badge: {
          text: pctStr(gs.recoverableTotalCOP, gs.totalPortfolioCOP),
          tone: 'primary',
        },
        hint: 'AF-ID + APC vigentes + ENAGO conciliables',
        icon: <ShieldCheck aria-hidden="true" />,
        onClick: () => setActiveTab('afid'),
      },
      {
        id: 'sin-afid',
        label: 'Sin Filiación Unisimón (AF-ID)',
        value: formatCOP(gs.missingAfidCOP),
        badge: {
          text: `${formatInt(gs.missingAfidCount)} APC`,
          tone: 'danger',
        },
        hint:
          (gs.generalNonApcAfidCount ?? 0) > 0
            ? `${formatInt(gs.missingAfidCount)} con APC (${formatInt(gs.missingAfidCitations)} citas) · +${formatInt(gs.generalNonApcAfidCount ?? 0)} sin APC (${formatInt(gs.generalNonApcAfidCitations ?? 0)} citas)`
            : `${formatInt(gs.missingAfidCount)} artículos · ${formatInt(gs.missingAfidCitations)} citas Scopus en riesgo`,
        icon: <ShieldAlert aria-hidden="true" />,
        active: activeTab === 'afid',
        onClick: () => setActiveTab('afid'),
      },
      {
        id: 'apc-watchlist',
        label: 'APC No Indexados & Descontinuadas',
        value: formatCOP(gs.apcWatchlistTotalCOP),
        badge: {
          text: `${formatInt(gs.apcWatchlistTotalCount)} casos`,
          tone: 'warning',
        },
        hint: `${formatInt(gs.apcWatchlistTotalCount)} casos · ${formatInt(gs.apcDiscontinuedCount)} en revistas expulsadas`,
        icon: <AlertTriangle aria-hidden="true" />,
        active: activeTab === 'apc-watchlist',
        onClick: () => setActiveTab('apc-watchlist'),
      },
    ];
  }, [gs, activeTab]);

  const globalPortfolioSegments = useMemo<MetrikSegmentItem[]>(() => {
    if (!gs) return [];
    const consolidatedCOP = gs.consolidatedApcCOP + gs.consolidatedTranslationsCOP;
    const activeTransitCOP = gs.apcWatchlistActiveCOP + gs.translationsRecoverableCOP;
    const closedOrNonScopusCOP = gs.apcDiscontinuedCOP + gs.apcNonScopusCOP;
    const exemptAndHistoricCOP =
      gs.exemptTranslationsCOP + gs.historicPreNominalTranslationsCOP;

    return [
      {
        id: 'consolidado',
        label: 'Consolidado en Scopus con AF-ID',
        value: consolidatedCOP,
        tone: 'success',
        detail: formatCompactCOP(consolidatedCOP),
      },
      {
        id: 'sin-afid',
        label: 'Scopus sin AF-ID Unisimón',
        value: gs.missingAfidCOP,
        tone: 'warning',
        detail: formatCompactCOP(gs.missingAfidCOP),
      },
      {
        id: 'recuperable-transito',
        label: 'En Tránsito / Conciliables',
        value: activeTransitCOP,
        tone: 'info',
        detail: formatCompactCOP(activeTransitCOP),
      },
      {
        id: 'descontinuadas',
        label: 'Revistas Descontinuadas / No Scopus',
        value: closedOrNonScopusCOP,
        tone: 'danger',
        detail: formatCompactCOP(closedOrNonScopusCOP),
      },
      {
        id: 'exentos-historico',
        label: 'Exentos OJS + Histórico 2021–2023',
        value: exemptAndHistoricCOP,
        tone: 'neutral',
        detail: formatCompactCOP(exemptAndHistoricCOP),
      },
    ];
  }, [gs]);

  const apcCardSegments = useMemo<MetrikSegmentItem[]>(() => {
    if (!gs) return [];
    return [
      {
        id: 'apc-ok',
        label: 'Consolidados AF-ID Unisimón',
        value: gs.consolidatedApcCOP,
        tone: 'success',
        detail: `${gs.consolidatedApcCount} (${formatCompactCOP(gs.consolidatedApcCOP)})`,
      },
      {
        id: 'apc-afid',
        label: 'Indexados sin AF-ID',
        value: gs.missingAfidCOP,
        tone: 'warning',
        detail: `${gs.missingAfidCount} (${formatCompactCOP(gs.missingAfidCOP)})`,
      },
      {
        id: 'apc-vigente',
        label: 'Pendientes en revista vigente',
        value: gs.apcWatchlistActiveCOP,
        tone: 'info',
        detail: `${gs.apcWatchlistActiveCount} (${formatCompactCOP(gs.apcWatchlistActiveCOP)})`,
      },
      {
        id: 'apc-disc',
        label: 'Descontinuadas / No Scopus',
        value: gs.apcDiscontinuedCOP + gs.apcNonScopusCOP,
        tone: 'danger',
        detail: `${gs.apcDiscontinuedCount + gs.apcNonScopusCount} (${formatCompactCOP(gs.apcDiscontinuedCOP + gs.apcNonScopusCOP)})`,
      },
    ];
  }, [gs]);

  const enagoCardSegments = useMemo<MetrikSegmentItem[]>(() => {
    if (!gs) return [];
    return [
      {
        id: 'enago-ok',
        label: 'Conciliados Scopus',
        value: gs.consolidatedTranslationsCOP,
        tone: 'success',
        detail: `${gs.consolidatedTranslationsCount} (${formatCompactCOP(gs.consolidatedTranslationsCOP)})`,
      },
      {
        id: 'enago-sug',
        label: 'Sugerencias ES↔EN',
        value: gs.translationsSuggestedMatchCOP,
        tone: 'primary',
        detail: `${gs.translationsSuggestedMatchCount} (${formatCompactCOP(gs.translationsSuggestedMatchCOP)})`,
      },
      {
        id: 'enago-seg',
        label: 'Tránsito / Rezagados 2024–2026',
        value: gs.translationsInTransitCOP + gs.translationsOverdueCOP,
        tone: 'warning',
        detail: `${gs.translationsInTransitCount + gs.translationsOverdueCount} (${formatCompactCOP(gs.translationsInTransitCOP + gs.translationsOverdueCOP)})`,
      },
      {
        id: 'enago-exento',
        label: 'Exentos OJS / Inst.',
        value: gs.exemptTranslationsCOP,
        tone: 'info',
        detail: `${gs.exemptTranslationsCount} (${formatCompactCOP(gs.exemptTranslationsCOP)})`,
      },
      {
        id: 'enago-hist',
        label: 'Histórico 2021–2023',
        value: gs.historicPreNominalTranslationsCOP,
        tone: 'neutral',
        detail: `${gs.historicPreNominalTranslationsCount} (${formatCompactCOP(gs.historicPreNominalTranslationsCOP)})`,
      },
    ];
  }, [gs]);

  /* ─── Tab 1 Columns: 6 Official Faculties ──────────────────────────────── */

  const facultyColumns = useMemo<ColumnDef<EnrichedFacultyChartRow>[]>(
    () => [
      {
        id: 'facultad',
        header: 'Facultad / Unidad Oficial',
        accessorFn: (r) => r.faculty,
        cell: ({ row }) => (
          <div className="min-w-0">
            <div className="text-sm font-semibold text-fg break-words">
              {row.original.faculty}
            </div>
            <div className="text-[11px] text-fg-muted tabular-nums">
              {row.original.apcExecutedCount} APC ·{' '}
              {row.original.translationsNominalCount} ENAGO nominales
            </div>
          </div>
        ),
      },
      {
        id: 'inversion_auditada',
        header: 'Inversión Auditada',
        accessorFn: (r) => r.totalAuditedCOP,
        cell: ({ row }) => (
          <div className="text-right tabular-nums">
            <div className="font-mono text-xs sm:text-sm font-semibold text-fg">
              {formatCOP(row.original.totalAuditedCOP)}
            </div>
            <div className="font-mono text-[11px] text-fg-muted">
              APC {formatCompactCOP(row.original.apcExecutedCOP)}
            </div>
          </div>
        ),
      },
      {
        id: 'consolidado_scopus',
        header: 'Consolidado Scopus',
        accessorFn: (r) => r.consolidatedTotalCOP,
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="text-right tabular-nums space-y-0.5">
              <div className="font-mono text-xs sm:text-sm font-semibold text-success">
                {formatCOP(r.consolidatedTotalCOP)}
              </div>
              <div className="font-mono text-[11px] text-fg-muted">
                {r.returnPct.toFixed(1)}% retorno ·{' '}
                {r.consolidatedApcCount + r.translationsConfirmedCount} pub.
              </div>
            </div>
          );
        },
      },
      {
        id: 'sin_afid',
        header: 'Sin AF-ID',
        accessorFn: (r) => r.missingAfidCOP,
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="text-right tabular-nums">
              {r.missingAfidCount > 0 ? (
                <>
                  <div className="font-mono text-xs font-semibold text-warning">
                    {formatCOP(r.missingAfidCOP)}
                  </div>
                  <div className="text-[11px] text-fg-muted">
                    {r.missingAfidCount} caso{r.missingAfidCount === 1 ? '' : 's'}
                  </div>
                </>
              ) : (
                <span className="font-mono text-xs text-fg-subtle">$ 0</span>
              )}
            </div>
          );
        },
      },
      {
        id: 'watchlist_apc',
        header: 'APC No Indexado',
        accessorFn: (r) => r.watchlistCOP,
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="text-right tabular-nums">
              {r.watchlistCount > 0 ? (
                <>
                  <div className="font-mono text-xs font-semibold text-fg">
                    {formatCOP(r.watchlistCOP)}
                  </div>
                  <div className="text-[11px] text-fg-muted">
                    {r.watchlistCount} caso{r.watchlistCount === 1 ? '' : 's'}
                    {r.discontinuedCOP > 0
                      ? ` · Desc. ${formatCompactCOP(r.discontinuedCOP)}`
                      : ''}
                  </div>
                </>
              ) : (
                <span className="font-mono text-xs text-fg-subtle">$ 0</span>
              )}
            </div>
          );
        },
      },
      {
        id: 'enago_nominal',
        header: 'ENAGO 2024–2026',
        accessorFn: (r) => r.translationsNominalCOP,
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="text-right tabular-nums">
              <div className="font-mono text-xs font-semibold text-fg">
                {formatCOP(r.translationsNominalCOP)}
              </div>
              <div className="text-[11px] text-fg-muted">
                {r.translationsConfirmedCount} ok · {r.translationsSuggestedCount} sug. ·{' '}
                {r.translationsOverdueCount} rez.
              </div>
            </div>
          );
        },
      },
      {
        id: 'acciones',
        header: 'Auditar Facultad',
        cell: ({ row }) => {
          const fac = row.original.faculty;
          return (
            <div
              data-stack-full="true"
              className="w-full flex flex-wrap items-center justify-end gap-1.5"
            >
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setFacultyFilter(fac);
                  setActiveTab('afid');
                }}
              >
                AF-ID
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setFacultyFilter(fac);
                  setActiveTab('apc-watchlist');
                }}
              >
                APC
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  setFacultyFilter(fac);
                  setActiveTab('traducciones');
                }}
              >
                ENAGO
              </Button>
            </div>
          );
        },
      },
    ],
    [],
  );

  /* ─── Tab 2 Columns & KPIs: Recuperación AF-ID ─────────────────────────── */

  const afidKpiItems = useMemo<MetrikKpiItem[]>(() => {
    const isCountMode = afidScopeFilter === 'PRODUCCION_SIN_APC' || hidePrices;
    return [
      {
        id: 'afid-activos',
        label:
          afidScopeFilter === 'PRODUCCION_SIN_APC'
            ? 'Publicaciones sin APC sin AF-ID'
            : hidePrices
              ? 'Publicaciones sin AF-ID'
              : 'Publicaciones y Capital sin AF-ID',
        value: isCountMode
          ? `${formatInt(afidStats.activeCount)} art.`
          : formatCOP(afidStats.activeCOP),
        badge: {
          text: isCountMode
            ? `${formatInt(afidStats.activeCites)} citas`
            : `${afidStats.activeCount} art.`,
          tone: 'danger',
        },
        hint:
          afidScopeFilter === 'TODOS_ALCANCES'
            ? `${afidStats.activeApcCount} con apoyo APC + ${afidStats.activeGeneralCount} general · ${formatInt(afidStats.activeCites)} citas recuperables`
            : `${afidStats.activeCount} publicaciones · ${formatInt(afidStats.activeCites)} citas Scopus en riesgo`,
        icon: <ShieldAlert aria-hidden="true" />,
        active: afidFilter === 'ACTIVOS',
        onClick: () => setAfidFilter('ACTIVOS'),
      },
      {
        id: 'afid-homonimia',
        label: 'Homonimia USB Caracas (60026438)',
        value: isCountMode
          ? `${formatInt(afidStats.homonimiaCount)} art.`
          : formatCOP(afidStats.homonimiaCOP),
        badge: {
          text: `${afidStats.homonimiaCount} casos`,
          tone: 'warning',
        },
        hint: `${formatInt(afidStats.homonimiaCites)} citas desviadas a Universidad Simón Bolívar de Venezuela`,
        icon: <Building2 aria-hidden="true" />,
        active: afidFilter === 'HOMONIMIA_USB_VENEZUELA',
        onClick: () => setAfidFilter('HOMONIMIA_USB_VENEZUELA'),
      },
      {
        id: 'afid-tramite',
        label: 'En Trámite Autor / Elsevier',
        value: isCountMode
          ? `${formatInt(afidStats.inProgressCount)} art.`
          : formatCOP(afidStats.inProgressCOP),
        badge: {
          text: `${afidStats.inProgressCount} casos`,
          tone: 'info',
        },
        hint: 'Con solicitud al autor o ticket institucional en Scopus Support',
        icon: <Clock aria-hidden="true" />,
        active: afidFilter === 'EN_TRAMITE',
        onClick: () => setAfidFilter('EN_TRAMITE'),
      },
      {
        id: 'afid-recuperados',
        label: 'Recuperados y Verificados',
        value: isCountMode
          ? `${formatInt(afidStats.recoveredCount)} art.`
          : formatCOP(afidStats.recoveredCOP),
        badge: {
          text: `${afidStats.recoveredCount} casos`,
          tone: 'success',
        },
        hint: 'Confirmados con AF-ID 60106970 / 60112687 en Elsevier API',
        icon: <CheckCircle2 aria-hidden="true" />,
        active: afidFilter === 'RECUPERADO_VERIFICADO',
        onClick: () => setAfidFilter('RECUPERADO_VERIFICADO'),
      },
    ];
  }, [afidStats, afidFilter, afidScopeFilter, hidePrices]);

  const afidChipItems = useMemo<MetrikChipFilterItem<AfidFilterKey>[]>(
    () => [
      { value: 'ACTIVOS', label: 'Pendientes sin AF-ID', count: afidStats.activeCount },
      {
        value: 'HOMONIMIA_USB_VENEZUELA',
        label: 'Homonimia USB Caracas',
        count: afidStats.homonimiaCount,
      },
      {
        value: 'AFID_TEMPORAL',
        label: 'AF-ID Temporal / Externo',
        count: afidStats.temporalCount,
      },
      { value: 'MDPI', label: 'Editorial MDPI', count: afidStats.mdpiCount },
      { value: 'EN_TRAMITE', label: 'En trámite', count: afidStats.inProgressCount },
      {
        value: 'RECUPERADO_VERIFICADO',
        label: 'Recuperados',
        count: afidStats.recoveredCount,
      },
      { value: 'TODOS', label: 'Todos', count: afidStats.totalCount },
    ],
    [afidStats],
  );

  const searchAfidFn = useCallback((row: AfidRecoveryItem, q: string) => {
    const hay = normalizeSearch(
      [
        row.title,
        row.author_name,
        row.faculty_name,
        row.campus,
        row.journal,
        row.scopus_eid,
        row.scopus_doi,
        row.scopus_author_id,
        row.elsevier_ticket_code,
        row.scopus_afid_audit?.articleIndexedAffiliation,
        row.literal_affiliation_evidence,
      ]
        .filter(Boolean)
        .join(' '),
    );
    return normalizeSearch(q)
      .split(' ')
      .filter(Boolean)
      .every((t) => hay.includes(t));
  }, []);

  const afidColumns = useMemo<ColumnDef<AfidRecoveryItem>[]>(
    () => [
      {
        id: 'publicacion',
        header: 'Artículo Indexado y Metadatos',
        accessorFn: (r) => r.title,
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div className="min-w-0 max-w-lg space-y-1">
              <div className="text-xs sm:text-sm font-semibold text-fg leading-snug break-words">
                {item.title}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-fg-muted tabular-nums">
                <span>{item.journal || 'Revista Scopus'}</span>
                <span>({item.year})</span>
                {item.quartile ? (
                  <Badge tone={getQuartileTone(item.quartile)} size="sm">
                    {item.quartile}
                  </Badge>
                ) : null}
                {item.isMdpi ? (
                  <Badge tone="info" size="sm">
                    MDPI
                  </Badge>
                ) : null}
              </div>
              <div className="font-mono text-[11px] text-fg-subtle break-all tabular-nums">
                {item.scopus_eid || 'Sin EID'}
                {item.scopus_doi ? ` · DOI: ${item.scopus_doi}` : ''}
              </div>
            </div>
          );
        },
      },
      {
        id: 'autor',
        header: 'Autor y Sede',
        accessorFn: (r) => r.author_name,
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div className="min-w-0 space-y-0.5">
              <div className="text-sm font-semibold text-fg break-words">
                {item.author_name}
              </div>
              <div className="text-xs text-fg-muted break-words">
                {item.faculty_name} · {item.campus}
              </div>
              {item.scopus_author_id ? (
                <div className="font-mono text-[11px] text-fg-subtle tabular-nums">
                  AU-ID {item.scopus_author_id}
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'diagnostico_afid',
        header: 'Filiación Detectada vs Meta',
        accessorFn: (r) => r.issueCategory,
        cell: ({ row }) => {
          const item = row.original;
          const isHom = item.issueCategory === 'HOMONIMIA_USB_VENEZUELA';
          const targetAfid =
            item.target_afid || (item.campus === 'Cúcuta' ? '60112687' : '60106970');
          const litEv = getAfidLiteralEvidence(item);
          return (
            <div className="min-w-0 max-w-xs space-y-1">
              <Badge tone={isHom ? 'warning' : 'danger'} size="sm">
                {isHom ? 'Homonimia USB Caracas' : 'AF-ID Temporal / Otro'}
              </Badge>
              {item.scopus_afid_audit?.articleIndexedAffiliation ? (
                <div className="text-[11px] text-fg-muted line-clamp-2 break-words">
                  {item.scopus_afid_audit.articleIndexedAffiliation}
                </div>
              ) : null}
              {litEv ? (
                <div className="text-[10.5px] text-fg-subtle line-clamp-1 break-words">
                  Impreso: {litEv}
                </div>
              ) : null}
              <div className="font-mono text-[11px] font-medium text-primary tabular-nums">
                Meta AF-ID: {targetAfid} ({item.campus})
              </div>
            </div>
          );
        },
      },
      {
        id: 'inversion_impacto',
        header: hidePrices ? 'Alcance y Citas Scopus' : 'Alcance, APC y Citas',
        accessorFn: (r) => (hidePrices ? r.citations : r.paid_cop),
        cell: ({ row }) => {
          const item = row.original;
          const isGeneral = isNonApcGeneralScope(item);
          return (
            <div className="text-right tabular-nums space-y-1">
              {isGeneral ? (
                <div>
                  <Badge tone="info" size="sm">
                    Sin APC · General
                  </Badge>
                </div>
              ) : hidePrices ? (
                <div>
                  <Badge tone="primary" size="sm">
                    Con Apoyo APC
                  </Badge>
                </div>
              ) : (
                <div className="font-mono text-xs sm:text-sm font-semibold text-fg">
                  {formatCOP(item.paid_cop)}
                </div>
              )}
              <div className="font-mono text-[11px] text-fg-muted">
                {formatInt(item.citations)} citas Scopus
              </div>
            </div>
          );
        },
      },
      {
        id: 'estado_recuperacion',
        header: 'Estado',
        accessorFn: (r) => r.recovery_status,
        cell: ({ row }) => {
          const item = row.original;
          const st = AFID_STATUS_META[item.recovery_status] || {
            label: item.recovery_status,
            tone: 'neutral' as MetrikBadgeTone,
          };
          return (
            <div className="min-w-0 space-y-1">
              <Badge tone={st.tone} size="sm" dot>
                {st.label}
              </Badge>
              {item.elsevier_ticket_code ? (
                <div className="font-mono text-[11px] text-info">
                  Ticket: {item.elsevier_ticket_code}
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'acciones',
        header: 'Acciones',
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div
              data-stack-full="true"
              className="w-full flex flex-wrap items-center justify-end gap-1.5"
            >
              <Button
                type="button"
                size="sm"
                variant="secondary"
                leftIcon={<Copy aria-hidden="true" />}
                onClick={() =>
                  void copyTextToClipboard(
                    buildElsevierSupportTemplate(item),
                    'Solicitud en inglés para Elsevier Support',
                  )
                }
              >
                Copiar ticket
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => openAfidSheet(item)}
              >
                Gestionar
              </Button>
            </div>
          );
        },
      },
    ],
    [copyTextToClipboard, openAfidSheet, hidePrices],
  );

  /* ─── Tab 3 Columns & KPIs: Watchlist APC ──────────────────────────────── */

  const watchKpiItems = useMemo<MetrikKpiItem[]>(
    () => [
      {
        id: 'watch-total',
        label: 'Total APC Pendientes de Scopus',
        value: hidePrices
          ? `${formatInt(watchStats.totalCount)} art.`
          : formatCOP(watchStats.totalCOP),
        badge: {
          text: hidePrices
            ? 'Pendientes Scopus'
            : `${watchStats.totalCount} pagos`,
          tone: 'neutral',
        },
        hint: 'Artículos con apoyo APC aún no localizados en producción Scopus',
        icon: <BookOpen aria-hidden="true" />,
        active: watchFilter === 'TODAS',
        onClick: () => setWatchFilter('TODAS'),
      },
      {
        id: 'watch-dimensions',
        label: 'Publicados en Dimensions AI',
        value: hidePrices
          ? `${formatInt(watchStats.dimensionsFoundCount)} art.`
          : formatCOP(watchStats.dimensionsFoundCOP),
        badge: {
          text: hidePrices
            ? 'Con DOI activo'
            : `${watchStats.dimensionsFoundCount} con DOI`,
          tone: 'info',
        },
        hint: 'Ya salieron publicados con DOI antes de indexarse en Scopus',
        icon: <Target aria-hidden="true" />,
        active: watchFilter === 'EN_DIMENSIONS',
        onClick: () => setWatchFilter('EN_DIMENSIONS'),
      },
      {
        id: 'watch-vigentes',
        label: 'Revistas Vigentes (Recuperables)',
        value: hidePrices
          ? `${formatInt(watchStats.activeCount)} art.`
          : formatCOP(watchStats.activeCOP),
        badge: {
          text: hidePrices
            ? 'Cobertura activa'
            : `${watchStats.activeCount} casos`,
          tone: 'success',
        },
        hint: 'Revistas con cobertura activa en Scopus (tránsito o rezago)',
        icon: <ShieldCheck aria-hidden="true" />,
        active: watchFilter === 'VIGENTES',
        onClick: () => setWatchFilter('VIGENTES'),
      },
      {
        id: 'watch-descontinuadas',
        label: 'Revistas Descontinuadas',
        value: hidePrices
          ? `${formatInt(watchStats.discontinuedCount)} art.`
          : formatCOP(watchStats.discontinuedCOP),
        badge: {
          text: hidePrices
            ? `${watchStats.postCutoffCount} post-corte`
            : `${watchStats.discontinuedCount} casos`,
          tone: 'danger',
        },
        hint: `${watchStats.postCutoffCount} post-corte · ${Math.max(0, watchStats.discontinuedCount - watchStats.postCutoffCount)} pre-corte`,
        icon: <AlertTriangle aria-hidden="true" />,
        active: watchFilter === 'DESCONTINUADAS',
        onClick: () => setWatchFilter('DESCONTINUADAS'),
      },
      {
        id: 'watch-seguimiento',
        label: 'Con Seguimiento Activo',
        value: hidePrices
          ? `${formatInt(watchStats.trackedCount)} art.`
          : formatCOP(watchStats.trackedCOP),
        badge: {
          text: hidePrices ? 'En gestión' : `${watchStats.trackedCount} casos`,
          tone: 'info',
        },
        hint: 'Casos con requerimiento al docente, galeras o descargo forense',
        icon: <Award aria-hidden="true" />,
        active: watchFilter === 'CON_SEGUIMIENTO',
        onClick: () => setWatchFilter('CON_SEGUIMIENTO'),
      },
    ],
    [watchStats, watchFilter, hidePrices],
  );

  const watchChipItems = useMemo<MetrikChipFilterItem<WatchFilterKey>[]>(
    () => [
      { value: 'TODAS', label: 'Todas', count: watchStats.totalCount },
      {
        value: 'EN_DIMENSIONS',
        label: 'Ya publicados en Dimensions AI',
        count: watchStats.dimensionsFoundCount,
      },
      {
        value: 'VIGENTES',
        label: 'Revistas Vigentes (Recuperables)',
        count: watchStats.activeCount,
      },
      {
        value: 'DESCONTINUADAS',
        label: 'Revistas Descontinuadas (Pre/Post corte)',
        count: watchStats.discontinuedCount,
      },
      {
        value: 'CON_SEGUIMIENTO',
        label: 'Con seguimiento activo',
        count: watchStats.trackedCount,
      },
    ],
    [watchStats],
  );

  const searchWatchArticleFn = useCallback((row: ApcWatchlistItem, q: string) => {
    const hay = normalizeSearch(
      [
        row.title,
        row.authorName,
        row.cedula,
        row.faculty,
        row.journal,
        row.journalAudit?.officialTitle,
        row.issn,
        row.forensicBucket,
        row.tracking?.reportedDoi,
        row.dimensionsAudit?.doi,
        row.dimensionsAudit?.journalTitle,
      ]
        .filter(Boolean)
        .join(' '),
    );
    return normalizeSearch(q)
      .split(' ')
      .filter(Boolean)
      .every((t) => hay.includes(t));
  }, []);

  const watchArticleColumns = useMemo<ColumnDef<ApcWatchlistItem>[]>(
    () => [
      {
        id: 'articulo',
        header: 'Artículo e Investigador',
        accessorFn: (r) => r.title,
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div className="min-w-0 max-w-md space-y-1">
              <div className="text-xs sm:text-sm font-semibold text-fg leading-snug break-words">
                {item.title}
              </div>
              <div className="text-xs text-fg-muted break-words">
                <span className="font-medium text-fg">{item.authorName}</span> ·{' '}
                {item.faculty}
              </div>
              <div className="font-mono text-[11px] text-fg-subtle tabular-nums">
                Vigencia {item.year}
                {item.paidDate ? ` (${String(item.paidDate).slice(0, 10)})` : ''}
              </div>
            </div>
          );
        },
      },
      {
        id: 'revista',
        header: 'Revista y Cobertura Scopus',
        accessorFn: (r) => r.journalAudit?.officialTitle || r.journal || '',
        cell: ({ row }) => {
          const item = row.original;
          const ja = item.journalAudit;
          const jMeta =
            JOURNAL_STATUS_META[ja?.status || 'SIN_VERIFICAR'] ||
            JOURNAL_STATUS_META.SIN_VERIFICAR;
          return (
            <div className="min-w-0 max-w-xs space-y-1">
              <div className="text-xs font-semibold text-fg break-words">
                {ja?.officialTitle || item.journal || 'Sin revista'}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone={jMeta.tone} size="sm">
                  {jMeta.label}
                </Badge>
                <Badge tone={getQuartileTone(item.quartile)} size="sm">
                  {item.quartile}
                </Badge>
              </div>
              {ja?.discontinuedDateLabel ? (
                <div className="font-mono text-[10.5px] text-danger tabular-nums">
                  Corte Scopus: {ja.discontinuedDateLabel}
                </div>
              ) : item.issn ? (
                <div className="font-mono text-[10.5px] text-fg-subtle">
                  ISSN {item.issn}
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'diagnostico_forense',
        header: 'Diagnóstico Forense',
        accessorFn: (r) => r.forensicBucket,
        cell: ({ row }) => {
          const item = row.original;
          const fb = FORENSIC_BUCKET_META[item.forensicBucket] || {
            label: item.forensicBucket,
            shortLabel: item.forensicBucket,
            tone: 'neutral' as MetrikBadgeTone,
            guide: '',
          };
          return (
            <div className="min-w-0 space-y-1">
              <Badge tone={fb.tone} size="sm" dot>
                {fb.shortLabel}
              </Badge>
              {item.dimensionsAudit?.found ? (
                <div className="space-y-0.5 pt-0.5 tabular-nums">
                  <Badge tone="info" size="sm">
                    Publicado en Dimensions
                  </Badge>
                  {item.dimensionsAudit.doi ? (
                    <div>
                      <a
                        href={buildDoiUrl(item.dimensionsAudit.doi)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-[10.5px] text-info hover:underline break-all"
                      >
                        <span>{item.dimensionsAudit.doi}</span>
                        <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                      </a>
                    </div>
                  ) : null}
                  {(item.dimensionsAudit.citations > 0 ||
                    item.dimensionsAudit.altmetric > 0) ? (
                    <div className="font-mono text-[10.5px] text-fg-muted">
                      {item.dimensionsAudit.citations > 0
                        ? `${item.dimensionsAudit.citations} citas`
                        : ''}
                      {item.dimensionsAudit.citations > 0 &&
                      item.dimensionsAudit.altmetric > 0
                        ? ' · '
                        : ''}
                      {item.dimensionsAudit.altmetric > 0
                        ? `Altmetric ${item.dimensionsAudit.altmetric}`
                        : ''}
                    </div>
                  ) : null}
                </div>
              ) : null}
              {item.journalAudit?.hijackAlert ? (
                <div className="text-[11px] font-medium text-warning">
                  Verificar dominio (alerta clonación)
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'seguimiento',
        header: 'Seguimiento Operativo',
        accessorFn: (r) => r.tracking?.trackingStatus || 'PENDIENTE_REVISION',
        cell: ({ row }) => {
          const item = row.original;
          const tr =
            WATCH_TRACKING_META[item.tracking?.trackingStatus] ||
            WATCH_TRACKING_META.SIN_GESTION;
          return (
            <div className="min-w-0 space-y-1">
              <Badge tone={tr.tone} size="sm">
                {tr.label}
              </Badge>
              {item.tracking?.reportedDoi ? (
                <div className="font-mono text-[10.5px] text-info break-all">
                  DOI: {item.tracking.reportedDoi}
                </div>
              ) : null}
              {(item.reminderCount ?? item.tracking?.reminderCount ?? 0) > 0 &&
              (item.lastReminderAt || item.tracking?.lastReminderAt) ? (
                <div className="font-mono text-[10.5px] text-fg-subtle tabular-nums">
                  Últ. recordatorio:{' '}
                  {String(
                    item.lastReminderAt || item.tracking?.lastReminderAt || '',
                  ).slice(0, 10)}
                </div>
              ) : null}
            </div>
          );
        },
      },
      ...(!hidePrices
        ? [
            {
              id: 'monto_apc',
              header: 'Monto Pagado',
              accessorFn: (r: ApcWatchlistItem) => r.paidCOP,
              cell: ({ row }: { row: { original: ApcWatchlistItem } }) => (
                <div className="text-right font-mono text-xs sm:text-sm font-semibold text-fg tabular-nums">
                  {formatCOP(row.original.paidCOP)}
                </div>
              ),
            } satisfies ColumnDef<ApcWatchlistItem>,
          ]
        : []),
      {
        id: 'acciones',
        header: 'Acciones',
        cell: ({ row }) => {
          const item = row.original;
          const remCount =
            item.reminderCount ?? item.tracking?.reminderCount ?? 0;
          return (
            <div
              data-stack-full="true"
              className="w-full flex flex-wrap items-center justify-end gap-1.5"
            >
              {canEdit ? (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  leftIcon={<Bell aria-hidden="true" />}
                  loading={sendingWatchReminderId === item.id}
                  onClick={() => void handleSendWatchReminder(item)}
                  className="tabular-nums"
                >
                  {remCount > 0 ? `Recordado (${remCount})` : 'Recordar'}
                </Button>
              ) : null}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => openWatchSheet(item)}
              >
                Gestionar
              </Button>
            </div>
          );
        },
      },
    ],
    [
      hidePrices,
      canEdit,
      sendingWatchReminderId,
      handleSendWatchReminder,
      openWatchSheet,
    ],
  );

  const watchJournalColumns = useMemo<ColumnDef<ApcJournalSummaryItem>[]>(
    () => [
      {
        id: 'revista',
        header: 'Revista Auditada',
        accessorFn: (r) => r.officialTitle,
        cell: ({ row }) => {
          const j = row.original;
          return (
            <div className="min-w-0 max-w-md space-y-0.5">
              <div className="text-xs sm:text-sm font-semibold text-fg break-words">
                {j.officialTitle}
              </div>
              <div className="text-xs text-fg-muted">
                {j.publisher || 'Editorial no especificada'}
                {j.issns.length > 0 ? ` · ISSN ${j.issns.join(', ')}` : ''}
              </div>
            </div>
          );
        },
      },
      {
        id: 'estado_scopus',
        header: 'Estado en Scopus',
        accessorFn: (r) => r.status,
        cell: ({ row }) => {
          const j = row.original;
          const st =
            JOURNAL_STATUS_META[j.status] || JOURNAL_STATUS_META.SIN_VERIFICAR;
          return (
            <div className="min-w-0 space-y-1 tabular-nums">
              <Badge tone={st.tone} size="sm" dot>
                {st.label}
              </Badge>
              {j.discontinuedDateLabel ? (
                <div className="font-mono text-[11px] text-danger">
                  Corte: {j.discontinuedDateLabel}
                </div>
              ) : j.citeScoreCurrent ? (
                <div className="font-mono text-[11px] text-fg-muted">
                  CiteScore: {j.citeScoreCurrent}
                  {j.citeScoreTracker ? ` · Tracker: ${j.citeScoreTracker}` : ''}
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'casos',
        header: 'Artículos (Pre / Post Corte)',
        accessorFn: (r) => r.articlesCount,
        cell: ({ row }) => {
          const j = row.original;
          return (
            <div className="text-right tabular-nums space-y-0.5">
              <div className="font-mono text-xs font-semibold text-fg">
                {j.articlesCount} artículo{j.articlesCount === 1 ? '' : 's'}
              </div>
              {j.status === 'DESCONTINUADA_SCOPUS' ? (
                <div className="text-[11px] text-fg-muted">
                  {j.paidBeforeCutoffCount} pre-corte · {j.paidAfterCutoffCount}{' '}
                  post-corte
                </div>
              ) : (
                <div className="text-[11px] text-fg-muted">
                  Años: {j.years.join(', ')}
                </div>
              )}
            </div>
          );
        },
      },
      ...(!hidePrices
        ? [
            {
              id: 'total_cop',
              header: 'Inversión Acumulada',
              accessorFn: (r: ApcJournalSummaryItem) => r.totalCOP,
              cell: ({ row }: { row: { original: ApcJournalSummaryItem } }) => (
                <div className="text-right font-mono text-xs sm:text-sm font-semibold text-fg tabular-nums">
                  {formatCOP(row.original.totalCOP)}
                </div>
              ),
            } satisfies ColumnDef<ApcJournalSummaryItem>,
          ]
        : []),
      {
        id: 'acciones',
        header: 'Acciones',
        cell: ({ row }) => {
          const j = row.original;
          return (
            <div
              data-stack-full="true"
              className="w-full flex flex-wrap items-center justify-end gap-1.5"
            >
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setWatchJournalKey(j.key);
                  setWatchViewMode('articulos');
                }}
              >
                Ver artículos
              </Button>
              {j.scopusSourceUrl ? (
                <Button
                  asChild
                  size="sm"
                  variant="ghost"
                  rightIcon={<ExternalLink aria-hidden="true" />}
                >
                  <a href={j.scopusSourceUrl} target="_blank" rel="noreferrer">
                    Scopus
                  </a>
                </Button>
              ) : null}
            </div>
          );
        },
      },
    ],
    [hidePrices],
  );

  /* ─── Loading & Error States ───────────────────────────────────────────── */

  if (loading && !data) {
    return (
      <MetrikPageShell>
        <Suspense fallback={null}>
          <AuditoriaUrlTabSync onTabChange={setActiveTab} />
        </Suspense>
        <MetrikLoadingState kpiCount={4} rows={6} />
      </MetrikPageShell>
    );
  }

  if (loadError && !data) {
    return (
      <MetrikPageShell>
        <Suspense fallback={null}>
          <AuditoriaUrlTabSync onTabChange={setActiveTab} />
        </Suspense>
        <MetrikPageHeader
          eyebrow="GOBERNANZA Y RETORNO DE INVERSIÓN CIENTÍFICA · UNISIMÓN"
          title={
          isMarioTwoTab
            ? 'Auditoría y Retorno Scopus'
            : 'Auditoría y Retorno (APC + Traducciones)'
        }
          description="Trazabilidad institucional de normalización AF-ID e indexación en Scopus."
        />
        <MetrikErrorState
          title="No fue posible abrir el módulo de Auditoría y Retorno"
          message={loadError}
          onRetry={() => void loadAuditData(true)}
        />
      </MetrikPageShell>
    );
  }

  if (!data || !gs) {
    return null;
  }

  return (
    <MetrikPageShell>
      <Suspense fallback={null}>
        <AuditoriaUrlTabSync onTabChange={setActiveTab} />
      </Suspense>
      {/* 1. Cabecera Ejecutiva */}
      <MetrikPageHeader
        eyebrow={
          isLibraryDirectorProfile
            ? 'DIRECCIÓN DE BIBLIOTECA · ADMINISTRACIÓN SCOPUS (IPW)'
            : isMarioTwoTab
              ? 'AUDITORÍA DE FILIACIÓN Y COBERTURA SCOPUS · UNISIMÓN'
              : 'GOBERNANZA Y RETORNO DE INVERSIÓN CIENTÍFICA · UNISIMÓN'
        }
        badgeText={
          isLibraryDirectorProfile
            ? 'Gestión Scopus · AF-ID y Cobertura'
            : isMarioTwoTab
              ? 'Vista Analítica Scopus'
              : canEdit
                ? 'Modo Gestión Activa'
                : 'Vista Ejecutiva'
        }
        badgeTone={canEditAfid ? 'primary' : 'info'}
        title={
          isMarioTwoTab
            ? 'Auditoría y Retorno Scopus'
            : 'Auditoría y Retorno (APC + Traducciones)'
        }
        description={
          isMarioTwoTab
            ? 'Gestión centralizada de solicitudes de normalización de filiación institucional (AF-ID 60106970 Barranquilla · 60112687 Cúcuta) y seguimiento de artículos pendientes de indexación en Elsevier Scopus.'
            : 'Trazabilidad patrimonial sobre pagos APC y traducciones ENAGO: recuperación de filiación institucional AF-ID en Scopus, seguimiento de artículos pendientes, revistas descontinuadas y conciliación bilingüe Español ↔ Inglés.'
        }
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={refreshing}
              leftIcon={<RefreshCw aria-hidden="true" />}
              onClick={() => void handleManualRefresh()}
            >
              Actualizar
            </Button>
            {canEdit ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                loading={runningVigiaNow}
                leftIcon={<ShieldCheck aria-hidden="true" />}
                onClick={() => void handleRunVigiaNow()}
              >
                Ejecutar Vigía Semanal
              </Button>
            ) : null}
            {canEdit || canEditWatchlist ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={syncingDimensionsAudit}
                leftIcon={<Target aria-hidden="true" />}
                onClick={() => void handleSyncDimensionsAudit()}
              >
                Cruzar con Dimensions AI
              </Button>
            ) : null}
            {!hidePrices ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={exportingIntegral}
                leftIcon={<FileSpreadsheet aria-hidden="true" />}
                onClick={() => void handleExportIntegralExcel()}
              >
                Exportar Excel Integral
              </Button>
            ) : null}
            <MetrikShareViewButton
              title="Auditoría y Retorno — SIGED Unisimón"
              summaryText={
                hidePrices
                  ? `${gs.totalInstitutionalMissingAfidCount ?? gs.missingAfidCount} publicaciones institucionales en gestión de normalización AF-ID (60106970 / 60112687) y ${gs.apcWatchlistTotalCount} artículos en seguimiento de indexación Scopus.`
                  : `${selectedYears.length > 0 ? `Vigencia ${formatVigenciaSelectionLabel(selectedYears)} · ` : ''}Portafolio auditado: ${formatCompactCOP(gs.totalPortfolioCOP)} · Capital recuperable en gestión: ${formatCompactCOP(gs.recoverableTotalCOP)} · ${gs.missingAfidCount} casos AF-ID · ${gs.apcWatchlistTotalCount} casos APC no indexados.`
              }
            />
          </>
        }
      />

      {/* 2. Barra Sticky Multi-Año VIGENCIA (transversal a las pestañas autorizadas) */}
      <MetrikVigenciaBar
        items={vigenciaItems}
        selectedYears={selectedYears}
        onToggleYear={(val) =>
          setSelectedYears((prev) => toggleVigenciaYear(prev, val))
        }
        onClear={() => setSelectedYears([])}
      />

      {/* 3. Tira Ejecutiva Superior + Barra Patrimonial Proporcional (exclusiva para directivos con acceso financiero) */}
      {!hidePrices ? (
        <>
          <MetrikKpiStrip columns={4} items={topKpiItems} />

          <Card className="w-full max-w-full min-w-0 rounded-xl bg-surface shadow-xs">
            <CardContent className="px-4 py-3.5 sm:px-5 sm:py-4 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="font-mono text-[10.5px] uppercase tracking-widest text-fg-subtle">
                    ESTRUCTURA PATRIMONIAL DEL PORTAFOLIO (APC + ENAGO)
                  </span>
                  <Badge tone="neutral" size="sm" className="tabular-nums">
                    {formatCOP(gs.totalPortfolioCOP)}
                  </Badge>
                  {data.lastVigiaRun?.started_at ? (
                    <Badge tone="info" size="sm" className="font-mono tabular-nums">
                      {`Último Vigía: ${String(data.lastVigiaRun.started_at).slice(0, 10)}`}
                    </Badge>
                  ) : null}
                </div>
                <span className="text-xs text-fg-muted tabular-nums">
                  {formatInt(gs.consolidatedApcCitations)} citas Scopus acumuladas en APC
                  consolidados
                </span>
              </div>
              <MetrikSegmentedBar
                segments={globalPortfolioSegments}
                ariaLabel="Composición patrimonial de pagos APC y traducciones ENAGO"
              />
            </CardContent>
          </Card>
        </>
      ) : null}

      <MetrikActiveFilterBar
        visible={facultyFilter !== 'all' || selectedYears.length > 0}
        summary={
          <span>
            {selectedYears.length > 0 ? (
              <>
                Vigencia:{' '}
                <strong>{formatVigenciaSelectionLabel(selectedYears)}</strong>
              </>
            ) : null}
            {selectedYears.length > 0 && facultyFilter !== 'all' ? ' · ' : null}
            {facultyFilter !== 'all' ? (
              <>
                Facultad: <strong>{facultyFilter}</strong>
              </>
            ) : null}
          </span>
        }
        onReset={() => {
          setFacultyFilter('all');
          setSelectedYears([]);
        }}
        resetLabel="Restablecer filtros globales"
      />

      {/* 4. Navegación Principal en 5 Pestañas */}
      <Tabs
        value={effectiveTab}
        onValueChange={(val) => setActiveTab(val as AuditTabKey)}
        className="w-full max-w-full min-w-0 space-y-4"
      >
        <MetrikScrollableTabsList>
          {!isMarioTwoTab ? (
            <TabsTrigger value="resumen">Balance Global</TabsTrigger>
          ) : null}
          <TabsTrigger value="afid" className="tabular-nums">
            {`Recuperación AF-ID (${formatInt(
              gs.totalInstitutionalMissingAfidCount ?? gs.missingAfidCount,
            )})`}
          </TabsTrigger>
          <TabsTrigger value="apc-watchlist" className="tabular-nums">
            {`APC No Indexados (${formatInt(gs.apcWatchlistTotalCount)})`}
          </TabsTrigger>
          {!isMarioTwoTab ? (
            <>
              <TabsTrigger value="traducciones" className="tabular-nums">
                {`Traducciones ENAGO (${formatInt(
                  gs.translationsNominal2024_2026Count > 0
                    ? gs.translationsNominal2024_2026Count
                    : gs.translationsTotalCount,
                )})`}
              </TabsTrigger>
              <TabsTrigger
                value="historico-descontinuadas"
                className="inline-flex items-center gap-1.5 tabular-nums"
              >
                <BookOpen className="size-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {`Histórico Descontinuadas (${formatInt(
                    data.historicalDiscontinued?.summary.discontinuedDocs ?? 0,
                  )})`}
                </span>
              </TabsTrigger>
            </>
          ) : null}
        </MetrikScrollableTabsList>

        {/* ─── PESTAÑA 1: BALANCE GLOBAL ──────────────────────────────────── */}
        <TabsContent value="resumen" className="space-y-4 min-w-0">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
            {/* Tarjeta comparativa 1: Portafolio Pagos APC */}
            <MetrikSectionCard
              eyebrow="FRENTE 1 · CARGOS POR PUBLICACIÓN"
              title="Portafolio Pagos APC"
              description={`${formatInt(gs.apcExecutedCount)} apoyos ejecutados por ${formatCOP(gs.apcExecutedCOP)}`}
              actions={
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setActiveTab('apc-watchlist')}
                >
                  Auditar APC
                </Button>
              }
            >
              <div className="space-y-3.5 min-w-0">
                <MetrikSegmentedBar
                  segments={apcCardSegments}
                  showLegend={false}
                  ariaLabel="Distribución del portafolio APC"
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 tabular-nums">
                  <div className="rounded-lg border border-border bg-bg/60 px-3 py-2.5">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                      Consolidados AF-ID Unisimón
                    </div>
                    <div className="font-display text-base font-bold text-success mt-0.5">
                      {formatCOP(gs.consolidatedApcCOP)}
                    </div>
                    <div className="text-[11px] text-fg-muted">
                      {formatInt(gs.consolidatedApcCount)} artículos ·{' '}
                      {pctStr(gs.consolidatedApcCOP, gs.apcExecutedCOP)}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveTab('afid')}
                    className="text-left rounded-lg border border-border bg-bg/60 hover:bg-surface-muted/70 px-3 py-2.5 transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                      En Scopus sin AF-ID (Recuperable)
                    </div>
                    <div className="font-display text-base font-bold text-warning mt-0.5">
                      {formatCOP(gs.missingAfidCOP)}
                    </div>
                    <div className="text-[11px] text-fg-muted">
                      {formatInt(gs.missingAfidCount)} artículos ·{' '}
                      {formatInt(gs.missingAfidCitations)} citas en riesgo
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setWatchFilter('VIGENTES');
                      setActiveTab('apc-watchlist');
                    }}
                    className="text-left rounded-lg border border-border bg-bg/60 hover:bg-surface-muted/70 px-3 py-2.5 transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                      Pendientes en Revista Vigente
                    </div>
                    <div className="font-display text-base font-bold text-info mt-0.5">
                      {formatCOP(gs.apcWatchlistActiveCOP)}
                    </div>
                    <div className="text-[11px] text-fg-muted">
                      {formatInt(gs.apcWatchlistActiveCount)} pagos en tránsito o rezago
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setWatchFilter('DESCONTINUADAS');
                      setActiveTab('apc-watchlist');
                    }}
                    className="text-left rounded-lg border border-border bg-bg/60 hover:bg-surface-muted/70 px-3 py-2.5 transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                      Revistas Descontinuadas / Otras
                    </div>
                    <div className="font-display text-base font-bold text-danger mt-0.5">
                      {formatCOP(gs.apcDiscontinuedCOP + gs.apcNonScopusCOP)}
                    </div>
                    <div className="text-[11px] text-fg-muted">
                      {formatInt(gs.apcDiscontinuedCount)} en expulsadas ·{' '}
                      {formatInt(gs.apcNonScopusCount)} no Scopus
                    </div>
                  </button>
                </div>
              </div>
            </MetrikSectionCard>

            {/* Tarjeta comparativa 2: Portafolio Traducciones ENAGO */}
            <MetrikSectionCard
              eyebrow="FRENTE 2 · TRADUCCIÓN Y ESTILO CIENTÍFICO"
              title="Portafolio Traducciones ENAGO"
              description={`${formatInt(gs.translationsTotalCount)} órdenes por ${formatCOP(gs.translationsTotalCOP)} (US$ ${formatUSD(gs.translationsTotalUSD)})`}
              actions={
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setActiveTab('traducciones')}
                >
                  Conciliar ENAGO
                </Button>
              }
            >
              <div className="space-y-3.5 min-w-0">
                <MetrikSegmentedBar
                  segments={enagoCardSegments}
                  showLegend={false}
                  ariaLabel="Distribución del portafolio de traducciones ENAGO"
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 tabular-nums">
                  <button
                    type="button"
                    onClick={() => setActiveTab('traducciones')}
                    className="text-left rounded-lg border border-border bg-bg/60 hover:bg-surface-muted/70 px-3 py-2.5 transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                      Universo Docente 2024–2026
                    </div>
                    <div className="font-display text-base font-bold text-fg mt-0.5">
                      {formatCOP(gs.translationsNominal2024_2026COP)}
                    </div>
                    <div className="text-[11px] text-fg-muted">
                      {formatInt(gs.translationsNominal2024_2026Count)} órdenes ·{' '}
                      {formatInt(gs.consolidatedTranslationsCount)} en Scopus
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('traducciones')}
                    className="text-left rounded-lg border border-primary/35 bg-primary-soft/25 hover:bg-primary-soft/40 px-3 py-2.5 transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                      Sugerencias Bilingües ES ↔ EN
                    </div>
                    <div className="font-display text-base font-bold text-primary mt-0.5">
                      {formatCOP(gs.translationsSuggestedMatchCOP)}
                    </div>
                    <div className="text-[11px] text-fg-muted">
                      {formatInt(gs.translationsSuggestedMatchCount)} hallazgos listos
                      para confirmar
                    </div>
                  </button>

                  <div className="rounded-lg border border-border bg-bg/60 px-3 py-2.5">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                      Exentos Institucionales OJS
                    </div>
                    <div className="font-display text-base font-bold text-fg mt-0.5">
                      {formatCOP(gs.exemptTranslationsCOP)}
                    </div>
                    <div className="text-[11px] text-fg-muted">
                      {formatInt(gs.exemptTranslationsCount)} órdenes (Revistas propias
                      OJS / UNESCO)
                    </div>
                  </div>

                  <div className="rounded-lg border border-border bg-bg/60 px-3 py-2.5">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                      Histórico Pre-Nominal 2021–2023
                    </div>
                    <div className="font-display text-base font-bold text-fg-muted mt-0.5">
                      {formatCOP(gs.historicPreNominalTranslationsCOP)}
                    </div>
                    <div className="text-[11px] text-fg-muted">
                      {formatInt(gs.historicPreNominalTranslationsCount)} órdenes sin
                      título en factura
                    </div>
                  </div>
                </div>
              </div>
            </MetrikSectionCard>
          </div>

          {/* Indicador de Doble Inversión (Traducción + APC) */}
          <Card className="w-full max-w-full min-w-0 rounded-xl border border-info/35 bg-info-soft/25 shadow-xs">
            <CardContent className="px-4 py-3.5 sm:px-5 sm:py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <span
                  aria-hidden="true"
                  className="mt-0.5 inline-flex size-8 items-center justify-center rounded-lg bg-surface border border-border text-info shrink-0"
                >
                  <Layers className="size-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[10.5px] uppercase tracking-widest text-fg-subtle">
                      TRAZABILIDAD CRUZADA DE EXPEDIENTES
                    </span>
                    <Badge tone="accent" size="sm" className="tabular-nums">
                      {`${formatInt(gs.doubleInvestedCount)} artículos`}
                    </Badge>
                  </div>
                  <div className="font-display text-sm sm:text-base font-semibold text-fg tabular-nums">
                    Doble Inversión Científica (Traducción ENAGO + Pago APC):{' '}
                    <span className="text-info">{formatCOP(gs.doubleInvestedCOP)}</span>
                  </div>
                  <p className="text-xs text-fg-muted">
                    Manuscritos que recibieron simultáneamente traducción/edición en ENAGO
                    y financiación de cargos APC sobre el mismo expediente científico.
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                leftIcon={<Languages aria-hidden="true" />}
                onClick={() => setActiveTab('traducciones')}
                className="bg-surface shrink-0"
              >
                Ver en Traducciones
              </Button>
            </CardContent>
          </Card>

          {/* Gráfico Recharts + Cross-Filter por Facultad */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-w-0">
            <div className="lg:col-span-8 min-w-0">
              <MetrikSectionCard
                eyebrow="COMPARATIVO PATRIMONIAL POR FACULTAD"
                title="Consolidado vs Recuperable vs Revistas Descontinuadas (Millones COP)"
                description="Contraste del capital ya acreditado en Scopus frente al capital recuperable en gestión y siniestros en fuentes descontinuadas."
              >
                <div className="h-64 sm:h-72 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={enrichedFaculties}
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
                          `$ ${Number(val ?? 0).toFixed(1)} M COP`,
                          String(name),
                        ]}
                        labelFormatter={(label, payload) => {
                          const first = payload?.[0]?.payload as
                            | EnrichedFacultyChartRow
                            | undefined;
                          return first?.faculty ?? String(label);
                        }}
                      />
                      <Legend />
                      <Bar
                        dataKey="consolidatedM"
                        name="Consolidado Scopus"
                        fill={METRIK_CHART_COLORS.teal}
                        radius={[0, 3, 3, 0]}
                      />
                      <Bar
                        dataKey="recoverableM"
                        name="Recuperable en Gestión"
                        fill={METRIK_CHART_COLORS.blue}
                        radius={[0, 3, 3, 0]}
                      />
                      <Bar
                        dataKey="discontinuedM"
                        name="Revistas Descontinuadas"
                        fill={METRIK_CHART_COLORS.coral}
                        radius={[0, 3, 3, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </MetrikSectionCard>
            </div>

            <div className="lg:col-span-4 min-w-0">
              <MetrikCrossFilterCard
                eyebrow="FILTRO TRANSVERSAL"
                title="Concentración por Unidad Oficial"
                icon={<Building2 aria-hidden="true" />}
                rows={facultyCrossRows}
                selectedId={facultyFilter === 'all' ? null : facultyFilter}
                onSelect={(fac) =>
                  setFacultyFilter((prev) => (prev === fac ? 'all' : fac))
                }
              />
            </div>
          </div>

          {/* Tabla de las 6 Facultades Oficiales */}
          <MetrikSectionCard
            eyebrow="MATRIZ EJECUTIVA POR UNIDAD ACADÉMICA"
            title="Balance de Auditoría en las 6 Facultades Oficiales"
            description="Pulsa AF-ID, APC o ENAGO en cualquier fila para abrir directamente la bandeja operativa filtrada por esa facultad."
          >
            <MetrikDataTable
              columns={facultyColumns}
              data={enrichedFaculties}
              hideToolbar
              pageSize={10}
              resetKey={`faculties::${facultyFilter}::${vigenciaResetToken}`}
            />
          </MetrikSectionCard>
        </TabsContent>

        {/* ─── PESTAÑA 2: RECUPERACIÓN AF-ID ──────────────────────────────── */}
        <TabsContent value="afid" className="space-y-4 min-w-0">
          {/* Selector de Alcance + Botón de Lote Masivo Institucional Elsevier */}
          <section
            aria-label="Alcance de recuperación institucional AF-ID y paquete masivo Elsevier"
            className="rounded-xl border border-border bg-surface p-3.5 space-y-3 min-w-0 tabular-nums"
          >
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 min-w-0">
              <div className="space-y-1 min-w-0">
                <div className="font-mono text-[10.5px] uppercase tracking-widest text-fg-subtle">
                  {hidePrices
                    ? 'ALCANCE DE AUDITORÍA AF-ID SCOPUS (2018–2026) · NORMALIZACIÓN INSTITUCIONAL'
                    : 'ALCANCE DE AUDITORÍA AF-ID SCOPUS (2018–2026) · SEPARACIÓN ESTRICTA DE BALANCE APC'}
                </div>
                <p className="text-xs text-fg-muted leading-relaxed break-words">
                  {hidePrices ? (
                    <>
                      Alterna entre las publicaciones con{' '}
                      <strong className="text-fg">apoyo APC institucional</strong>{' '}
                      y la{' '}
                      <strong className="text-fg">
                        Producción General sin APC
                      </strong>{' '}
                      detectada fuera del perfil oficial, o descarga el{' '}
                      <strong className="text-fg">
                        Paquete Masivo Institucional (.xlsx + Carta EN)
                      </strong>{' '}
                      para radicar un solo trámite administrativo ante Elsevier.
                    </>
                  ) : (
                    <>
                      Alterna entre las publicaciones con{' '}
                      <strong className="text-fg">Pago APC ejecutado</strong> (que
                      integran el balance financiero de{' '}
                      <span className="font-mono text-fg">
                        {formatCompactCOP(gs.totalPortfolioCOP)}
                      </span>
                      ) y la{' '}
                      <strong className="text-fg">
                        Producción General sin APC
                      </strong>{' '}
                      detectada fuera del perfil oficial, o descarga el{' '}
                      <strong className="text-fg">
                        Paquete Masivo Institucional (.xlsx + Carta EN)
                      </strong>{' '}
                      para radicar un solo trámite administrativo ante Elsevier.
                    </>
                  )}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {canEditAfid ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    loading={huntingGlobalAfidLeaks}
                    leftIcon={<Search aria-hidden="true" />}
                    onClick={() => void handleHuntGlobalAfidLeaks()}
                  >
                    Cazar Fugas Planta Docente
                  </Button>
                ) : null}
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  leftIcon={<FileSpreadsheet aria-hidden="true" />}
                  onClick={() => setBatchKitOpen(true)}
                  className="tabular-nums"
                >
                  {`Paquete Masivo Institucional Elsevier (${formatInt(
                    batchActiveAfidItems.length,
                  )})`}
                </Button>
              </div>
            </div>

            <div
              role="group"
              aria-label="Filtrar casos AF-ID por alcance de financiación"
              className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border bg-surface-muted p-1 min-w-0"
            >
              <Button
                type="button"
                size="sm"
                variant={
                  afidScopeFilter === 'TODOS_ALCANCES' ? 'secondary' : 'ghost'
                }
                onClick={() => setAfidScopeFilter('TODOS_ALCANCES')}
                className="tabular-nums"
              >
                {`Todos (Con y Sin APC) (${formatInt(
                  afidStats.allActiveCount,
                )} · ${formatInt(afidStats.allActiveCites)} citas)`}
              </Button>
              <Button
                type="button"
                size="sm"
                variant={
                  afidScopeFilter === 'APC_FINANCIADO' ? 'secondary' : 'ghost'
                }
                onClick={() => setAfidScopeFilter('APC_FINANCIADO')}
                className="tabular-nums"
              >
                {`Con Apoyo APC (${formatInt(
                  afidStats.apcScopeActiveCount,
                )}${
                  hidePrices
                    ? ''
                    : ` · ${formatCompactCOP(afidStats.apcScopeActiveCOP)}`
                } · ${formatInt(afidStats.apcScopeActiveCites)} citas)`}
              </Button>
              <Button
                type="button"
                size="sm"
                variant={
                  afidScopeFilter === 'PRODUCCION_SIN_APC'
                    ? 'secondary'
                    : 'ghost'
                }
                onClick={() => setAfidScopeFilter('PRODUCCION_SIN_APC')}
                className="tabular-nums"
              >
                {`Producción Sin APC (${formatInt(
                  afidStats.genScopeActiveCount,
                )} · ${formatInt(afidStats.genScopeActiveCites)} citas)`}
              </Button>
            </div>
          </section>

          <MetrikKpiStrip columns={4} items={afidKpiItems} />

          <ElsevierAfidSlaGuide />

          {afidAuthorClustering.activeArticlesCount > 0 ? (
            <section
              aria-label="Priorización por investigadores con múltiples artículos pendientes"
              className="rounded-xl border border-border bg-surface p-3.5 space-y-2.5 min-w-0 tabular-nums"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <Users
                    className="size-4 text-primary shrink-0"
                    aria-hidden="true"
                  />
                  <h3 className="font-display text-xs sm:text-sm font-semibold text-fg break-words">
                    Priorización para Coordinación APC: Autores con Múltiples
                    Artículos (1 Ticket Consolidado &lt; 10 arts.)
                  </h3>
                </div>
                <Badge
                  tone="primary"
                  size="sm"
                  className="font-mono tabular-nums"
                >
                  {`${formatInt(afidAuthorClustering.activeArticlesCount)} artículos activos en ${formatInt(afidAuthorClustering.uniqueAuthorsCount)} investigadores únicos`}
                </Badge>
              </div>

              <p className="text-xs text-fg-muted leading-relaxed break-words">
                Selecciona un investigador con dos o más publicaciones pendientes
                para abrir directamente su ficha con la guía consolidada lista
                para enviar en un solo ticket oficial ante{' '}
                <span className="font-mono text-fg">
                  elsevier.support/scopus/contact
                </span>{' '}
                (<span className="font-mono text-fg">~21 días hábiles</span>).
              </p>

              {afidAuthorClustering.multiCaseAuthors.length > 0 ? (
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  {afidAuthorClustering.multiCaseAuthors.map((cluster) => (
                    <Button
                      key={cluster.key}
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => openAfidSheet(cluster.items[0])}
                      className="tabular-nums"
                    >
                      <span>{cluster.authorName}</span>
                      <span className="font-mono text-[11px] font-semibold text-primary">
                        {`· ${cluster.items.length}`}
                      </span>
                    </Button>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-fg-subtle">
                  En el filtro actual cada investigador registra 1 artículo
                  activo.
                </p>
              )}
            </section>
          ) : null}

          <MetrikSectionCard
            eyebrow="AUDITORÍA DE FILIACIÓN INSTITUCIONAL EN SCOPUS"
            title="Recuperación de AF-ID Unisimón (60106970 Barranquilla · 60112687 Cúcuta)"
            description="Publicaciones institucionales en Scopus (con pago APC y de producción general sin APC) desviadas por homonimia a USB Caracas (60026438) o indexadas bajo variantes temporales sin AF-ID canónico."
            actions={
              <>
                <div className="w-full sm:w-56 min-w-0">
                  <Label htmlFor="afid-faculty-select" className="sr-only">
                    Filtrar AF-ID por facultad
                  </Label>
                  <Select value={facultyFilter} onValueChange={setFacultyFilter}>
                    <SelectTrigger id="afid-faculty-select" className="w-full">
                      <SelectValue placeholder="Todas las facultades" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todas las facultades</SelectItem>
                      {OFFICIAL_UNISIMON_FACULTIES.map((fac) => (
                        <SelectItem key={fac} value={fac}>
                          {fac}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="w-full sm:w-40 min-w-0">
                  <Label htmlFor="afid-campus-select" className="sr-only">
                    Filtrar AF-ID por sede
                  </Label>
                  <Select
                    value={afidCampusFilter}
                    onValueChange={setAfidCampusFilter}
                  >
                    <SelectTrigger id="afid-campus-select" className="w-full">
                      <SelectValue placeholder="Ambas sedes" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Ambas sedes</SelectItem>
                      <SelectItem value="Barranquilla">Barranquilla</SelectItem>
                      <SelectItem value="Cúcuta">Cúcuta</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </>
            }
          >
            <div className="space-y-3.5 min-w-0">
              <MetrikChipFilterBar
                items={afidChipItems}
                value={afidFilter}
                onChange={setAfidFilter}
                ariaLabel="Filtros de diagnóstico AF-ID"
              />

              <MetrikDataTable
                columns={afidColumns}
                data={filteredAfidItems}
                resetKey={`afid::${afidScopeFilter}::${afidFilter}::${facultyFilter}::${afidCampusFilter}::${vigenciaResetToken}`}
                searchFn={searchAfidFn}
                searchPlaceholder="Buscar por título, autor, EID, DOI, AU-ID, filiación impresa o ticket..."
                searchAriaLabel="Buscar casos de recuperación AF-ID"
                pageSize={15}
                emptyTitle="No hay casos AF-ID con estos filtros"
                emptyDescription="Prueba cambiando el alcance, el segmento de diagnóstico, la vigencia o restableciendo la facultad."
                onClearFilters={() => {
                  setAfidScopeFilter('TODOS_ALCANCES');
                  setAfidFilter('ACTIVOS');
                  setAfidCampusFilter('all');
                  setFacultyFilter('all');
                  setSelectedYears([]);
                }}
              />
            </div>
          </MetrikSectionCard>
        </TabsContent>

        {/* ─── PESTAÑA 3: APC NO INDEXADOS (WATCHLIST) ────────────────────── */}
        <TabsContent value="apc-watchlist" className="space-y-4 min-w-0">
          <MetrikKpiStrip columns={5} items={watchKpiItems} />

          <ElsevierWatchlistAdmissibilityGuide />

          <MetrikSectionCard
            eyebrow="SEGUIMIENTO FORENSE DE REVISTAS Y PAGOS APC"
            title="Watchlist de Artículos APC No Indexados en Scopus"
            description="Diferenciación forense entre artículos en tránsito dentro de revistas activas, alertas de clonación y pagos en revistas descontinuadas antes o después de la fecha de corte."
            actions={
              <>
                <div
                  role="group"
                  aria-label="Modo de visualización Watchlist APC"
                  className="inline-flex items-center rounded-lg border border-border bg-surface-muted p-0.5"
                >
                  <Button
                    type="button"
                    size="sm"
                    variant={watchViewMode === 'articulos' ? 'secondary' : 'ghost'}
                    onClick={() => setWatchViewMode('articulos')}
                    className="tabular-nums"
                  >
                    {`Por Artículo (${formatInt(filteredWatchItems.length)})`}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={watchViewMode === 'revistas' ? 'secondary' : 'ghost'}
                    onClick={() => setWatchViewMode('revistas')}
                    className="tabular-nums"
                  >
                    {`Por Revista (${formatInt(filteredJournalSummary.length)})`}
                  </Button>
                </div>

                <div className="w-full sm:w-60 min-w-0">
                  <Label htmlFor="watch-faculty-select" className="sr-only">
                    Filtrar Watchlist APC por facultad
                  </Label>
                  <Select value={facultyFilter} onValueChange={setFacultyFilter}>
                    <SelectTrigger id="watch-faculty-select" className="w-full">
                      <SelectValue placeholder="Todas las facultades" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todas las facultades</SelectItem>
                      {OFFICIAL_UNISIMON_FACULTIES.map((fac) => (
                        <SelectItem key={fac} value={fac}>
                          {fac}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </>
            }
          >
            <div className="space-y-3.5 min-w-0">
              <MetrikChipFilterBar
                items={watchChipItems}
                value={watchFilter}
                onChange={setWatchFilter}
                ariaLabel="Filtros de cobertura y seguimiento APC"
              />

              <MetrikActiveFilterBar
                visible={watchJournalKey !== 'all'}
                summary={
                  <span>
                    Filtrando artículos de revista específica seleccionada (
                    <strong>{filteredWatchItems.length}</strong> casos)
                  </span>
                }
                onReset={() => setWatchJournalKey('all')}
                resetLabel="Mostrar todas las revistas"
              />

              {watchViewMode === 'articulos' ? (
                <MetrikDataTable
                  columns={watchArticleColumns}
                  data={filteredWatchItems}
                  resetKey={`watch-art::${watchFilter}::${facultyFilter}::${watchJournalKey}::${vigenciaResetToken}`}
                  searchFn={searchWatchArticleFn}
                  searchPlaceholder="Buscar por título, docente, revista, ISSN o DOI..."
                  searchAriaLabel="Buscar artículos en Watchlist APC"
                  pageSize={15}
                  emptyTitle="No hay artículos APC en este filtro"
                  emptyDescription="Ajusta el filtro de cobertura Scopus, la vigencia o restablece la facultad."
                  onClearFilters={() => {
                    setWatchFilter('TODAS');
                    setWatchJournalKey('all');
                    setFacultyFilter('all');
                    setSelectedYears([]);
                  }}
                />
              ) : (
                <MetrikDataTable
                  columns={watchJournalColumns}
                  data={filteredJournalSummary}
                  resetKey={`watch-jrn::${watchFilter}::${facultyFilter}::${vigenciaResetToken}`}
                  filterColumn="revista"
                  filterPlaceholder="Buscar revista o editorial..."
                  pageSize={15}
                  emptyTitle="No hay revistas con estos criterios"
                  emptyDescription="Prueba seleccionando otra categoría de estado Scopus o vigencia."
                  onClearFilters={() => {
                    setWatchFilter('TODAS');
                    setFacultyFilter('all');
                    setSelectedYears([]);
                  }}
                />
              )}
            </div>
          </MetrikSectionCard>
        </TabsContent>

        {/* ─── PESTAÑA 4: TRADUCCIONES ENAGO ──────────────────────────────── */}
        <TabsContent value="traducciones" className="min-w-0">
          <TranslationsBilingualAuditTab
            items={yearScopedTranslations}
            globalSummary={gs}
            canEdit={canEdit}
            facultyFilter={facultyFilter}
            onFacultyFilterChange={setFacultyFilter}
            onMutated={() => void loadAuditData(true)}
            selectedYears={selectedYears}
            onClearYears={() => setSelectedYears([])}
          />
        </TabsContent>

        {/* ─── PESTAÑA 5: HISTÓRICO DESCONTINUADAS ────────────────────────── */}
        <TabsContent value="historico-descontinuadas" className="min-w-0">
          <HistoricalDiscontinuedTab
            payload={data.historicalDiscontinued}
            selectedYears={selectedYears}
            onClearYears={() => setSelectedYears([])}
            facultyFilter={facultyFilter}
            onFacultyFilterChange={setFacultyFilter}
          />
        </TabsContent>
      </Tabs>

      {/* ─── SHEET 1: GESTIÓN FORENSE DE RECUPERACIÓN AF-ID ───────────────── */}
      <MetrikResponsiveSheet
        open={Boolean(selectedAfid)}
        onOpenChange={(open) => {
          if (!open) setSelectedAfidId(null);
        }}
        eyebrow={
          selectedAfid
            ? `RECUPERACIÓN AF-ID · SEDE ${selectedAfid.campus.toUpperCase()} · META ${selectedAfid.target_afid || (selectedAfid.campus === 'Cúcuta' ? '60112687' : '60106970')}`
            : 'RECUPERACIÓN AF-ID'
        }
        title={selectedAfid?.author_name || 'Caso AF-ID'}
        description={
          selectedAfid
            ? `${selectedAfid.faculty_name} · ${
                isNonApcGeneralScope(selectedAfid)
                  ? 'Producción General sin APC'
                  : hidePrices
                    ? 'Con Apoyo APC'
                    : `APC ${formatCOP(selectedAfid.paid_cop)}`
              } · ${selectedAfid.citations} citas Scopus`
            : undefined
        }
        desktopClassName="sm:max-w-2xl"
        footer={
          selectedAfid ? (
            <div className="w-full flex flex-wrap items-center justify-between gap-2">
              <MetrikNativeShareButton
                title={`Recuperación AF-ID ${selectedAfid.scopus_eid || ''} — Unisimón`}
                text={activeElsevierTemplateEn}
                label="Compartir caso"
              />
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setSelectedAfidId(null)}
                >
                  Cerrar
                </Button>
                {canEditAfid ? (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    loading={savingAfid}
                    leftIcon={<Save aria-hidden="true" />}
                    onClick={() => void handleSaveAfidRecovery()}
                  >
                    Guardar gestión
                  </Button>
                ) : null}
              </div>
            </div>
          ) : undefined
        }
      >
        {selectedAfid ? (
          <div className="space-y-4 min-w-0">
            {/* Metadatos forenses del artículo */}
            <div className="rounded-xl border border-border bg-bg/60 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge
                  tone={
                    AFID_STATUS_META[selectedAfid.recovery_status]?.tone ||
                    'neutral'
                  }
                  size="sm"
                  dot
                >
                  {AFID_STATUS_META[selectedAfid.recovery_status]?.label ||
                    selectedAfid.recovery_status}
                </Badge>
                {selectedAfid.quartile ? (
                  <Badge tone={getQuartileTone(selectedAfid.quartile)} size="sm">
                    {selectedAfid.quartile}
                  </Badge>
                ) : null}
              </div>

              <div className="text-sm font-semibold text-fg leading-snug break-words">
                {selectedAfid.title}
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-muted tabular-nums">
                <span>
                  {selectedAfid.journal || 'Revista Scopus'} ({selectedAfid.year})
                </span>
                {selectedAfid.author_email ? (
                  <span className="inline-flex items-center gap-1 font-mono text-info break-all">
                    <Mail className="size-3.5 shrink-0" aria-hidden="true" />
                    {selectedAfid.author_email}
                  </span>
                ) : null}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-xs">
                <div className="rounded-lg border border-border bg-surface p-2.5 space-y-0.5">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                    Identificadores Scopus
                  </div>
                  <div className="font-mono text-xs text-fg break-all tabular-nums">
                    EID: {selectedAfid.scopus_eid || 'N/D'}
                  </div>
                  <div className="font-mono text-[11px] text-fg-muted break-all tabular-nums">
                    AU-ID:{' '}
                    {selectedAfid.scopus_afid_audit?.scopusAuthorId ||
                      selectedAfid.scopus_author_id ||
                      'N/D'}
                  </div>
                </div>

                <div className="rounded-lg border border-border bg-surface p-2.5 space-y-0.5">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                    AF-ID Institucional Objetivo
                  </div>
                  <div className="font-mono text-xs font-bold text-primary tabular-nums">
                    {selectedAfid.target_afid ||
                      (selectedAfid.campus === 'Cúcuta' ? '60112687' : '60106970')}
                  </div>
                  <div className="text-[11px] text-fg-muted">
                    Universidad Simón Bolívar ({selectedAfid.campus}, Colombia)
                  </div>
                </div>
              </div>

              {selectedAfid.scopus_afid_audit?.articleIndexedAffiliation ? (
                <div className="rounded-lg border border-warning/35 bg-warning-soft/35 p-2.5 text-xs space-y-0.5">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                    Filiación errónea indexada actualmente en Scopus
                  </div>
                  <div className="font-medium text-fg break-words">
                    {selectedAfid.scopus_afid_audit.articleIndexedAffiliation}
                  </div>
                </div>
              ) : null}

              {getAfidLiteralEvidence(selectedAfid) ? (
                <div className="rounded-lg border border-border bg-surface p-2.5 text-xs space-y-0.5">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                    Evidencia literal impresa en el artículo publicado (PDF / XML)
                  </div>
                  <div className="text-fg-muted break-words">
                    {getAfidLiteralEvidence(selectedAfid)}
                  </div>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {selectedAfid.scopus_eid ? (
                  <Button
                    asChild
                    size="sm"
                    variant="outline"
                    rightIcon={<ExternalLink aria-hidden="true" />}
                  >
                    <a
                      href={buildScopusRecordUrl(selectedAfid.scopus_eid)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Abrir en Scopus
                    </a>
                  </Button>
                ) : null}
                {selectedAfid.scopus_doi ? (
                  <Button
                    asChild
                    size="sm"
                    variant="outline"
                    rightIcon={<ExternalLink aria-hidden="true" />}
                  >
                    <a
                      href={buildDoiUrl(selectedAfid.scopus_doi)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Ver PDF / DOI
                    </a>
                  </Button>
                ) : null}
                <Button
                  asChild
                  size="sm"
                  variant="ghost"
                  rightIcon={<ExternalLink aria-hidden="true" />}
                >
                  <a
                    href={ELSEVIER_SCOPUS_CONTACT_URL}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Abrir elsevier.support/scopus/contact
                  </a>
                </Button>
              </div>
            </div>

            {/* Diagnóstico Forense y Ruta Recomendada */}
            {selectedAfidDiag ? (
              <div className="rounded-xl border border-border bg-surface p-3.5 space-y-2 min-w-0 tabular-nums">
                <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                  <span className="font-mono text-[10.5px] uppercase tracking-widest text-fg-subtle">
                    Diagnóstico Forense y Ruta Recomendada
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={selectedAfidDiag.tone} size="sm" dot>
                      {selectedAfidDiag.badgeLabel}
                    </Badge>
                    {selectedAfidDiag.needsProfileWizard ? (
                      <Badge tone="info" size="sm">
                        Actualizar AU-ID en Author Feedback Wizard (~5–7 días)
                      </Badge>
                    ) : null}
                  </div>
                </div>
                <div className="text-xs sm:text-sm font-semibold text-fg break-words">
                  {selectedAfidDiag.title}
                </div>
                <p className="text-xs text-fg-muted leading-relaxed break-words">
                  {selectedAfidDiag.guidanceForFernando}
                </p>
                {selectedAfidDiag.needsProfileWizard &&
                selectedAfid.scopus_afid_audit
                  ?.authorCurrentProfileAffiliation ? (
                  <div className="rounded-lg border border-border bg-bg/70 px-2.5 py-1.5 text-[11px] text-fg-muted break-words">
                    <span className="font-semibold text-fg">
                      Perfil AU-ID actual en Scopus:{' '}
                    </span>
                    {
                      selectedAfid.scopus_afid_audit
                        .authorCurrentProfileAffiliation
                    }
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* Consolidación por Autor (cuando tiene >= 2 casos activos) */}
            {authorActiveSiblings.length > 1 ? (
              <div className="rounded-xl border border-primary/35 bg-primary-soft/20 p-3.5 space-y-2.5 min-w-0 tabular-nums">
                <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                  <span className="font-mono text-[10.5px] uppercase tracking-widest text-fg-subtle">
                    Agrupación Multi-Artículo del Mismo Investigador
                  </span>
                  <Badge
                    tone="primary"
                    size="sm"
                    className="font-mono tabular-nums"
                  >
                    SLA estándar ~21 días hábiles (&lt;10 arts.)
                  </Badge>
                </div>
                <p className="text-xs text-fg-muted leading-relaxed break-words">
                  Elsevier Scopus Support permite agrupar hasta{' '}
                  <strong className="font-mono text-fg">&lt;10</strong>{' '}
                  artículos del mismo autor en un único ticket de{' '}
                  <em>Document Correction</em> manteniendo el tiempo oficial de
                  respuesta de{' '}
                  <strong className="font-mono text-fg">
                    ~21 días hábiles
                  </strong>
                  .
                </p>
                <div
                  role="group"
                  aria-label="Modo de agrupación de artículos del autor"
                  className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-border bg-surface p-1 min-w-0"
                >
                  <Button
                    type="button"
                    size="sm"
                    variant={consolidateAuthorCases ? 'secondary' : 'ghost'}
                    onClick={() => setConsolidateAuthorCases(true)}
                    className="tabular-nums"
                  >
                    {`Consolidar los ${authorActiveSiblings.length} artículos de este autor en 1 ticket`}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={!consolidateAuthorCases ? 'secondary' : 'ghost'}
                    onClick={() => setConsolidateAuthorCases(false)}
                  >
                    Solo este artículo
                  </Button>
                </div>
                {consolidateAuthorCases ? (
                  <div className="rounded-lg border border-border bg-surface p-2.5 space-y-1 text-[11px] text-fg-muted min-w-0">
                    {authorActiveSiblings.map((sib, idx) => (
                      <div
                        key={sib.id}
                        className="flex flex-wrap items-baseline justify-between gap-1.5 min-w-0"
                      >
                        <span className="truncate max-w-full text-fg">
                          <strong className="font-mono text-primary">
                            {`${idx + 1}.`}
                          </strong>{' '}
                          {sib.title}
                        </span>
                        <span className="font-mono text-[10.5px] text-fg-subtle shrink-0">
                          {sib.scopus_eid || sib.year}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}

            <ElsevierAfidSlaGuide compact />

            {/* Kit de Guía al Autor y Plantillas Oficiales + Verificación en vivo */}
            <div className="rounded-xl border border-border bg-surface p-3.5 space-y-3 min-w-0 tabular-nums">
              <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                <span className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle break-words">
                  Kit de Guía al Autor y Plantillas Oficiales (elsevier.support/scopus/contact)
                </span>
                {canEditAfid ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    loading={verifyingLiveAfid}
                    leftIcon={<RefreshCw aria-hidden="true" />}
                    onClick={() => void handleVerifyLiveAfid()}
                  >
                    Verificar AF-ID en vivo (Elsevier API)
                  </Button>
                ) : null}
              </div>

              {liveVerifyBanner ? (
                <Alert tone={liveVerifyBanner.verified ? 'success' : 'info'}>
                  <AlertTitle>
                    {liveVerifyBanner.verified
                      ? 'Verificación exitosa en Elsevier Scopus'
                      : 'Consulta en vivo realizada'}
                  </AlertTitle>
                  <AlertDescription>{liveVerifyBanner.message}</AlertDescription>
                </Alert>
              ) : null}

              {/* Resumen rápido de campos exactos del formulario Elsevier */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-lg border border-border bg-bg/60 p-2.5 text-xs min-w-0">
                <div className="min-w-0 break-words">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle block">
                    1. Your Role · Correo
                  </span>
                  <strong className="font-mono text-fg">Author</strong>{' '}
                  <span className="text-fg-muted">
                    ({selectedAfid.author_email || 'correo @unisimon.edu.co'})
                  </span>
                </div>
                <div className="min-w-0 break-words">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle block">
                    2. Contact Reason · Evidencia
                  </span>
                  <strong className="font-mono text-fg">
                    Document Correction
                  </strong>{' '}
                  <span className="text-fg-muted">+ PDF publicado (DOI)</span>
                </div>
              </div>

              {/* Selector de vista previa de plantillas */}
              <div
                role="group"
                aria-label="Selector de plantilla para acompañamiento al autor"
                className="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-surface-muted p-1 min-w-0"
              >
                <Button
                  type="button"
                  size="sm"
                  variant={
                    templatePreviewTab === 'autor_es' ? 'secondary' : 'ghost'
                  }
                  onClick={() => setTemplatePreviewTab('autor_es')}
                >
                  Guía para el Autor (ES)
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={
                    templatePreviewTab === 'elsevier_en' ? 'secondary' : 'ghost'
                  }
                  onClick={() => setTemplatePreviewTab('elsevier_en')}
                >
                  Formulario Elsevier (EN)
                </Button>
              </div>

              <pre className="max-h-56 overflow-y-auto rounded-lg border border-border bg-bg p-3 font-mono text-[11px] leading-relaxed text-fg whitespace-pre-wrap break-words tabular-nums">
                {previewTemplateText}
              </pre>

              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  leftIcon={<Copy aria-hidden="true" />}
                  onClick={() =>
                    void copyTextToClipboard(
                      activeAuthorNoticeEs,
                      'Guía completa para el autor (ES + bloque Elsevier EN)',
                    )
                  }
                >
                  Copiar guía completa al autor (ES)
                </Button>
                <Button
                  asChild
                  size="sm"
                  variant="outline"
                  leftIcon={<Mail aria-hidden="true" />}
                >
                  <a href={authorMailtoHref}>Preparar correo al autor</a>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  leftIcon={<Copy aria-hidden="true" />}
                  onClick={() =>
                    void copyTextToClipboard(
                      activeElsevierTemplateEn,
                      'Texto técnico en inglés para elsevier.support/scopus/contact',
                    )
                  }
                >
                  Copiar texto Elsevier (EN)
                </Button>
              </div>
            </div>

            {/* Formulario de estado y ticket */}
            {canEditAfid ? (
              <div className="rounded-xl border border-border bg-surface p-3.5 space-y-3.5">
                <div className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                  Registro de Ticket y Estado de Recuperación
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="afid-status-select">Estado del caso</Label>
                  <Select value={draftAfidStatus} onValueChange={setDraftAfidStatus}>
                    <SelectTrigger id="afid-status-select" className="w-full">
                      <SelectValue placeholder="Seleccionar estado" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="DETECTADO_SIN_AFID">
                        Detectado sin AF-ID
                      </SelectItem>
                      <SelectItem value="NOTIFICADO_AUTOR">
                        Notificado al Autor
                      </SelectItem>
                      <SelectItem value="RADICADO_ELSEVIER">
                        Radicado en Elsevier Scopus Support
                      </SelectItem>
                      <SelectItem value="RECUPERADO_VERIFICADO">
                        AF-ID Recuperado y Verificado
                      </SelectItem>
                      <SelectItem value="DESCARTADO_EXTERNO">
                        No aplica / Autor externo
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="afid-ticket-input">
                    Código de ticket Elsevier Support
                  </Label>
                  <Input
                    id="afid-ticket-input"
                    value={draftAfidTicket}
                    onChange={(e) => setDraftAfidTicket(e.target.value)}
                    placeholder="Ej. 260415-001842"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="afid-notes-textarea">Notas de seguimiento</Label>
                  <Textarea
                    id="afid-notes-textarea"
                    rows={3}
                    value={draftAfidNotes}
                    onChange={(e) => setDraftAfidNotes(e.target.value)}
                    placeholder="Observaciones de respuesta Elsevier o confirmación del docente..."
                  />
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </MetrikResponsiveSheet>

      {/* ─── SHEET 2: AUDITORÍA FORENSE DE ARTÍCULO EN WATCHLIST APC ──────── */}
      <MetrikResponsiveSheet
        open={Boolean(selectedWatch)}
        onOpenChange={(open) => {
          if (!open) setSelectedWatchId(null);
        }}
        eyebrow={
          selectedWatch
            ? `AUDITORÍA FORENSE APC · VIGENCIA ${selectedWatch.year}`
            : 'AUDITORÍA FORENSE APC'
        }
        title={selectedWatch?.authorName || 'Detalle Watchlist APC'}
        description={
          selectedWatch
            ? hidePrices
              ? `${selectedWatch.faculty} · Vigencia ${selectedWatch.year}`
              : `${selectedWatch.faculty} · Pago ejecutado: ${formatCOP(selectedWatch.paidCOP)}`
            : undefined
        }
        desktopClassName="sm:max-w-2xl"
        footer={
          selectedWatch ? (
            <div className="w-full flex flex-wrap items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSelectedWatchId(null)}
              >
                Cerrar
              </Button>
              {canEditWatchlist ? (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  loading={savingWatch}
                  leftIcon={<Save aria-hidden="true" />}
                  onClick={() => void handleSaveWatchlistCase()}
                >
                  Guardar seguimiento
                </Button>
              ) : null}
            </div>
          ) : undefined
        }
      >
        {selectedWatch ? (
          <div className="space-y-4 min-w-0">
            {/* Ficha del artículo y diagnóstico forense */}
            <div className="rounded-xl border border-border bg-bg/60 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge
                  tone={
                    FORENSIC_BUCKET_META[selectedWatch.forensicBucket]?.tone ||
                    'neutral'
                  }
                  size="sm"
                  dot
                >
                  {FORENSIC_BUCKET_META[selectedWatch.forensicBucket]?.label ||
                    selectedWatch.forensicBucket}
                </Badge>
                <Badge tone={getQuartileTone(selectedWatch.quartile)} size="sm">
                  {selectedWatch.quartile}
                </Badge>
              </div>

              <div className="text-sm font-semibold text-fg leading-snug break-words">
                {selectedWatch.title}
              </div>

              <div
                className={
                  hidePrices
                    ? 'grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 tabular-nums text-xs'
                    : 'grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1 tabular-nums text-xs'
                }
              >
                {!hidePrices ? (
                  <div className="rounded-lg border border-border bg-surface px-2.5 py-2">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                      Desembolso APC
                    </div>
                    <div className="font-mono font-bold text-fg mt-0.5">
                      {formatCOP(selectedWatch.paidCOP)}
                    </div>
                  </div>
                ) : null}
                <div className="rounded-lg border border-border bg-surface px-2.5 py-2">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                    {hidePrices ? 'Fecha de Registro / Vigencia' : 'Fecha de Pago'}
                  </div>
                  <div className="font-mono font-semibold text-fg mt-0.5">
                    {selectedWatch.paidDate
                      ? String(selectedWatch.paidDate).slice(0, 10)
                      : `Vigencia ${selectedWatch.year}`}
                  </div>
                </div>
                <div
                  className={
                    hidePrices
                      ? 'rounded-lg border border-border bg-surface px-2.5 py-2'
                      : 'rounded-lg border border-border bg-surface px-2.5 py-2 col-span-2 sm:col-span-1'
                  }
                >
                  <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                    Corte Scopus
                  </div>
                  <div className="font-mono font-semibold text-fg mt-0.5">
                    {selectedWatch.journalAudit?.discontinuedDateLabel ||
                      selectedWatch.cutoffDate ||
                      'Cobertura activa'}
                  </div>
                </div>
              </div>

              {FORENSIC_BUCKET_META[selectedWatch.forensicBucket]?.guide ? (
                <p className="text-xs text-fg-muted leading-relaxed pt-1">
                  {FORENSIC_BUCKET_META[selectedWatch.forensicBucket].guide}
                </p>
              ) : null}
            </div>

            {/* Evidencia en vivo Dimensions AI (Artículo ya publicado con DOI antes de Scopus) */}
            {selectedWatch.dimensionsAudit?.found ? (
              <div className="rounded-xl border border-info/40 bg-info-soft/25 p-3.5 space-y-2.5 tabular-nums">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone="info" size="sm">
                      Publicado en Dimensions AI (Pre-Scopus)
                    </Badge>
                    {selectedWatch.dimensionsAudit.hasUnisimonGrid ? (
                      <Badge tone="success" size="sm">
                        GRID Unisimón verificado
                      </Badge>
                    ) : null}
                  </div>
                  {selectedWatch.dimensionsAudit.dimensionsId ? (
                    <span className="font-mono text-[11px] text-fg-subtle">
                      {selectedWatch.dimensionsAudit.dimensionsId}
                    </span>
                  ) : null}
                </div>

                <div className="text-xs sm:text-sm font-semibold text-fg leading-snug break-words">
                  {selectedWatch.dimensionsAudit.title}
                </div>

                <div className="text-xs text-fg-muted">
                  {selectedWatch.dimensionsAudit.journalTitle ||
                    selectedWatch.journal ||
                    'Revista en Dimensions'}
                  {selectedWatch.dimensionsAudit.year
                    ? ` (${selectedWatch.dimensionsAudit.year})`
                    : ''}
                  {` · ${selectedWatch.dimensionsAudit.citations} citas`}
                  {selectedWatch.dimensionsAudit.fcr != null
                    ? ` · FCR ${Number(selectedWatch.dimensionsAudit.fcr).toFixed(2)}x`
                    : ''}
                  {selectedWatch.dimensionsAudit.altmetric > 0
                    ? ` · Altmetric ${selectedWatch.dimensionsAudit.altmetric}`
                    : ''}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {selectedWatch.dimensionsAudit.doi ? (
                      <Button
                        asChild
                        size="sm"
                        variant="outline"
                        rightIcon={<ExternalLink aria-hidden="true" />}
                      >
                        <a
                          href={buildDoiUrl(selectedWatch.dimensionsAudit.doi)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Abrir DOI ({selectedWatch.dimensionsAudit.doi})
                        </a>
                      </Button>
                    ) : null}
                    {selectedWatch.dimensionsAudit.dimensionsId ? (
                      <Button
                        asChild
                        size="sm"
                        variant="ghost"
                        rightIcon={<ExternalLink aria-hidden="true" />}
                      >
                        <a
                          href={`https://app.dimensions.ai/details/sources/publication/${encodeURIComponent(selectedWatch.dimensionsAudit.dimensionsId)}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Dimensions
                        </a>
                      </Button>
                    ) : null}
                  </div>

                  {canEditWatchlist && selectedWatch.dimensionsAudit.doi ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setDraftWatchDoi(
                          selectedWatch.dimensionsAudit?.doi || '',
                        );
                        toast.success(
                          'DOI detectado en Dimensions copiado al campo de seguimiento APC.',
                        );
                      }}
                    >
                      Usar DOI detectado
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : null}

            {/* Auditoría de la Revista en Scopus */}
            <div className="rounded-xl border border-border bg-surface p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                  Ficha Forense de la Revista en Scopus
                </span>
                <Badge
                  tone={
                    JOURNAL_STATUS_META[
                      selectedWatch.journalAudit?.status || 'SIN_VERIFICAR'
                    ]?.tone || 'neutral'
                  }
                  size="sm"
                >
                  {JOURNAL_STATUS_META[
                    selectedWatch.journalAudit?.status || 'SIN_VERIFICAR'
                  ]?.label || 'Sin verificar'}
                </Badge>
              </div>

              <div className="text-sm font-semibold text-fg break-words">
                {selectedWatch.journalAudit?.officialTitle ||
                  selectedWatch.journal ||
                  'Revista sin identificar'}
              </div>

              <div className="text-xs text-fg-muted space-y-1 tabular-nums">
                {selectedWatch.journalAudit?.publisher ? (
                  <div>
                    Editorial:{' '}
                    <strong className="text-fg">
                      {selectedWatch.journalAudit.publisher}
                    </strong>
                  </div>
                ) : null}
                {selectedWatch.journalAudit?.issns?.length || selectedWatch.issn ? (
                  <div className="font-mono">
                    ISSN:{' '}
                    {selectedWatch.journalAudit?.issns?.join(', ') ||
                      selectedWatch.issn}
                  </div>
                ) : null}
                {selectedWatch.journalAudit?.coverageStartYear ||
                selectedWatch.journalAudit?.coverageEndYear ? (
                  <div>
                    Ventana cobertura Scopus:{' '}
                    <span className="font-mono">
                      {selectedWatch.journalAudit?.coverageStartYear || '—'} a{' '}
                      {selectedWatch.journalAudit?.coverageEndYear || 'Presente'}
                    </span>
                  </div>
                ) : null}
                {selectedWatch.journalAudit?.citeScoreCurrent ||
                selectedWatch.journalAudit?.citeScoreTracker ? (
                  <div>
                    CiteScore:{' '}
                    <span className="font-mono">
                      {selectedWatch.journalAudit?.citeScoreCurrent || 'N/D'}
                    </span>
                    {selectedWatch.journalAudit?.citeScoreTracker ? (
                      <span>
                        {' '}
                        · CiteScore Tracker
                        {selectedWatch.journalAudit.citeScoreTrackerYear
                          ? ` (${selectedWatch.journalAudit.citeScoreTrackerYear})`
                          : ''}
                        :{' '}
                        <span className="font-mono">
                          {selectedWatch.journalAudit.citeScoreTracker}
                        </span>
                      </span>
                    ) : null}
                  </div>
                ) : null}
                {selectedWatch.journalAudit?.statusReason ? (
                  <div>Motivo: {selectedWatch.journalAudit.statusReason}</div>
                ) : null}
              </div>

              {selectedWatch.journalAudit?.hijackAlert ? (
                <Alert tone="warning">
                  <AlertTitle>Alerta de Portal Clonado (Hijacked Journal)</AlertTitle>
                  <AlertDescription>
                    {selectedWatch.journalAudit.hijackAlert}
                  </AlertDescription>
                </Alert>
              ) : null}

              {selectedWatch.journalAudit?.scopusSourceUrl ? (
                <div className="pt-1">
                  <Button
                    asChild
                    size="sm"
                    variant="outline"
                    rightIcon={<ExternalLink aria-hidden="true" />}
                  >
                    <a
                      href={selectedWatch.journalAudit.scopusSourceUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Abrir ficha de la revista en Scopus
                    </a>
                  </Button>
                </div>
              ) : null}
            </div>

            <ElsevierWatchlistAdmissibilityGuide compact />

            {/* Formulario de seguimiento operativo APC */}
            {canEditWatchlist ? (
              <div className="rounded-xl border border-border bg-surface p-3.5 space-y-3.5">
                <div className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                  Gestión Operativa del Caso APC
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="watch-tracking-select">
                    Estado de Seguimiento
                  </Label>
                  <Select
                    value={draftWatchStatus}
                    onValueChange={setDraftWatchStatus}
                  >
                    <SelectTrigger id="watch-tracking-select" className="w-full">
                      <SelectValue placeholder="Seleccionar estado" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="SIN_GESTION">
                        SIN_GESTION — Sin gestión iniciada
                      </SelectItem>
                      <SelectItem value="RECLAMADO_DOI_DOCENTE">
                        RECLAMADO_DOI_DOCENTE — Reclamado DOI / soporte al docente
                      </SelectItem>
                      <SelectItem value="EN_GALERAS_EDITORIAL">
                        EN_GALERAS_EDITORIAL — En galeras / proceso editorial
                      </SelectItem>
                      <SelectItem value="INDEXADO_RECUPERADO">
                        INDEXADO_RECUPERADO — Indexado y recuperado en Scopus
                      </SelectItem>
                      <SelectItem value="DESCARGO_PRE_CORTE">
                        DESCARGO_PRE_CORTE — Descargo documentado (pago previo al corte)
                      </SelectItem>
                      <SelectItem value="SINIESTRO_POST_CORTE">
                        SINIESTRO_POST_CORTE — Siniestro editorial (pago post-corte)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {draftWatchStatus === 'INDEXADO_RECUPERADO' ? (
                  <Alert tone="success">
                    <AlertTitle>Consolidación en Portafolio Scopus</AlertTitle>
                    <AlertDescription>
                      Al guardar este estado, el pago APC se marca como indexado en
                      Scopus con AF-ID Unisimón y actualiza su expediente maestro.
                    </AlertDescription>
                  </Alert>
                ) : null}

                <div className="space-y-1.5">
                  <Label htmlFor="watch-doi-input">
                    DOI reportado / verificado
                  </Label>
                  <Input
                    id="watch-doi-input"
                    value={draftWatchDoi}
                    onChange={(e) => setDraftWatchDoi(e.target.value)}
                    placeholder="Ej. 10.1186/s12889-025-19876-2"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="watch-notes-textarea">
                    Notas de auditoría
                  </Label>
                  <Textarea
                    id="watch-notes-textarea"
                    rows={3}
                    value={draftWatchNotes}
                    onChange={(e) => setDraftWatchNotes(e.target.value)}
                    placeholder="Documenta soportes del docente, respuesta editorial o dictamen de auditoría..."
                  />
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-border bg-bg/50 p-3.5 space-y-2 text-xs text-fg-muted">
                <div>
                  <span className="font-semibold text-fg">Seguimiento actual: </span>
                  {WATCH_TRACKING_META[selectedWatch.tracking?.trackingStatus]
                    ?.label || selectedWatch.tracking?.trackingStatus}
                </div>
                {selectedWatch.tracking?.reportedDoi ? (
                  <div className="font-mono">
                    <span className="font-sans font-semibold text-fg">
                      DOI reportado:{' '}
                    </span>
                    {selectedWatch.tracking.reportedDoi}
                  </div>
                ) : null}
                {selectedWatch.tracking?.notes ? (
                  <div>
                    <span className="font-semibold text-fg">Notas: </span>
                    {selectedWatch.tracking.notes}
                  </div>
                ) : null}
              </div>
            )}
          </div>
        ) : null}
      </MetrikResponsiveSheet>

      {/* ─── SHEET 3: PAQUETE MASIVO INSTITUCIONAL ELSEVIER (.XLSX + CARTA EN) ── */}
      <MetrikResponsiveSheet
        open={batchKitOpen}
        onOpenChange={setBatchKitOpen}
        eyebrow="RADICACIÓN INSTITUCIONAL CONSOLIDADA · LIBRARIAN / ADMINISTRATOR"
        title="Paquete Masivo Institucional Elsevier Scopus Support"
        description={`${formatInt(batchActiveAfidItems.length)} publicaciones verificadas en el alcance activo · ${formatInt(batchActiveAfidItems.reduce((s, r) => s + (r.citations || 0), 0))} citas Scopus recuperables`}
        desktopClassName="sm:max-w-2xl"
        footer={
          <div className="w-full flex flex-wrap items-center justify-between gap-2">
            <Button
              asChild
              size="sm"
              variant="outline"
              rightIcon={<ExternalLink aria-hidden="true" />}
            >
              <a
                href={ELSEVIER_SCOPUS_CONTACT_URL}
                target="_blank"
                rel="noreferrer"
              >
                Abrir elsevier.support/scopus/contact
              </a>
            </Button>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                leftIcon={<Copy aria-hidden="true" />}
                onClick={() =>
                  void copyTextToClipboard(
                    batchCoverLetterEn,
                    'Carta institucional en inglés para Elsevier Support',
                  )
                }
              >
                Copiar carta oficial (EN)
              </Button>
              <Button
                type="button"
                size="sm"
                variant="primary"
                loading={exportingBatchElsevier}
                leftIcon={<FileSpreadsheet aria-hidden="true" />}
                onClick={() => void handleDownloadElsevierBatchExcel()}
              >
                Descargar Excel Elsevier (.xlsx)
              </Button>
            </div>
          </div>
        }
      >
        <div className="space-y-4 min-w-0 tabular-nums">
          <Alert tone="info">
            <AlertTitle>
              Un solo ticket administrativo en lugar de 50+ trámites individuales
            </AlertTitle>
            <AlertDescription>
              Desde tu correo institucional (
              <span className="font-mono">{batchClaimSigner.signerEmail}</span>
              ) en calidad de <strong>Librarian / Administrator</strong>, Elsevier
              acepta un libro Excel estructurado con los{' '}
              <span className="font-mono">EID</span>,{' '}
              <span className="font-mono">DOI</span>,{' '}
              <span className="font-mono">AU-ID</span> y la filiación literal
              impresa en cada PDF, junto con la solicitud a{' '}
              <em>Scopus Content Engineering</em> de una regla permanente de
              desambiguación para que ningún artículo con{' '}
              <span className="font-mono">Barranquilla</span>,{' '}
              <span className="font-mono">Cúcuta</span> o{' '}
              <span className="font-mono">@unisimon.edu.co</span> vuelva a
              enviarse al <span className="font-mono">AF-ID 60026438</span> de
              Caracas.
            </AlertDescription>
          </Alert>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="rounded-lg border border-border bg-bg/60 p-3 space-y-0.5">
              <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                1. Your Role
              </div>
              <div className="font-mono font-bold text-fg">
                Librarian / Administrator
              </div>
              <div className="text-[11px] text-fg-muted">
                {batchClaimSigner.signerEmail}
              </div>
            </div>

            <div className="rounded-lg border border-border bg-bg/60 p-3 space-y-0.5">
              <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                2. Contact Reason
              </div>
              <div className="font-mono font-bold text-fg">
                Affiliation Correction
              </div>
              <div className="text-[11px] text-fg-muted">
                Batch Re-linking + Parser Rule
              </div>
            </div>

            <div className="rounded-lg border border-border bg-bg/60 p-3 space-y-0.5">
              <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                3. Archivo Adjunto (.xlsx)
              </div>
              <div className="font-mono font-bold text-primary">
                2 Hojas Oficiales EN
              </div>
              <div className="text-[11px] text-fg-muted">
                {`${formatInt(batchActiveAfidItems.length)} EIDs + Regla 60106970/60112687`}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-surface p-3.5 space-y-2.5 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-[10.5px] uppercase tracking-widest text-fg-subtle">
                CARTA CORPORATIVA EN INGLÉS (COPIAR EN &quot;YOUR QUESTION&quot;)
              </span>
              <Badge tone="primary" size="sm" className="font-mono">
                {`${formatInt(
                  batchActiveAfidItems.filter(
                    (r) => r.issueCategory === 'HOMONIMIA_USB_VENEZUELA',
                  ).length,
                )} Caracas (60026438) · ${formatInt(
                  batchActiveAfidItems.filter(
                    (r) => r.issueCategory !== 'HOMONIMIA_USB_VENEZUELA',
                  ).length,
                )} Variantes CO`}
              </Badge>
            </div>

            <pre className="max-h-72 overflow-y-auto rounded-lg border border-border bg-bg p-3 font-mono text-[11px] leading-relaxed text-fg whitespace-pre-wrap break-words tabular-nums">
              {batchCoverLetterEn}
            </pre>
          </div>
        </div>
      </MetrikResponsiveSheet>
    </MetrikPageShell>
  );
}
