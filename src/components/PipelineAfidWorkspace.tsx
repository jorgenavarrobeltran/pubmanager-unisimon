'use client';

import { useState, useEffect, useCallback, useMemo, startTransition } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import {
  ShieldAlert,
  CheckCircle2,
  RefreshCw,
  ExternalLink,
  Copy,
  Clock,
  Layers,
  Award,
  Save,
  Mail,
  Building2,
  AlertTriangle,
  FileSpreadsheet,
  Users,
  BookOpen,
  Scale,
  Eye,
} from 'lucide-react';
import { OFFICIAL_UNISIMON_FACULTIES } from '@/lib/unisimonFaculties';
import { readInitialUrlParam, syncParamsToUrl } from '@/lib/useUrlSyncedState';
import { downloadStyledInstitutionalWorkbook } from '@/lib/institutionalExcelStyler';
import {
  formatVigenciaSelectionLabel,
  matchesAnyVigenciaYear,
  matchesVigenciaYear,
} from '@/lib/vigenciaMultiSelect';
import {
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
  MetrikCrossFilterCard,
  MetrikErrorState,
  MetrikKpiStrip,
  MetrikLoadingState,
  MetrikNativeShareButton,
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
  TabsList,
  TabsTrigger,
  Textarea,
  cn,
  toast,
  type MetrikBadgeTone,
  type MetrikCrossFilterRow,
  type MetrikKpiItem,
  type MetrikSegmentTone,
} from '@/components/ui/metrik-patterns';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';

/* ─── Types ──────────────────────────────────────────────────────────────── */

export interface PipelineAfidWorkspaceProps {
  initialSubTab?: 'funnel' | 'afid' | 'watchlist';
  externalSelectedYears?: readonly string[];
  onDataMutated?: () => void;
}

type SubTabKey = 'funnel' | 'afid' | 'watchlist';

type AfidDiagFilter =
  | 'all'
  | 'HOMONIMIA_CARACAS'
  | 'AFID_TEMPORAL'
  | 'MDPI_XML'
  | 'PERFIL_DESVIADO'
  | 'PERFIL_OK';

type AfidCampusFilter = 'all' | 'Barranquilla' | 'Cúcuta';

type WatchJournalStatusFilter = 'all' | 'DESCONTINUADA_SCOPUS' | 'VIGENTE_SCOPUS' | 'OTRAS';

type WatchViewMode = 'articles' | 'journals';

interface ScopusAfidAudit {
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
  assigned_staff_email?: string | null;
  isMdpi?: boolean;
  profileHealth?: string;
  issueCategory?: string;
  scopus_afid_audit?: ScopusAfidAudit | null;
}

interface ScopusJournalAudit {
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

interface WatchlistArticleItem {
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
  journalAudit?: ScopusJournalAudit | null;
}

interface PendingJournalSummaryItem {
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

interface FacultyFunnelItem {
  faculty: string;
  dossiers: number;
  similarity: number;
  translations: number;
  apc: number;
  scopusPublished: number;
  q1q2Count: number;
  q1q2Pct: number;
  pendingScopus: number;
  missingAfid: number;
}

interface YearFunnelItem {
  year: number;
  similarity: number;
  translations: number;
  apc: number;
  scopusPublished: number;
  scopusWithAfid: number;
}

interface MultiServiceDossierItem {
  id: string;
  article_code: string;
  year: number;
  author_name: string;
  faculty_name: string;
  campus?: string | null;
  title: string;
  journal_name?: string | null;
  quartile?: string | null;
  apc_cost_cop?: number | null;
  translation_cost_usd?: number | null;
  has_similarity?: boolean;
  has_translation?: boolean;
  has_apc?: boolean;
  in_scopus?: boolean;
  has_unisimon_afid?: boolean;
  scopus_eid?: string | null;
  scopus_doi?: string | null;
  scopus_citations?: number | null;
}

interface PipelineFunnelSummary {
  totalUnifiedDossiers?: number;
  withSimilarity?: number;
  withTranslation?: number;
  withApc?: number;
  multiServiceCount?: number;
  inScopusCount?: number;
  inScopusWithAfidCount?: number;
  apcToScopusConversionPct?: number;
  q1q2PublishedCount?: number;
  q1q2SharePct?: number;
  pendingScopusCount?: number;
  pendingScopusCOP?: number;
  pendingDiscontinuedArticlesCount?: number;
  pendingDiscontinuedJournalsCount?: number;
  pendingDiscontinuedCOP?: number;
  pendingActiveArticlesCount?: number;
  pendingActiveJournalsCount?: number;
  pendingActiveCOP?: number;
  pendingNonScopusArticlesCount?: number;
  pendingNonScopusCOP?: number;
  missingAfidActiveCount?: number;
  recoveredAfidCount?: number;
  atRiskCOP?: number;
  atRiskCitations?: number;
  overlapAfidVsPendingCount?: number;
}

interface ApcPortfolioSummary {
  totalExecutedCount?: number;
  totalExecutedCOP?: number;
  consolidatedAfidCount?: number;
  consolidatedAfidCOP?: number;
  consolidatedAfidCitations?: number;
  missingAfidCount?: number;
  missingAfidCOP?: number;
  missingAfidCitations?: number;
  pendingActiveCount?: number;
  pendingActiveCOP?: number;
  pendingClosedOrNonScopusCount?: number;
  pendingClosedOrNonScopusCOP?: number;
}

interface PipelineApiResponse {
  canEdit?: boolean;
  updatedAt?: string;
  funnel?: PipelineFunnelSummary;
  apcPortfolio?: ApcPortfolioSummary;
  byFaculty?: FacultyFunnelItem[];
  byYear?: YearFunnelItem[];
  multiServiceItems?: MultiServiceDossierItem[];
  afidRecoveries?: AfidRecoveryItem[];
  pendingScopusWatchlist?: WatchlistArticleItem[];
  pendingJournalSummary?: PendingJournalSummaryItem[];
}

interface RecoveryDraft {
  status: string;
  ticket: string;
  notes: string;
}

/* ─── Constants & Pure Helpers ───────────────────────────────────────────── */

const SUB_TAB_VALUES: readonly SubTabKey[] = ['funnel', 'afid', 'watchlist'];

const AFID_DIAG_VALUES: readonly AfidDiagFilter[] = [
  'all',
  'HOMONIMIA_CARACAS',
  'AFID_TEMPORAL',
  'MDPI_XML',
  'PERFIL_DESVIADO',
  'PERFIL_OK',
];

const AFID_CAMPUS_VALUES: readonly AfidCampusFilter[] = ['all', 'Barranquilla', 'Cúcuta'];

const WATCH_STATUS_VALUES: readonly WatchJournalStatusFilter[] = [
  'all',
  'DESCONTINUADA_SCOPUS',
  'VIGENTE_SCOPUS',
  'OTRAS',
];

const WATCH_VIEW_VALUES: readonly WatchViewMode[] = ['articles', 'journals'];

const FORENSIC_URL_ALIASES: Record<string, string> = {
  DISC_PAGADO_ANTES_CORTE: 'DESCONTINUADA_ANTES_CORTE',
  DISC_PAGADO_POST_CORTE: 'DESCONTINUADA_TRAS_CORTE',
  VIGENTE_TRANSITO_RECIENTE: 'TRANSITO_RECIENTE',
  VIGENTE_F1000_REVISION_ABIERTA: 'OPEN_PEER_REVIEW',
  VIGENTE_REZAGO_CRITICO: 'REZAGADO_VIGENTE',
  VIGENTE_ALERTA_CLON: 'ALERTA_CLONACION',
};

function normalizeForensicParam(raw: string): string {
  return FORENSIC_URL_ALIASES[raw] ?? raw;
}

const RECOVERY_STATUS_META: Record<
  string,
  { label: string; badgeTone: MetrikBadgeTone; segmentTone: MetrikSegmentTone }
> = {
  DETECTADO_SIN_AFID: {
    label: 'Detectado sin AF-ID',
    badgeTone: 'danger',
    segmentTone: 'danger',
  },
  NOTIFICADO_AUTOR: {
    label: 'Notificado al Autor',
    badgeTone: 'warning',
    segmentTone: 'warning',
  },
  RADICADO_ELSEVIER: {
    label: 'Radicado en Elsevier',
    badgeTone: 'info',
    segmentTone: 'info',
  },
  RECUPERADO_VERIFICADO: {
    label: 'AF-ID Recuperado',
    badgeTone: 'success',
    segmentTone: 'success',
  },
  DESCARTADO_EXTERNO: {
    label: 'No aplica / Externo',
    badgeTone: 'neutral',
    segmentTone: 'neutral',
  },
};

const FORENSIC_BUCKET_META: Record<
  string,
  { label: string; actionGuide: string; tone: MetrikBadgeTone }
> = {
  DESCONTINUADA_ANTES_CORTE: {
    label: 'Pagado ANTES del corte Scopus (Reclamable)',
    actionGuide:
      'El pago APC ocurrió antes de la fecha oficial de corte en Scopus. Si el artículo salió publicado dentro de la ventana cubierta, procede radicar reclamo de indexación retroactiva ante Elsevier Scopus Support.',
    tone: 'warning',
  },
  DESCONTINUADA_TRAS_CORTE: {
    label: 'Pagado DESPUÉS del corte Scopus',
    actionGuide:
      'El desembolso APC ocurrió cuando la revista ya había cerrado su cobertura indexada en Scopus. Documentar hallazgo forense para control preventivo de elegibilidad editorial.',
    tone: 'danger',
  },
  TRANSITO_RECIENTE: {
    label: 'En tránsito editorial reciente (2025–2026)',
    actionGuide:
      'La revista permanece vigente y activa en Scopus. Hacer seguimiento periódico a la publicación definitiva e indexación automática del DOI con AF-ID institucional.',
    tone: 'success',
  },
  OPEN_PEER_REVIEW: {
    label: 'En revisión abierta F1000Research',
    actionGuide:
      'En el modelo F1000Research el artículo solo ingresa a Scopus tras obtener los reportes aprobatorios de pares evaluadores abiertos. Verificar estado de arbitraje con el autor.',
    tone: 'info',
  },
  REZAGADO_VIGENTE: {
    label: 'Rezago crítico (<= 2024) en revista activa',
    actionGuide:
      'La revista sigue vigente en Scopus pero el pago data de 2024 o antes. Validar con el investigador el DOI definitivo, posible cambio de título del manuscrito o rechazo editorial.',
    tone: 'primary',
  },
  ALERTA_CLONACION: {
    label: 'Alerta histórica portal clonado / ISSN',
    actionGuide:
      'La revista oficial continúa activa en Scopus pero registra alertas internacionales de portales espejo o secuestro de dominio (hijacked journal). Verificar URL exacta de publicación y DOI.',
    tone: 'warning',
  },
  NO_SCOPUS_O_LIBRO: {
    label: 'No indexada en Scopus / Capítulo de libro',
    actionGuide:
      'El apoyo financiero corresponde a capítulo de libro o fuente sin cobertura activa en el catálogo seriado de Scopus.',
    tone: 'neutral',
  },
};

const fmtCOP = (n: number) =>
  new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(n || 0);

const fmtCompactCOP = (n: number) => {
  const val = Number(n || 0);
  if (val >= 1_000_000_000) return `$ ${(val / 1_000_000_000).toFixed(2)} mil M`;
  if (val >= 1_000_000) return `$ ${(val / 1_000_000).toFixed(2)} M`;
  return fmtCOP(val);
};

const pctStr = (part: number, total: number) =>
  total > 0 ? `${((part / total) * 100).toFixed(1)}%` : '0.0%';

function getQuartileBadgeTone(quartile?: string | null): MetrikBadgeTone {
  if (quartile === 'Q1') return 'success';
  if (quartile === 'Q2') return 'info';
  if (quartile === 'Q3') return 'warning';
  if (quartile === 'Q4') return 'primary';
  return 'neutral';
}

function isRecoveryMdpi(r: AfidRecoveryItem): boolean {
  return (
    Boolean(r.isMdpi) ||
    String(r.scopus_doi || '')
      .replace(/^https?:\/\/doi\.org\//i, '')
      .toLowerCase()
      .startsWith('10.3390/')
  );
}

function isAuthorProfileInUnisimon(r: AfidRecoveryItem): boolean {
  const p = String(r.scopus_afid_audit?.authorCurrentProfileAffiliation || '');
  return p.includes('60106970') || p.includes('60112687');
}

function buildElsevierTicketText(item: AfidRecoveryItem): string {
  const city = item.campus === 'Cúcuta' ? 'Cúcuta' : 'Barranquilla';
  const audit = item.scopus_afid_audit || {};
  const wrongAffLine = audit.articleIndexedAffiliation
    ? `\n- Currently Assigned Incorrect Affiliation in Scopus: ${audit.articleIndexedAffiliation}`
    : '';
  const auId = audit.scopusAuthorId || item.scopus_author_id;
  const auIdLine = auId ? `\n- Scopus Author ID (AU-ID): ${auId}` : '';

  return `Subject: Affiliation Correction Request — Reassign Institutional AF-ID to ${item.target_afid} (Colombia)

Dear Scopus Author & Affiliation Support Team,

We kindly request correcting the institutional affiliation of the following indexed publication, which was authored by a faculty member of Universidad Simón Bolívar (${city}, Colombia) and funded by our institutional APC program:${wrongAffLine}

- Article Title: ${item.title}
- Journal: ${item.journal || 'N/A'}
- Publication Year: ${item.year}
- Scopus EID: ${item.scopus_eid || 'N/A'}
- DOI: ${item.scopus_doi || 'N/A'}
- Unisimón Author: ${item.author_name}${auIdLine}
- Correct Official Institution Name: Universidad Simón Bolívar, ${city}, Colombia
- Target Scopus Affiliation ID (AF-ID): ${item.target_afid}

Thank you very much for your support in updating the institutional affiliation metadata.

Sincerely,
Departamento de Publicaciones — Universidad Simón Bolívar (Colombia)`;
}

function buildAuthorEmailText(item: AfidRecoveryItem): string {
  const city = item.campus === 'Cúcuta' ? 'Cúcuta' : 'Barranquilla';
  return `Asunto: Solicitud prioritaria de vinculación de afiliación institucional en Scopus (${item.scopus_eid || item.journal || 'Publicación APC'})

Estimado(a) profesor(a) ${item.author_name}:

Desde el Departamento de Publicaciones identificamos que su artículo financiado institucionalmente con apoyo APC ya se encuentra indexado en Scopus, pero aún no registra el identificador de afiliación institucional (AF-ID) de la Universidad Simón Bolívar:

- Título: ${item.title}
- Revista: ${item.journal || 'N/D'} (${item.year})
- EID Scopus: ${item.scopus_eid || 'N/D'}${item.scopus_doi ? ` · DOI: ${item.scopus_doi}` : ''}
- Afiliación oficial requerida: Universidad Simón Bolívar, ${city}, Colombia (Scopus AF-ID: ${item.target_afid})

Le agradecemos gestionar la vinculación desde su perfil en el Scopus Author Feedback Wizard (https://service.elsevier.com/app/contact/supporthub/scopuscontent/) o responder a este mensaje con el número de caso asignado por Elsevier para nuestro seguimiento institucional.

Cordialmente,
Departamento de Publicaciones
Universidad Simón Bolívar`;
}

function buildAfidShareSummary(item: AfidRecoveryItem): string {
  const city = item.campus === 'Cúcuta' ? 'Cúcuta' : 'Barranquilla';
  const stLabel = RECOVERY_STATUS_META[item.recovery_status]?.label || item.recovery_status;
  const auditAff = item.scopus_afid_audit?.articleIndexedAffiliation || 'Sin AF-ID institucional';
  return [
    `Recuperación AF-ID Scopus — Unisimón (${city})`,
    `Artículo: ${item.title}`,
    `Autor(a): ${item.author_name} (${item.faculty_name})`,
    `Revista: ${item.journal || 'N/D'} (${item.year}${item.quartile ? ` · ${item.quartile}` : ''})`,
    `EID: ${item.scopus_eid || 'N/D'}${item.scopus_doi ? ` | DOI: ${item.scopus_doi}` : ''}`,
    `Filiación detectada: ${auditAff}`,
    `AF-ID objetivo: ${item.target_afid} · APC: ${fmtCOP(item.paid_cop)} · Citas: ${item.citations || 0}`,
    `Estado gestión: ${stLabel}${item.elsevier_ticket_code ? ` (Caso ${item.elsevier_ticket_code})` : ''}`,
  ].join('\n');
}

function buildWatchShareSummary(item: WatchlistArticleItem): string {
  const ja = item.journalAudit;
  const diag = FORENSIC_BUCKET_META[item.forensicBucket]?.label || item.forensicBucket;
  const journalName = ja?.officialTitle || item.journal || 'N/D';
  return [
    `Auditoría Forense APC Pendiente de Scopus — Unisimón`,
    `Artículo: ${item.title}`,
    `Investigador(a): ${item.authorName} (${item.faculty})`,
    `Revista: ${journalName}${item.issn ? ` (ISSN ${item.issn})` : ''}`,
    `Pago APC: ${fmtCOP(item.paidCOP)} · Año ${item.year}${item.paidDate ? ` (${item.paidDate})` : ''} · Cuartil ${item.quartile}`,
    `Diagnóstico Scopus: ${diag}`,
    ja?.discontinuedDateLabel ? `Corte Scopus: ${ja.discontinuedDateLabel}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

/* ─── Component ──────────────────────────────────────────────────────────── */

export default function PipelineAfidWorkspace({
  initialSubTab = 'funnel',
  externalSelectedYears,
  onDataMutated,
}: PipelineAfidWorkspaceProps) {
  const isExternallyYearControlled = externalSelectedYears !== undefined;
  const activeExternalYears = useMemo(
    () => externalSelectedYears ?? [],
    [externalSelectedYears],
  );
  const hasExternalYearFilter = activeExternalYears.length > 0;
  const externalYearsKey = useMemo(
    () => activeExternalYears.join(','),
    [activeExternalYears],
  );
  const externalYearsLabel = useMemo(
    () => formatVigenciaSelectionLabel(activeExternalYears),
    [activeExternalYears],
  );
  // URL-synced primary sub-tab & cross-filters (SSR-safe lazy init, zero cascading effects)
  const [subTab, setSubTab] = useState<SubTabKey>(() =>
    readInitialUrlParam('subTab', initialSubTab, SUB_TAB_VALUES),
  );
  const [afidDiagFilter, setAfidDiagFilter] = useState<AfidDiagFilter>(() =>
    readInitialUrlParam('afidDiag', 'all', AFID_DIAG_VALUES),
  );
  const [afidCampusFilter, setAfidCampusFilter] = useState<AfidCampusFilter>(() =>
    readInitialUrlParam('campus', 'all', AFID_CAMPUS_VALUES),
  );
  const [watchJournalStatusFilter, setWatchJournalStatusFilter] =
    useState<WatchJournalStatusFilter>(() =>
      readInitialUrlParam('watchStatus', 'all', WATCH_STATUS_VALUES),
    );
  const [watchForensicFilter, setWatchForensicFilter] = useState<string>(() =>
    normalizeForensicParam(readInitialUrlParam('forensic', 'all')),
  );
  const [watchYearFilter, setWatchYearFilter] = useState<string>(() =>
    readInitialUrlParam('wYear', 'all'),
  );
  const effectiveWatchYearFilter = isExternallyYearControlled
    ? 'all'
    : watchYearFilter;

  // Additional cross-filters also synced cleanly to URL
  const [facFilter, setFacFilter] = useState<string>(() =>
    readInitialUrlParam('afidFac', 'all'),
  );
  const [statusFilter, setStatusFilter] = useState<string>(() =>
    readInitialUrlParam('recStatus', 'all'),
  );
  const [afidQuartileFilter, setAfidQuartileFilter] = useState<string>(() =>
    readInitialUrlParam('afidQ', 'all'),
  );
  const [afidAuthorFilter, setAfidAuthorFilter] = useState<string>(() =>
    readInitialUrlParam('afidAuthor', 'all'),
  );
  const [watchJournalKeyFilter, setWatchJournalKeyFilter] = useState<string>(() =>
    readInitialUrlParam('wJournal', 'all'),
  );
  const [watchViewMode, setWatchViewMode] = useState<WatchViewMode>(() =>
    readInitialUrlParam('wView', 'articles', WATCH_VIEW_VALUES),
  );

  // Data & async states
  const [data, setData] = useState<PipelineApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Editing & Sheet states
  const [drafts, setDrafts] = useState<Record<string, RecoveryDraft>>({});
  const [busyRowId, setBusyRowId] = useState<string | null>(null);
  const [selectedRecoveryId, setSelectedRecoveryId] = useState<string | null>(null);
  const [selectedWatchId, setSelectedWatchId] = useState<string | null>(null);
  const [exportingAfid, setExportingAfid] = useState(false);
  const [exportingWatch, setExportingWatch] = useState(false);

  // URL synchronization effect (pure history.replaceState, zero setState)
  useEffect(() => {
    syncParamsToUrl(
      {
        subTab,
        afidDiag: afidDiagFilter,
        campus: afidCampusFilter,
        watchStatus: watchJournalStatusFilter,
        forensic: watchForensicFilter,
        wYear: effectiveWatchYearFilter,
        afidFac: facFilter,
        recStatus: statusFilter,
        afidQ: afidQuartileFilter,
        afidAuthor: afidAuthorFilter,
        wJournal: watchJournalKeyFilter,
        wView: watchViewMode,
      },
      {
        subTab: initialSubTab,
        wView: 'articles',
      },
    );
  }, [
    subTab,
    initialSubTab,
    afidDiagFilter,
    afidCampusFilter,
    watchJournalStatusFilter,
    watchForensicFilter,
    effectiveWatchYearFilter,
    facFilter,
    statusFilter,
    afidQuartileFilter,
    afidAuthorFilter,
    watchJournalKeyFilter,
    watchViewMode,
  ]);

  const loadPipeline = useCallback(async (forceRefresh = false): Promise<boolean> => {
    try {
      const res = await fetch(`/api/pipeline-afid${forceRefresh ? '?refresh=1' : ''}`, {
        cache: 'no-store',
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(
          errBody?.error || `No fue posible consultar el servicio de auditoría (HTTP ${res.status}).`,
        );
      }
      const json: PipelineApiResponse = await res.json();
      setData(json);
      setError(null);
      const initDrafts: Record<string, RecoveryDraft> = {};
      for (const r of json.afidRecoveries || []) {
        initDrafts[r.id] = {
          status: r.recovery_status || 'DETECTADO_SIN_AFID',
          ticket: r.elsevier_ticket_code || '',
          notes: r.notes || '',
        };
      }
      setDrafts(initDrafts);
      return true;
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Error inesperado al cargar la auditoría AF-ID y bolsa APC.';
      setError(msg);
      return false;
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadPipeline(false);
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadPipeline]);

  const handleManualRefresh = async () => {
    setRefreshing(true);
    const ok = await loadPipeline(true);
    if (ok) {
      toast.success('Auditoría AF-ID y bolsa APC actualizadas en vivo.');
    } else {
      toast.error('No fue posible actualizar los datos en vivo.');
    }
  };

  /* ─── External Vigencia Base Slices & Single-pass Analytical Aggregations ── */

  const baseAfidRecoveries = useMemo(() => {
    const list = data?.afidRecoveries ?? [];
    if (!hasExternalYearFilter) return list;
    return list.filter((r) => matchesVigenciaYear(r.year, activeExternalYears));
  }, [data, hasExternalYearFilter, activeExternalYears]);

  const baseWatchlist = useMemo(() => {
    const list = data?.pendingScopusWatchlist ?? [];
    if (!hasExternalYearFilter) return list;
    return list.filter((p) => matchesVigenciaYear(p.year, activeExternalYears));
  }, [data, hasExternalYearFilter, activeExternalYears]);

  const baseJournalSummary = useMemo(() => {
    const list = data?.pendingJournalSummary ?? [];
    if (!hasExternalYearFilter) return list;
    return list.filter((j) =>
      matchesAnyVigenciaYear(j.years, activeExternalYears),
    );
  }, [data, hasExternalYearFilter, activeExternalYears]);

  const baseMultiServiceItems = useMemo(() => {
    const list = data?.multiServiceItems ?? [];
    if (!hasExternalYearFilter) return list;
    return list.filter((m) => matchesVigenciaYear(m.year, activeExternalYears));
  }, [data, hasExternalYearFilter, activeExternalYears]);

  const baseByYear = useMemo(() => {
    const list = data?.byYear ?? [];
    if (!hasExternalYearFilter) return list;
    return list.filter((y) => matchesVigenciaYear(y.year, activeExternalYears));
  }, [data, hasExternalYearFilter, activeExternalYears]);

  const afidAnalytics = useMemo(() => {
    const all = baseAfidRecoveries;
    let totalCOP = 0;
    let totalCites = 0;
    let activeCount = 0;
    let activeCOP = 0;
    let activeCites = 0;

    const homonimia = { count: 0, cop: 0, cites: 0 };
    const temporal = { count: 0, cop: 0, cites: 0 };
    const mdpi = { count: 0, cop: 0, cites: 0 };
    const perfilOk = { count: 0, cop: 0, cites: 0 };
    const perfilDesviado = { count: 0, cop: 0, cites: 0 };
    const bq = { count: 0, cop: 0, cites: 0 };
    const cuc = { count: 0, cop: 0, cites: 0 };
    const q1 = { count: 0, cop: 0, cites: 0 };
    const q2 = { count: 0, cop: 0, cites: 0 };
    const qOther = { count: 0, cop: 0, cites: 0 };

    const byStatusMap = new Map<string, { status: string; count: number; cop: number; cites: number }>();
    for (const k of Object.keys(RECOVERY_STATUS_META)) {
      byStatusMap.set(k, { status: k, count: 0, cop: 0, cites: 0 });
    }

    const byFacMap = new Map<string, { faculty: string; count: number; cop: number; cites: number }>();
    const byAuthMap = new Map<
      string,
      {
        author: string;
        count: number;
        cop: number;
        cites: number;
        profileDeviated: boolean;
        auid: string | null;
      }
    >();

    for (const r of all) {
      const cop = Number(r.paid_cop || 0);
      const cites = Number(r.citations || 0);
      totalCOP += cop;
      totalCites += cites;

      if (
        r.recovery_status !== 'RECUPERADO_VERIFICADO' &&
        r.recovery_status !== 'DESCARTADO_EXTERNO'
      ) {
        activeCount += 1;
        activeCOP += cop;
        activeCites += cites;
      }

      const isHom = r.scopus_afid_audit?.issueType === 'HOMONIMIA_USB_VENEZUELA';
      if (isHom) {
        homonimia.count += 1;
        homonimia.cop += cop;
        homonimia.cites += cites;
      } else {
        temporal.count += 1;
        temporal.cop += cop;
        temporal.cites += cites;
      }

      if (isRecoveryMdpi(r)) {
        mdpi.count += 1;
        mdpi.cop += cop;
        mdpi.cites += cites;
      }

      const profOk = isAuthorProfileInUnisimon(r);
      if (profOk) {
        perfilOk.count += 1;
        perfilOk.cop += cop;
        perfilOk.cites += cites;
      } else {
        perfilDesviado.count += 1;
        perfilDesviado.cop += cop;
        perfilDesviado.cites += cites;
      }

      if (r.campus === 'Cúcuta') {
        cuc.count += 1;
        cuc.cop += cop;
        cuc.cites += cites;
      } else {
        bq.count += 1;
        bq.cop += cop;
        bq.cites += cites;
      }

      if (r.quartile === 'Q1') {
        q1.count += 1;
        q1.cop += cop;
        q1.cites += cites;
      } else if (r.quartile === 'Q2') {
        q2.count += 1;
        q2.cop += cop;
        q2.cites += cites;
      } else {
        qOther.count += 1;
        qOther.cop += cop;
        qOther.cites += cites;
      }

      const stKey = r.recovery_status || 'DETECTADO_SIN_AFID';
      const curSt = byStatusMap.get(stKey) ?? { status: stKey, count: 0, cop: 0, cites: 0 };
      curSt.count += 1;
      curSt.cop += cop;
      curSt.cites += cites;
      byStatusMap.set(stKey, curSt);

      const fn = r.faculty_name || 'Sin facultad';
      const curF = byFacMap.get(fn) ?? { faculty: fn, count: 0, cop: 0, cites: 0 };
      curF.count += 1;
      curF.cop += cop;
      curF.cites += cites;
      byFacMap.set(fn, curF);

      const an = r.author_name || 'Sin autor';
      const curA = byAuthMap.get(an) ?? {
        author: an,
        count: 0,
        cop: 0,
        cites: 0,
        profileDeviated: !profOk,
        auid: r.scopus_afid_audit?.scopusAuthorId || r.scopus_author_id || null,
      };
      curA.count += 1;
      curA.cop += cop;
      curA.cites += cites;
      if (!profOk) curA.profileDeviated = true;
      byAuthMap.set(an, curA);
    }

    return {
      totalCount: all.length,
      totalCOP,
      totalCites,
      activeCount,
      activeCOP,
      activeCites,
      avgCOP: all.length > 0 ? Math.round(totalCOP / all.length) : 0,
      q1q2Pct: pctStr(q1.count + q2.count, all.length),
      homonimia,
      temporal,
      mdpi,
      perfilOk,
      perfilDesviado,
      bq,
      cuc,
      q1,
      q2,
      qOther,
      byStatus: Array.from(byStatusMap.values()),
      byFaculty: Array.from(byFacMap.values()).sort((a, b) => b.cop - a.cop),
      topAuthors: Array.from(byAuthMap.values()).sort(
        (a, b) => b.cop - a.cop || b.cites - a.cites,
      ),
    };
  }, [baseAfidRecoveries]);

  const watchAnalytics = useMemo(() => {
    const all = baseWatchlist;
    const journals = baseJournalSummary;
    let totalCOP = 0;
    let discCount = 0;
    let discCOP = 0;
    let vigCount = 0;
    let vigCOP = 0;
    let nonScopusCount = 0;
    let nonScopusCOP = 0;
    const discJournalKeys = new Set<string>();
    const vigJournalKeys = new Set<string>();

    const buckets: Record<string, { count: number; cop: number }> = {
      TRANSITO_RECIENTE: { count: 0, cop: 0 },
      OPEN_PEER_REVIEW: { count: 0, cop: 0 },
      REZAGADO_VIGENTE: { count: 0, cop: 0 },
      ALERTA_CLONACION: { count: 0, cop: 0 },
      DESCONTINUADA_ANTES_CORTE: { count: 0, cop: 0 },
      DESCONTINUADA_TRAS_CORTE: { count: 0, cop: 0 },
      NO_SCOPUS_O_LIBRO: { count: 0, cop: 0 },
    };

    const facMap = new Map<
      string,
      {
        faculty: string;
        total: number;
        cop: number;
        vigCount: number;
        vigCOP: number;
        discCount: number;
        discCOP: number;
      }
    >();
    const yrMap = new Map<
      number,
      {
        year: number;
        total: number;
        cop: number;
        vigCount: number;
        vigCOP: number;
        discCount: number;
        discCOP: number;
      }
    >();

    for (const p of all) {
      const cop = Number(p.paidCOP || 0);
      totalCOP += cop;

      const pKey =
        p.journalAudit?.sourceId ||
        p.journalAudit?.officialTitle ||
        String(p.journal || 'Sin revista').trim();
      if (p.journalAudit?.status === 'DESCONTINUADA_SCOPUS') {
        discCount += 1;
        discCOP += cop;
        discJournalKeys.add(pKey);
      } else if (p.journalAudit?.status === 'VIGENTE_SCOPUS') {
        vigCount += 1;
        vigCOP += cop;
        vigJournalKeys.add(pKey);
      } else {
        nonScopusCount += 1;
        nonScopusCOP += cop;
      }

      const bk = buckets[p.forensicBucket] ?? { count: 0, cop: 0 };
      bk.count += 1;
      bk.cop += cop;
      buckets[p.forensicBucket] = bk;

      const fn = p.faculty || 'Sin facultad';
      const cf = facMap.get(fn) ?? {
        faculty: fn,
        total: 0,
        cop: 0,
        vigCount: 0,
        vigCOP: 0,
        discCount: 0,
        discCOP: 0,
      };
      cf.total += 1;
      cf.cop += cop;
      if (p.journalAudit?.status === 'VIGENTE_SCOPUS') {
        cf.vigCount += 1;
        cf.vigCOP += cop;
      } else if (p.journalAudit?.status === 'DESCONTINUADA_SCOPUS') {
        cf.discCount += 1;
        cf.discCOP += cop;
      }
      facMap.set(fn, cf);

      const yr = Number(p.year || 0);
      if (yr > 0) {
        const cy = yrMap.get(yr) ?? {
          year: yr,
          total: 0,
          cop: 0,
          vigCount: 0,
          vigCOP: 0,
          discCount: 0,
          discCOP: 0,
        };
        cy.total += 1;
        cy.cop += cop;
        if (p.journalAudit?.status === 'VIGENTE_SCOPUS') {
          cy.vigCount += 1;
          cy.vigCOP += cop;
        } else if (p.journalAudit?.status === 'DESCONTINUADA_SCOPUS') {
          cy.discCount += 1;
          cy.discCOP += cop;
        }
        yrMap.set(yr, cy);
      }
    }

    const topJournalsByCOP = [...journals].sort((a, b) => b.totalCOP - a.totalCOP).slice(0, 7);

    return {
      totalCount: all.length,
      totalCOP,
      totalSources: journals.length,
      discCount,
      discCOP,
      discJournalsCount: discJournalKeys.size,
      vigCount,
      vigCOP,
      vigJournalsCount: vigJournalKeys.size,
      nonScopusCount,
      nonScopusCOP,
      buckets,
      byFaculty: Array.from(facMap.values()).sort((a, b) => b.cop - a.cop),
      byYear: Array.from(yrMap.values()).sort((a, b) => b.year - a.year),
      topJournalsByCOP,
    };
  }, [baseWatchlist, baseJournalSummary]);

  /* ─── Filtered Slices ──────────────────────────────────────────────────── */

  const filteredRecoveries = useMemo(() => {
    return baseAfidRecoveries.filter((r) => {
      if (facFilter !== 'all' && r.faculty_name !== facFilter) return false;
      if (statusFilter !== 'all' && r.recovery_status !== statusFilter) return false;
      if (afidCampusFilter !== 'all') {
        const rCampus = r.campus === 'Cúcuta' ? 'Cúcuta' : 'Barranquilla';
        if (rCampus !== afidCampusFilter) return false;
      }
      if (afidQuartileFilter !== 'all') {
        if (afidQuartileFilter === 'OTROS') {
          if (r.quartile === 'Q1' || r.quartile === 'Q2') return false;
        } else if (r.quartile !== afidQuartileFilter) {
          return false;
        }
      }
      if (afidAuthorFilter !== 'all' && r.author_name !== afidAuthorFilter) return false;
      if (afidDiagFilter !== 'all') {
        const isHom = r.scopus_afid_audit?.issueType === 'HOMONIMIA_USB_VENEZUELA';
        const isMdpi = isRecoveryMdpi(r);
        const profOk = isAuthorProfileInUnisimon(r);

        if (afidDiagFilter === 'HOMONIMIA_CARACAS' && !isHom) return false;
        if (afidDiagFilter === 'AFID_TEMPORAL' && isHom) return false;
        if (afidDiagFilter === 'MDPI_XML' && !isMdpi) return false;
        if (afidDiagFilter === 'PERFIL_OK' && !profOk) return false;
        if (afidDiagFilter === 'PERFIL_DESVIADO' && profOk) return false;
      }
      return true;
    });
  }, [
    baseAfidRecoveries,
    facFilter,
    statusFilter,
    afidCampusFilter,
    afidQuartileFilter,
    afidAuthorFilter,
    afidDiagFilter,
  ]);

  const filteredWatchlist = useMemo(() => {
    return baseWatchlist.filter((p) => {
      if (facFilter !== 'all' && p.faculty !== facFilter) return false;
      if (
        effectiveWatchYearFilter !== 'all' &&
        String(p.year) !== effectiveWatchYearFilter
      ) {
        return false;
      }
      if (watchForensicFilter !== 'all' && p.forensicBucket !== watchForensicFilter) return false;
      if (watchJournalKeyFilter !== 'all') {
        const pKey =
          p.journalAudit?.sourceId ||
          p.journalAudit?.officialTitle ||
          String(p.journal || 'Sin revista').trim();
        if (pKey !== watchJournalKeyFilter) return false;
      }
      const jStatus = p.journalAudit?.status || 'SIN_VERIFICAR';
      if (watchJournalStatusFilter === 'DESCONTINUADA_SCOPUS' && jStatus !== 'DESCONTINUADA_SCOPUS') {
        return false;
      }
      if (watchJournalStatusFilter === 'VIGENTE_SCOPUS' && jStatus !== 'VIGENTE_SCOPUS') {
        return false;
      }
      if (
        watchJournalStatusFilter === 'OTRAS' &&
        (jStatus === 'DESCONTINUADA_SCOPUS' || jStatus === 'VIGENTE_SCOPUS')
      ) {
        return false;
      }
      return true;
    });
  }, [
    baseWatchlist,
    facFilter,
    effectiveWatchYearFilter,
    watchForensicFilter,
    watchJournalKeyFilter,
    watchJournalStatusFilter,
  ]);

  const filteredJournalSummary = useMemo(() => {
    return baseJournalSummary.filter((j) => {
      if (watchJournalKeyFilter !== 'all' && j.key !== watchJournalKeyFilter) return false;
      if (facFilter !== 'all' && Array.isArray(j.faculties) && !j.faculties.includes(facFilter)) {
        return false;
      }
      if (
        effectiveWatchYearFilter !== 'all' &&
        Array.isArray(j.years) &&
        !j.years.includes(Number(effectiveWatchYearFilter))
      ) {
        return false;
      }
      if (
        watchForensicFilter !== 'all' &&
        Array.isArray(j.forensicBuckets) &&
        !j.forensicBuckets.includes(watchForensicFilter)
      ) {
        return false;
      }
      if (watchJournalStatusFilter === 'DESCONTINUADA_SCOPUS' && j.status !== 'DESCONTINUADA_SCOPUS') {
        return false;
      }
      if (watchJournalStatusFilter === 'VIGENTE_SCOPUS' && j.status !== 'VIGENTE_SCOPUS') {
        return false;
      }
      if (
        watchJournalStatusFilter === 'OTRAS' &&
        (j.status === 'DESCONTINUADA_SCOPUS' || j.status === 'VIGENTE_SCOPUS')
      ) {
        return false;
      }
      return true;
    });
  }, [
    baseJournalSummary,
    watchJournalKeyFilter,
    facFilter,
    effectiveWatchYearFilter,
    watchForensicFilter,
    watchJournalStatusFilter,
  ]);

  const selectedRecoveryItem = useMemo(
    () => (data?.afidRecoveries ?? []).find((r) => r.id === selectedRecoveryId) ?? null,
    [data, selectedRecoveryId],
  );

  const selectedWatchItem = useMemo(
    () => (data?.pendingScopusWatchlist ?? []).find((p) => p.id === selectedWatchId) ?? null,
    [data, selectedWatchId],
  );

  /* ─── Reset Helpers ────────────────────────────────────────────────────── */

  const hasActiveAfidFilters =
    facFilter !== 'all' ||
    statusFilter !== 'all' ||
    afidDiagFilter !== 'all' ||
    afidCampusFilter !== 'all' ||
    afidQuartileFilter !== 'all' ||
    afidAuthorFilter !== 'all';

  const resetAfidFilters = useCallback(() => {
    setFacFilter('all');
    setStatusFilter('all');
    setAfidDiagFilter('all');
    setAfidCampusFilter('all');
    setAfidQuartileFilter('all');
    setAfidAuthorFilter('all');
  }, []);

  const hasActiveWatchFilters =
    facFilter !== 'all' ||
    watchJournalStatusFilter !== 'all' ||
    watchForensicFilter !== 'all' ||
    effectiveWatchYearFilter !== 'all' ||
    watchJournalKeyFilter !== 'all';

  const resetWatchFilters = useCallback(() => {
    setFacFilter('all');
    setWatchJournalStatusFilter('all');
    setWatchForensicFilter('all');
    setWatchYearFilter('all');
    setWatchJournalKeyFilter('all');
  }, []);

  /* ─── Dynamic Excel Exports & API Mutations ────────────────────────────── */

  const handleExportAfidExcel = async () => {
    setExportingAfid(true);
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();
      const rows = filteredRecoveries.map((r, i) => ({
        N: i + 1,
        Anio: r.year,
        Docente: r.author_name,
        AU_ID_Scopus: r.scopus_afid_audit?.scopusAuthorId || r.scopus_author_id || '',
        Facultad: r.faculty_name,
        Sede_Objetivo: r.campus,
        AFID_Objetivo_Unisimon: r.target_afid,
        Titulo_Articulo: r.title,
        Revista: r.journal || '',
        Cuartil: r.quartile || '',
        EID_Scopus: r.scopus_eid || '',
        DOI: r.scopus_doi || '',
        Causa_Raiz:
          r.scopus_afid_audit?.issueType === 'HOMONIMIA_USB_VENEZUELA'
            ? 'Homonimia Elsevier -> USB Caracas (60026438)'
            : 'AF-ID Temporal / Variante en Manuscrito',
        Filiacion_Indexada_En_Articulo_Scopus: r.scopus_afid_audit?.articleIndexedAffiliation || '',
        Texto_Literal_PDF_Scopus: r.scopus_afid_audit?.articleRawAffiliationText || '',
        Filiacion_Actual_Perfil_AUID: r.scopus_afid_audit?.authorCurrentProfileAffiliation || '',
        APC_Pagado_COP: r.paid_cop,
        Citaciones_Scopus: r.citations,
        Estado_Gestion: RECOVERY_STATUS_META[r.recovery_status]?.label || r.recovery_status,
        Ticket_Elsevier: r.elsevier_ticket_code || '',
        Notas: r.notes || '',
      }));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Recuperacion_AFID_Scopus');
      await downloadStyledInstitutionalWorkbook(
        wb,
        `Auditoria_Recuperacion_AFID_Scopus_${new Date().toISOString().slice(0, 10)}.xlsx`,
        {
          reportTitle: 'Recuperación de Filiación Institucional AF-ID en Elsevier Scopus',
          subtitle: `${hasExternalYearFilter ? `Vigencia: ${externalYearsLabel} · ` : ''}Facultad: ${facFilter === 'all' ? 'Todas las facultades' : facFilter} · Sede: ${afidCampusFilter === 'all' ? 'Ambas sedes' : afidCampusFilter}`,
          includeBanner: true,
        },
      );
      toast.success(`Archivo Excel generado (${rows.length} casos AF-ID).`);
    } catch {
      toast.error('No se pudo exportar el archivo Excel de recuperación AF-ID.');
    } finally {
      setExportingAfid(false);
    }
  };

  const handleExportWatchlistExcel = async () => {
    setExportingWatch(true);
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();
      const journalRows = filteredJournalSummary.map((j, i) => ({
        N: i + 1,
        Revista_Oficial_Scopus: j.officialTitle,
        Editorial: j.publisher || 'N/D',
        ISSN: (j.issns || []).join(', '),
        Estado_Scopus:
          j.status === 'DESCONTINUADA_SCOPUS'
            ? 'DESCONTINUADA EN SCOPUS'
            : j.status === 'VIGENTE_SCOPUS'
              ? 'VIGENTE EN SCOPUS'
              : j.status === 'CAPITULO_LIBRO'
                ? 'CAPÍTULO DE LIBRO'
                : 'NO INDEXADA EN SCOPUS',
        Fecha_Corte_o_Ultima_Indexacion:
          j.discontinuedDateLabel || j.latestScopusDocDate || 'Vigente',
        CiteScore_Actual: j.citeScoreCurrent || '—',
        CiteScore_Tracker_2026: j.citeScoreTracker || 'Sin Tracker (cerrada)',
        Articulos_APC_Pendientes: j.articlesCount,
        Pre_Corte_Scopus: j.paidBeforeCutoffCount || 0,
        Post_Corte_Scopus: j.paidAfterCutoffCount || 0,
        Valor_Pagado_COP: j.totalCOP,
        Anios_Pago: (j.years || []).join(', '),
        Observacion_Editorial: j.hijackAlert || j.statusReason || '',
        URL_Fuente_Scopus: j.scopusSourceUrl || '',
      }));

      const articleRows = filteredWatchlist.map((p, i) => ({
        N: i + 1,
        Anio_Pago: p.year,
        Fecha_Pago: p.paidDate || '',
        Investigador: p.authorName,
        Facultad: p.faculty,
        Articulo: p.title,
        Revista_Registrada: p.journal || '',
        Revista_Oficial_Scopus: p.journalAudit?.officialTitle || p.journal || '',
        ISSN: (p.journalAudit?.issns || []).join(', ') || p.issn || '',
        Estado_Scopus:
          p.journalAudit?.status === 'DESCONTINUADA_SCOPUS'
            ? 'DESCONTINUADA EN SCOPUS'
            : p.journalAudit?.status === 'VIGENTE_SCOPUS'
              ? 'VIGENTE EN SCOPUS'
              : p.journalAudit?.status === 'CAPITULO_LIBRO'
                ? 'CAPÍTULO DE LIBRO'
                : 'NO INDEXADA EN SCOPUS',
        Fecha_Corte_o_Vigencia:
          p.journalAudit?.status === 'DESCONTINUADA_SCOPUS'
            ? p.journalAudit?.discontinuedDateLabel || ''
            : p.journalAudit?.status === 'VIGENTE_SCOPUS'
              ? `CiteScore Tracker ${p.journalAudit?.citeScoreTrackerYear || 2026}: ${p.journalAudit?.citeScoreTracker}`
              : p.journalAudit?.statusReason || '',
        Diagnostico_Forense:
          FORENSIC_BUCKET_META[p.forensicBucket]?.label || 'No indexada / Capítulo de libro',
        Alerta_Clonacion: p.journalAudit?.hijackAlert || '',
        Cuartil_Pago: p.quartile,
        Valor_Pagado_COP: p.paidCOP,
      }));

      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(journalRows),
        'Resumen_Revistas_Scopus',
      );
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(articleRows),
        'Articulos_Pendientes_APC',
      );
      await downloadStyledInstitutionalWorkbook(
        wb,
        `Auditoria_APC_Pendientes_Scopus_${new Date().toISOString().slice(0, 10)}.xlsx`,
        {
          reportTitle: 'Vigilancia Forense de Artículos Financiados con APC Pendientes de Scopus',
          subtitle: `${hasExternalYearFilter ? `Vigencia: ${externalYearsLabel} · ` : effectiveWatchYearFilter !== 'all' ? `Vigencia: ${effectiveWatchYearFilter} · ` : ''}Facultad: ${facFilter === 'all' ? 'Todas las facultades' : facFilter}`,
          includeBanner: true,
        },
      );
      toast.success(
        `Auditoría exportada (${articleRows.length} artículos y ${journalRows.length} revistas).`,
      );
    } catch {
      toast.error('No se pudo generar el archivo Excel de artículos pendientes.');
    } finally {
      setExportingWatch(false);
    }
  };

  const handleSaveRow = useCallback(
    async (id: string) => {
      const d = drafts[id];
      if (!d) return;
      setBusyRowId(id);
      try {
        const res = await fetch('/api/pipeline-afid', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'update_recovery',
            id,
            recovery_status: d.status,
            elsevier_ticket_code: d.ticket,
            notes: d.notes,
          }),
        });
        if (res.ok) {
          toast.success('Gestión de recuperación AF-ID actualizada en PostgreSQL.');
          await loadPipeline(false);
          onDataMutated?.();
        } else {
          const errJson = await res.json().catch(() => ({}));
          toast.error(errJson?.error || 'No fue posible guardar el seguimiento del caso.');
        }
      } catch {
        toast.error('Error de conexión al guardar el seguimiento.');
      } finally {
        setBusyRowId(null);
      }
    },
    [drafts, loadPipeline, onDataMutated],
  );

  const handleVerifyLiveScopus = useCallback(
    async (id: string) => {
      setBusyRowId(id);
      try {
        const res = await fetch('/api/pipeline-afid', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'verify_live_scopus', id }),
        });
        const json = await res.json().catch(() => ({}));
        if (json.verifiedInScopus) {
          toast.success(
            json.message ||
              'Confirmado en vivo en Elsevier Scopus: el artículo ya registra AF-ID Unisimón.',
          );
          await loadPipeline(false);
          onDataMutated?.();
        } else if (res.ok) {
          toast.info(
            json.message ||
              'Consultado en vivo en Elsevier Scopus: aún pendiente de actualización AF-ID.',
          );
        } else {
          toast.error(json.error || json.message || 'No fue posible verificar en Elsevier API.');
        }
      } catch {
        toast.error('Error de red al consultar la API en vivo de Elsevier Scopus.');
      } finally {
        setBusyRowId(null);
      }
    },
    [loadPipeline, onDataMutated],
  );

  /* ─── DataTable Column Definitions ─────────────────────────────────────── */

  const canEdit = Boolean(data?.canEdit);

  const facultyFunnelColumns = useMemo<ColumnDef<FacultyFunnelItem>[]>(
    () => [
      {
        id: 'facultad',
        header: 'Facultad / Unidad',
        accessorKey: 'faculty',
        cell: ({ row }) => (
          <div className="w-full min-w-0 text-left font-medium text-fg">
            {row.original.faculty}
          </div>
        ),
      },
      {
        id: 'similitud',
        header: 'Similitud',
        accessorFn: (r) => Number(r.similarity || 0),
        cell: ({ row }) => (
          <span className="font-mono text-xs tabular-nums text-fg-muted">
            {row.original.similarity || 0}
          </span>
        ),
      },
      {
        id: 'enago',
        header: 'ENAGO',
        accessorFn: (r) => Number(r.translations || 0),
        cell: ({ row }) => (
          <span className="font-mono text-xs tabular-nums text-fg">
            {row.original.translations || 0}
          </span>
        ),
      },
      {
        id: 'apc',
        header: 'APC',
        accessorFn: (r) => Number(r.apc || 0),
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold tabular-nums text-fg">
            {row.original.apc || 0}
          </span>
        ),
      },
      {
        id: 'scopus',
        header: 'Scopus',
        accessorFn: (r) => Number(r.scopusPublished || 0),
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold tabular-nums text-primary">
            {row.original.scopusPublished || 0}
          </span>
        ),
      },
      {
        id: 'q1q2_pct',
        header: '% Q1/Q2',
        accessorFn: (r) => Number(r.q1q2Pct || 0),
        cell: ({ row }) => (
          <Badge tone="info" size="sm" className="tabular-nums">
            {row.original.q1q2Pct || 0}%
          </Badge>
        ),
      },
      {
        id: 'pendientes_scopus',
        header: 'Pend. Scopus',
        accessorFn: (r) => Number(r.pendingScopus || 0),
        cell: ({ row }) => {
          const count = Number(row.original.pendingScopus || 0);
          return count > 0 ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 tabular-nums text-warning hover:text-fg"
              onClick={() =>
                startTransition(() => {
                  resetWatchFilters();
                  setFacFilter(row.original.faculty);
                  setSubTab('watchlist');
                })
              }
            >
              <Badge tone="warning" size="sm" className="tabular-nums">
                {count} pend.
              </Badge>
            </Button>
          ) : (
            <span className="font-mono text-xs tabular-nums text-fg-subtle">0</span>
          );
        },
      },
      {
        id: 'sin_afid',
        header: 'Sin AF-ID',
        accessorFn: (r) => Number(r.missingAfid || 0),
        cell: ({ row }) => {
          const count = Number(row.original.missingAfid || 0);
          return count > 0 ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 tabular-nums"
              onClick={() =>
                startTransition(() => {
                  resetAfidFilters();
                  setFacFilter(row.original.faculty);
                  setSubTab('afid');
                })
              }
            >
              <Badge tone="danger" size="sm" className="tabular-nums">
                {count} alerta{count === 1 ? '' : 's'}
              </Badge>
            </Button>
          ) : (
            <Badge tone="success" size="sm" className="tabular-nums">
              0 alertas
            </Badge>
          );
        },
      },
    ],
    [resetAfidFilters, resetWatchFilters],
  );

  const multiServiceColumns = useMemo<ColumnDef<MultiServiceDossierItem>[]>(
    () => [
      {
        id: 'codigo',
        header: 'Código',
        accessorKey: 'article_code',
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold text-fg sm:whitespace-nowrap">
            {row.original.article_code}
          </span>
        ),
      },
      {
        id: 'investigador',
        header: 'Investigador y Facultad',
        accessorKey: 'author_name',
        cell: ({ row }) => (
          <div className="w-full min-w-0 text-left">
            <div className="font-medium text-fg">{row.original.author_name}</div>
            <div className="text-xs text-primary">{row.original.faculty_name}</div>
          </div>
        ),
      },
      {
        id: 'manuscrito',
        header: 'Manuscrito y Revista',
        accessorKey: 'title',
        cell: ({ row }) => {
          const m = row.original;
          return (
            <div className="w-full min-w-0 text-left space-y-0.5">
              <div className="font-medium text-fg leading-snug line-clamp-2">{m.title}</div>
              <div className="text-xs text-fg-muted">
                {m.journal_name || 'Revista en definición'}
                {m.quartile ? ` · ${m.quartile}` : ''} ({m.year})
              </div>
            </div>
          );
        },
      },
      {
        id: 'servicios',
        header: 'Servicios Cruzados',
        accessorFn: (m) =>
          (m.has_similarity ? 1 : 0) + (m.has_translation ? 1 : 0) + (m.has_apc ? 1 : 0),
        cell: ({ row }) => {
          const m = row.original;
          return (
            <div className="flex flex-wrap items-center justify-end sm:justify-start gap-1">
              {m.has_similarity ? (
                <Badge tone="info" size="sm">
                  Similitud
                </Badge>
              ) : null}
              {m.has_translation ? (
                <Badge tone="primary" size="sm">
                  ENAGO
                </Badge>
              ) : null}
              {m.has_apc ? (
                <Badge tone="success" size="sm">
                  APC
                </Badge>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'inversion',
        header: 'Inversión Ejecutada',
        accessorFn: (m) =>
          Number(m.apc_cost_cop || 0) + Number(m.translation_cost_usd || 0) * 4000,
        cell: ({ row }) => {
          const m = row.original;
          const usd = Number(m.translation_cost_usd || 0);
          const cop = Number(m.apc_cost_cop || 0);
          return (
            <div className="min-w-0 flex flex-col items-end font-mono text-xs tabular-nums sm:whitespace-nowrap">
              {usd > 0 ? <span className="text-fg">USD ${usd.toFixed(2)}</span> : null}
              {cop > 0 ? <span className="font-semibold text-primary">{fmtCOP(cop)}</span> : null}
              {usd <= 0 && cop <= 0 ? <span className="text-fg-subtle">—</span> : null}
            </div>
          );
        },
      },
      {
        id: 'estado_scopus',
        header: 'Estado Scopus',
        accessorFn: (m) => (m.in_scopus ? (m.has_unisimon_afid ? 2 : 1) : 0),
        cell: ({ row }) => {
          const m = row.original;
          if (m.in_scopus) {
            return m.has_unisimon_afid ? (
              <Badge tone="success" size="sm" className="tabular-nums">
                Scopus AF-ID ({m.scopus_citations || 0} citas)
              </Badge>
            ) : (
              <Badge tone="danger" size="sm">
                En Scopus sin AF-ID
              </Badge>
            );
          }
          return (
            <Badge tone="warning" size="sm">
              En tránsito / evaluación
            </Badge>
          );
        },
      },
    ],
    [],
  );

  const afidRecoveryColumns = useMemo<ColumnDef<AfidRecoveryItem>[]>(
    () => [
      {
        id: 'publicacion',
        header: 'Publicación y Autor',
        accessorKey: 'title',
        cell: ({ row }) => {
          const item = row.original;
          const cleanDoi = String(item.scopus_doi || '').replace(/^https?:\/\/doi\.org\//i, '');
          return (
            <div className="w-full min-w-0 text-left space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-[11px] font-semibold tabular-nums text-fg-muted">
                  Vigencia {item.year}
                </span>
                {item.quartile ? (
                  <Badge tone={getQuartileBadgeTone(item.quartile)} size="sm">
                    {item.quartile}
                  </Badge>
                ) : null}
                <span className="text-xs font-medium text-primary">{item.faculty_name}</span>
              </div>

              <div className="font-semibold text-fg leading-snug">{item.title}</div>

              <div className="text-xs text-fg-muted">
                <span className="font-medium text-fg">{item.author_name}</span>
                {' · '}
                <span>{item.journal || 'Revista N/D'}</span>
              </div>

              {item.scopus_eid || cleanDoi ? (
                <div className="flex flex-wrap items-center gap-3 pt-0.5">
                  {item.scopus_eid ? (
                    <a
                      href={`https://www.scopus.com/record/display.uri?eid=${encodeURIComponent(item.scopus_eid)}&origin=resultslist`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-[11px] text-info hover:underline"
                    >
                      <span>EID: {item.scopus_eid}</span>
                      <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                    </a>
                  ) : null}
                  {cleanDoi ? (
                    <a
                      href={`https://doi.org/${cleanDoi}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-[11px] text-info hover:underline"
                    >
                      <span>DOI: {cleanDoi}</span>
                      <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                    </a>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'filiacion_scopus',
        header: 'Filiación Detectada en Scopus',
        accessorFn: (item) => item.scopus_afid_audit?.articleIndexedAffiliation || '',
        cell: ({ row }) => {
          const item = row.original;
          const audit = item.scopus_afid_audit;
          const isHom = audit?.issueType === 'HOMONIMIA_USB_VENEZUELA';
          const isMdpi = isRecoveryMdpi(item);
          const profOk = isAuthorProfileInUnisimon(item);
          const auid = audit?.scopusAuthorId || item.scopus_author_id;

          return (
            <div className="w-full min-w-0 text-left space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone={isHom ? 'warning' : 'neutral'} size="sm">
                  {isHom ? 'Homonimia USB Caracas [60026438]' : 'AF-ID Temporal / No Institucional'}
                </Badge>
                {isMdpi ? (
                  <Badge tone="accent" size="sm">
                    MDPI 10.3390/*
                  </Badge>
                ) : null}
              </div>

              {audit?.articleIndexedAffiliation ? (
                <div className="text-xs text-fg">
                  <span className="text-fg-muted">En artículo: </span>
                  <span className="font-semibold text-danger">
                    {audit.articleIndexedAffiliation}
                  </span>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px]">
                <span className={cn('font-medium', profOk ? 'text-success' : 'text-warning')}>
                  {profOk
                    ? 'AU-ID docente en Unisimón'
                    : `AU-ID desviado: ${audit?.authorCurrentProfileAffiliation || 'Sin consolidar'}`}
                </span>
                {auid ? (
                  <a
                    href={`https://www.scopus.com/authid/detail.uri?authorId=${encodeURIComponent(auid)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-mono text-info hover:underline"
                  >
                    <span>AU-ID {auid}</span>
                    <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                  </a>
                ) : null}
              </div>

              <div className="text-[11px] text-fg-muted">
                <span>AF-ID objetivo: </span>
                <code className="font-mono font-semibold text-primary">{item.target_afid}</code>
                <span> ({item.campus})</span>
              </div>
            </div>
          );
        },
      },
      {
        id: 'impacto_apc',
        header: 'Impacto y APC',
        accessorFn: (item) => Number(item.paid_cop || 0),
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div className="min-w-0 flex flex-col items-end tabular-nums sm:whitespace-nowrap space-y-0.5">
              <span className="font-mono text-xs font-semibold text-fg">
                {fmtCOP(item.paid_cop)}
              </span>
              <span className="text-xs font-medium text-info">
                {item.citations || 0} citaciones Scopus
              </span>
            </div>
          );
        },
      },
      {
        id: 'estado_gestion',
        header: 'Estado Gestión',
        accessorKey: 'recovery_status',
        cell: ({ row }) => {
          const item = row.original;
          const stMeta =
            RECOVERY_STATUS_META[item.recovery_status] ?? RECOVERY_STATUS_META.DETECTADO_SIN_AFID;
          return (
            <div className="min-w-0 flex flex-col items-end sm:items-start gap-1">
              <Badge tone={stMeta.badgeTone} size="sm" dot>
                {stMeta.label}
              </Badge>
              {item.elsevier_ticket_code ? (
                <span className="font-mono text-[11px] text-fg-muted">
                  Caso: {item.elsevier_ticket_code}
                </span>
              ) : null}
              <span className="text-[11px] text-fg-subtle">
                Gestor: {item.assigned_staff_name}
              </span>
            </div>
          );
        },
      },
      {
        id: 'acciones',
        header: 'Acciones',
        enableSorting: false,
        cell: ({ row }) => {
          const item = row.original;
          const isBusy = busyRowId === item.id;
          return (
            <div
              data-stack-full="true"
              className="w-full flex flex-wrap items-center justify-start sm:justify-end gap-1.5"
            >
              <Button
                type="button"
                variant="primary"
                size="sm"
                leftIcon={<Mail aria-hidden="true" />}
                onClick={() => setSelectedRecoveryId(item.id)}
              >
                Gestionar / Carta
              </Button>
              {canEdit ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  loading={isBusy}
                  leftIcon={<RefreshCw aria-hidden="true" />}
                  onClick={() => void handleVerifyLiveScopus(item.id)}
                >
                  Verificar API
                </Button>
              ) : null}
              <MetrikNativeShareButton
                title={`Recuperación AF-ID Scopus — ${item.author_name}`}
                text={buildAfidShareSummary(item)}
                label="Compartir"
                size="sm"
                variant="ghost"
              />
            </div>
          );
        },
      },
    ],
    [busyRowId, canEdit, handleVerifyLiveScopus],
  );

  const watchlistArticleColumns = useMemo<ColumnDef<WatchlistArticleItem>[]>(
    () => [
      {
        id: 'pago_apc',
        header: 'Año y Fecha Pago',
        accessorFn: (p) => Number(p.year || 0),
        cell: ({ row }) => {
          const p = row.original;
          const isDisc = p.journalAudit?.status === 'DESCONTINUADA_SCOPUS';
          return (
            <div className="min-w-0 flex flex-col items-end sm:items-start gap-0.5 tabular-nums sm:whitespace-nowrap">
              <span className="font-mono text-xs font-semibold text-fg">Vigencia {p.year}</span>
              <span className="font-mono text-[11px] text-fg-muted">{p.paidDate || 'Sin fecha'}</span>
              {isDisc ? (
                <Badge tone={p.paidAfterCutoff ? 'danger' : 'warning'} size="sm">
                  {p.paidAfterCutoff ? 'Post-corte' : 'Pre-corte'}
                </Badge>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'investigador',
        header: 'Investigador y Facultad',
        accessorKey: 'authorName',
        cell: ({ row }) => (
          <div className="w-full min-w-0 text-left">
            <div className="font-medium text-fg">{row.original.authorName}</div>
            <div className="text-xs text-primary">{row.original.faculty}</div>
          </div>
        ),
      },
      {
        id: 'articulo',
        header: 'Artículo Financiado',
        accessorKey: 'title',
        cell: ({ row }) => (
          <div className="w-full min-w-0 text-left font-medium text-fg leading-snug">
            {row.original.title}
          </div>
        ),
      },
      {
        id: 'revista',
        header: 'Revista e ISSN',
        accessorFn: (p) => p.journalAudit?.officialTitle || p.journal || '',
        cell: ({ row }) => {
          const p = row.original;
          const ja = p.journalAudit;
          const issnLabel =
            ja?.issns && ja.issns.length > 0 ? ja.issns.join(', ') : p.issn || null;
          return (
            <div className="w-full min-w-0 text-left space-y-0.5">
              <div className="flex flex-wrap items-center gap-1 font-medium text-fg">
                <span>{ja?.officialTitle || p.journal || '—'}</span>
                {ja?.scopusSourceUrl ? (
                  <a
                    href={ja.scopusSourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Abrir fuente oficial en Scopus"
                    className="inline-flex items-center text-info hover:underline"
                  >
                    <ExternalLink className="size-3.5" aria-hidden="true" />
                  </a>
                ) : null}
              </div>
              {issnLabel ? (
                <div className="font-mono text-[11px] text-fg-muted">ISSN {issnLabel}</div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'estado_forense',
        header: 'Estado Scopus y Diagnóstico Forense',
        accessorKey: 'forensicBucket',
        cell: ({ row }) => {
          const p = row.original;
          const ja = p.journalAudit;
          const isDisc = ja?.status === 'DESCONTINUADA_SCOPUS';
          const isVig = ja?.status === 'VIGENTE_SCOPUS';
          const bkMeta = FORENSIC_BUCKET_META[p.forensicBucket];

          return (
            <div className="w-full min-w-0 text-left space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone={isDisc ? 'danger' : isVig ? 'success' : 'neutral'} size="sm">
                  {isDisc
                    ? 'Descontinuada en Scopus'
                    : isVig
                      ? 'Vigente en Scopus'
                      : ja?.status === 'CAPITULO_LIBRO'
                        ? 'Capítulo de libro'
                        : 'No indexada en Scopus'}
                </Badge>
                {bkMeta ? (
                  <Badge tone={bkMeta.tone} size="sm">
                    {bkMeta.label}
                  </Badge>
                ) : null}
              </div>

              {isDisc && ja?.discontinuedDateLabel ? (
                <div className="text-xs font-medium text-danger">
                  Corte Scopus: {ja.discontinuedDateLabel}
                </div>
              ) : null}

              {isVig ? (
                <div className="text-xs text-fg-muted tabular-nums">
                  CiteScore Tracker {ja?.citeScoreTrackerYear || 2026}:{' '}
                  <span className="font-mono font-semibold text-fg">
                    {ja?.citeScoreTracker || '—'}
                  </span>
                </div>
              ) : null}

              {ja?.hijackAlert ? (
                <div className="inline-flex items-center gap-1 text-[11px] font-medium text-warning">
                  <AlertTriangle className="size-3 shrink-0" aria-hidden="true" />
                  <span>{ja.hijackAlert}</span>
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'cuartil',
        header: 'Cuartil',
        accessorKey: 'quartile',
        cell: ({ row }) => (
          <Badge tone={getQuartileBadgeTone(row.original.quartile)} size="sm">
            {row.original.quartile || 'S/C'}
          </Badge>
        ),
      },
      {
        id: 'valor_pagado',
        header: 'Valor Pagado (COP)',
        accessorFn: (p) => Number(p.paidCOP || 0),
        cell: ({ row }) => (
          <div className="font-mono text-xs font-semibold tabular-nums text-fg sm:text-right sm:whitespace-nowrap">
            {fmtCOP(row.original.paidCOP)}
          </div>
        ),
      },
      {
        id: 'ficha',
        header: 'Acciones',
        enableSorting: false,
        cell: ({ row }) => {
          const p = row.original;
          return (
            <div
              data-stack-full="true"
              className="w-full flex flex-wrap items-center justify-start sm:justify-end gap-1.5"
            >
              <Button
                type="button"
                variant="outline"
                size="sm"
                leftIcon={<Eye aria-hidden="true" />}
                onClick={() => setSelectedWatchId(p.id)}
              >
                Ficha
              </Button>
              <MetrikNativeShareButton
                title={`Auditoría APC Pendiente Scopus — ${p.authorName}`}
                text={buildWatchShareSummary(p)}
                label="Compartir"
                size="sm"
                variant="ghost"
              />
            </div>
          );
        },
      },
    ],
    [],
  );

  const journalSummaryColumns = useMemo<ColumnDef<PendingJournalSummaryItem>[]>(
    () => [
      {
        id: 'revista',
        header: 'Revista Oficial y Editorial',
        accessorKey: 'officialTitle',
        cell: ({ row }) => {
          const j = row.original;
          return (
            <div className="w-full min-w-0 text-left space-y-0.5">
              <div className="flex flex-wrap items-center gap-1.5 font-semibold text-fg">
                <span>{j.officialTitle}</span>
                {j.scopusSourceUrl ? (
                  <a
                    href={j.scopusSourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Abrir ficha oficial de ${j.officialTitle} en Scopus`}
                    className="inline-flex items-center text-info hover:underline"
                  >
                    <ExternalLink className="size-3.5" aria-hidden="true" />
                  </a>
                ) : null}
              </div>
              {j.publisher ? <div className="text-xs text-fg-muted">{j.publisher}</div> : null}
            </div>
          );
        },
      },
      {
        id: 'issn',
        header: 'ISSN',
        accessorFn: (j) => (j.issns || []).join(', '),
        cell: ({ row }) => (
          <span className="font-mono text-xs text-fg-muted sm:whitespace-nowrap">
            {(row.original.issns || []).join(', ') || '—'}
          </span>
        ),
      },
      {
        id: 'estado_scopus',
        header: 'Estado en Scopus',
        accessorKey: 'status',
        cell: ({ row }) => {
          const j = row.original;
          const isDisc = j.status === 'DESCONTINUADA_SCOPUS';
          const isVig = j.status === 'VIGENTE_SCOPUS';
          return (
            <Badge tone={isDisc ? 'danger' : isVig ? 'success' : 'neutral'} size="sm">
              {isDisc
                ? 'Descontinuada en Scopus'
                : isVig
                  ? 'Vigente en Scopus'
                  : j.status === 'CAPITULO_LIBRO'
                    ? 'Capítulo de libro'
                    : 'No indexada en Scopus'}
            </Badge>
          );
        },
      },
      {
        id: 'corte_vigencia',
        header: 'Fecha de Corte / CiteScore',
        accessorFn: (j) => j.discontinuedDateLabel || j.citeScoreTracker || '',
        cell: ({ row }) => {
          const j = row.original;
          const isDisc = j.status === 'DESCONTINUADA_SCOPUS';
          const isVig = j.status === 'VIGENTE_SCOPUS';
          if (isDisc) {
            return (
              <div className="w-full min-w-0 text-left space-y-0.5">
                <div className="text-xs font-semibold text-danger">
                  Corte: {j.discontinuedDateLabel || j.latestScopusDocDate || 'Cerrada'}
                </div>
                {j.statusReason ? (
                  <div className="text-[11px] text-fg-muted">{j.statusReason}</div>
                ) : null}
              </div>
            );
          }
          if (isVig) {
            return (
              <div className="w-full min-w-0 text-left space-y-0.5 tabular-nums">
                <div className="text-xs font-semibold text-success">
                  Activa · CiteScore Tracker {j.citeScoreTrackerYear || 2026}:{' '}
                  {j.citeScoreTracker || '—'}
                </div>
                <div className="text-[11px] text-fg-muted">
                  Cobertura {j.coverageStartYear || '—'}–Presente · Últ. doc:{' '}
                  {j.latestScopusDocDate || '2026'}
                </div>
                {j.hijackAlert ? (
                  <div className="inline-flex items-center gap-1 text-[11px] font-medium text-warning">
                    <AlertTriangle className="size-3 shrink-0" aria-hidden="true" />
                    <span>{j.hijackAlert}</span>
                  </div>
                ) : null}
              </div>
            );
          }
          return (
            <span className="text-xs text-fg-muted">
              {j.statusReason || 'Sin cobertura seriada en Scopus'}
            </span>
          );
        },
      },
      {
        id: 'articulos_afectados',
        header: 'Artículos y Años',
        accessorFn: (j) => Number(j.articlesCount || 0),
        cell: ({ row }) => {
          const j = row.original;
          const isDisc = j.status === 'DESCONTINUADA_SCOPUS';
          return (
            <div className="min-w-0 flex flex-col items-end sm:items-start gap-0.5 tabular-nums">
              <span className="font-mono text-xs font-semibold text-fg">
                {j.articlesCount} art{j.articlesCount === 1 ? '' : 's'} ({(j.years || []).join(', ')})
              </span>
              {isDisc ? (
                <span className="text-[11px] text-fg-muted">
                  {j.paidBeforeCutoffCount || 0} pre-corte · {j.paidAfterCutoffCount || 0} post-corte
                </span>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'monto_expuesto',
        header: 'Monto Total Expuesto',
        accessorFn: (j) => Number(j.totalCOP || 0),
        cell: ({ row }) => (
          <div className="font-mono text-xs font-semibold tabular-nums text-fg sm:text-right sm:whitespace-nowrap">
            {fmtCOP(row.original.totalCOP)}
          </div>
        ),
      },
      {
        id: 'filtrar',
        header: 'Acción',
        enableSorting: false,
        cell: ({ row }) => {
          const j = row.original;
          return (
            <div
              data-stack-full="true"
              className="w-full flex flex-wrap items-center justify-start sm:justify-end"
            >
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  startTransition(() => {
                    setWatchJournalKeyFilter(j.key);
                    setWatchViewMode('articles');
                  })
                }
              >
                Ver artículos ({j.articlesCount})
              </Button>
            </div>
          );
        },
      },
    ],
    [],
  );

  /* ─── Search Functions for MetrikDataTable ─────────────────────────────── */

  const searchMultiService = useCallback((m: MultiServiceDossierItem, q: string) => {
    const hay = `${m.article_code} ${m.author_name} ${m.faculty_name} ${m.title} ${m.journal_name || ''} ${m.scopus_doi || ''} ${m.scopus_eid || ''}`.toLowerCase();
    return hay.includes(q);
  }, []);

  const searchAfidRecovery = useCallback((r: AfidRecoveryItem, q: string) => {
    const audit = r.scopus_afid_audit || {};
    const hay = `${r.title} ${r.author_name} ${r.faculty_name} ${r.journal || ''} ${r.scopus_eid || ''} ${r.scopus_doi || ''} ${audit.articleIndexedAffiliation || ''} ${audit.authorCurrentProfileAffiliation || ''} ${audit.scopusAuthorId || ''} ${r.elsevier_ticket_code || ''}`.toLowerCase();
    return hay.includes(q);
  }, []);

  const searchWatchlistArticle = useCallback((p: WatchlistArticleItem, q: string) => {
    const hay = `${p.title} ${p.authorName} ${p.faculty} ${p.journal || ''} ${p.issn || ''} ${p.journalAudit?.officialTitle || ''} ${p.journalAudit?.discontinuedDateLabel || ''} ${p.paidDate || ''}`.toLowerCase();
    return hay.includes(q);
  }, []);

  const searchJournalSummary = useCallback((j: PendingJournalSummaryItem, q: string) => {
    const hay = `${j.officialTitle} ${(j.issns || []).join(' ')} ${j.publisher || ''} ${j.discontinuedDateLabel || ''} ${j.statusReason || ''}`.toLowerCase();
    return hay.includes(q);
  }, []);

  /* ─── Early States (Loading / Error) ───────────────────────────────────── */

  if (loading && !data) {
    return (
      <div className="metrik-scope w-full max-w-full min-w-0 font-sans text-fg">
        <MetrikLoadingState kpiCount={4} rows={6} />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="metrik-scope w-full max-w-full min-w-0 font-sans text-fg">
        <MetrikErrorState
          title="Error al cargar la auditoría AF-ID y tubería Scopus"
          message={error}
          onRetry={() => {
            setRefreshing(true);
            void loadPipeline(true);
          }}
        />
      </div>
    );
  }

  const f = data?.funnel ?? {};
  const apcPort = data?.apcPortfolio ?? {};

  const pctActual = pctStr(apcPort.consolidatedAfidCOP || 0, apcPort.totalExecutedCOP || 0);
  const pctRecuperado = pctStr(
    (apcPort.consolidatedAfidCOP || 0) + (apcPort.missingAfidCOP || 0),
    apcPort.totalExecutedCOP || 0,
  );

  const pendingTotalCount =
    f.pendingScopusCount ??
    (apcPort.pendingActiveCount || 0) + (apcPort.pendingClosedOrNonScopusCount || 0);
  const pendingTotalCOP =
    f.pendingScopusCOP ??
    (apcPort.pendingActiveCOP || 0) + (apcPort.pendingClosedOrNonScopusCOP || 0);

  const filteredRecoveriesCOP = filteredRecoveries.reduce(
    (s, r) => s + Number(r.paid_cop || 0),
    0,
  );
  const filteredRecoveriesCites = filteredRecoveries.reduce(
    (s, r) => s + Number(r.citations || 0),
    0,
  );
  const filteredWatchlistCOP = filteredWatchlist.reduce(
    (s, p) => s + Number(p.paidCOP || 0),
    0,
  );

  /* ─── Portfolio Conciliation Items (Section 2) ─────────────────────────── */

  const portfolioKpiItems: MetrikKpiItem[] = [
    {
      id: 'port-consolidados',
      label: '1. Consolidados con AF-ID Unisimón',
      value: `${apcPort.consolidatedAfidCount || 0} pagos`,
      hint: `${fmtCOP(apcPort.consolidatedAfidCOP || 0)} (${pctStr(apcPort.consolidatedAfidCOP || 0, apcPort.totalExecutedCOP || 0)} del capital · ${apcPort.consolidatedAfidCitations || 0} citas)`,
      badge: {
        text: pctStr(apcPort.consolidatedAfidCount || 0, apcPort.totalExecutedCount || 0),
        tone: 'success',
      },
      icon: <CheckCircle2 aria-hidden="true" />,
    },
    {
      id: 'port-sin-afid',
      label: '2. En Scopus sin AF-ID Unisimón',
      value: `${apcPort.missingAfidCount || 0} pagos`,
      hint: `${fmtCOP(apcPort.missingAfidCOP || 0)} (${pctStr(apcPort.missingAfidCOP || 0, apcPort.totalExecutedCOP || 0)} del capital · ${apcPort.missingAfidCitations || 0} citas)`,
      badge: {
        text: pctStr(apcPort.missingAfidCount || 0, apcPort.totalExecutedCount || 0),
        tone: 'danger',
      },
      icon: <ShieldAlert aria-hidden="true" />,
      active: subTab === 'afid',
      onClick: () => {
        setSubTab('afid');
        resetAfidFilters();
      },
    },
    {
      id: 'port-pendientes',
      label: '3. Pendientes de aparecer en Scopus',
      value: `${pendingTotalCount} pagos`,
      hint: `${fmtCOP(pendingTotalCOP)} (${pctStr(pendingTotalCOP, apcPort.totalExecutedCOP || 0)}) · ${f.overlapAfidVsPendingCount ?? 0} repetidos (${apcPort.pendingActiveCount || 0} vig. / ${apcPort.pendingClosedOrNonScopusCount || 0} cerr.)`,
      badge: {
        text: pctStr(pendingTotalCount, apcPort.totalExecutedCount || 0),
        tone: 'warning',
      },
      icon: <Clock aria-hidden="true" />,
      active: subTab === 'watchlist',
      onClick: () => {
        setSubTab('watchlist');
        resetWatchFilters();
      },
    },
  ];

  /* ─── Sub-Tab 1 KPI Items (Funnel) ─────────────────────────────────────── */

  const funnelKpiItems: MetrikKpiItem[] = [
    {
      id: 'funnel-step-1',
      label: 'Etapa 1 · Similitud Compilatio',
      value: f.withSimilarity || 0,
      hint: 'Manuscritos evaluados (meta <= 20%)',
      badge: { text: 'Integridad', tone: 'info' },
    },
    {
      id: 'funnel-step-2',
      label: 'Etapa 2 · Traducción ENAGO',
      value: f.withTranslation || 0,
      hint: `${f.multiServiceCount || 0} con ruta multiservicio`,
      badge: { text: 'Bilingüismo', tone: 'primary' },
    },
    {
      id: 'funnel-step-3',
      label: 'Etapa 3 · Apoyo Pago APC',
      value: f.withApc || 0,
      hint: `Conversión a Scopus: ${f.apcToScopusConversionPct || 0}%`,
      badge: { text: 'Financiación', tone: 'success' },
    },
    {
      id: 'funnel-step-4',
      label: 'Etapa 4 · Publicados en Scopus',
      value: f.inScopusCount || 0,
      hint: `${f.q1q2PublishedCount || 0} en Q1/Q2 (${f.q1q2SharePct || 0}%)`,
      badge: { text: 'Indexación', tone: 'primary' },
    },
    {
      id: 'funnel-step-5',
      label: 'Etapa 5 · Scopus con AF-ID Unisimón',
      value: `${f.inScopusWithAfidCount || 0} / ${f.inScopusCount || 0}`,
      hint: `${f.missingAfidActiveCount || 0} por recuperar AF-ID (${f.atRiskCitations || 0} citas)`,
      badge: {
        text: `${f.missingAfidActiveCount || 0} sin AF-ID`,
        tone: (f.missingAfidActiveCount || 0) > 0 ? 'danger' : 'success',
      },
      onClick: () => setSubTab('afid'),
    },
  ];

  /* ─── Sub-Tab 2 Cards (9 Interactive AF-ID Analytical Cards) ───────────── */

  const afidRootCauseKpis: MetrikKpiItem[] = [
    {
      id: 'afid-kpi-total',
      label: 'Total por Recuperar',
      value: `${afidAnalytics.totalCount} artículos`,
      hint: `${fmtCOP(afidAnalytics.totalCOP)} · ${afidAnalytics.totalCites} citas · ${afidAnalytics.q1q2Pct} Q1/Q2`,
      badge: { text: `Prom. ${fmtCompactCOP(afidAnalytics.avgCOP)}`, tone: 'neutral' },
      active: afidDiagFilter === 'all',
      onClick: () => setAfidDiagFilter('all'),
    },
    {
      id: 'afid-kpi-homonimia',
      label: 'Homonimia USB Caracas [60026438]',
      value: `${afidAnalytics.homonimia.count} arts (${pctStr(afidAnalytics.homonimia.count, afidAnalytics.totalCount)})`,
      hint: `${fmtCOP(afidAnalytics.homonimia.cop)} · ${afidAnalytics.homonimia.cites} citas en AF-ID Venezuela`,
      badge: { text: '60026438', tone: 'warning' },
      icon: <Building2 aria-hidden="true" />,
      active: afidDiagFilter === 'HOMONIMIA_CARACAS',
      onClick: () =>
        setAfidDiagFilter(afidDiagFilter === 'HOMONIMIA_CARACAS' ? 'all' : 'HOMONIMIA_CARACAS'),
    },
    {
      id: 'afid-kpi-temporal',
      label: 'AF-ID Temporal / No Institucional',
      value: `${afidAnalytics.temporal.count} arts (${pctStr(afidAnalytics.temporal.count, afidAnalytics.totalCount)})`,
      hint: `${fmtCOP(afidAnalytics.temporal.cop)} · ${afidAnalytics.temporal.cites} citas · Variante manuscrito`,
      badge: { text: 'Manuscrito', tone: 'neutral' },
      active: afidDiagFilter === 'AFID_TEMPORAL',
      onClick: () =>
        setAfidDiagFilter(afidDiagFilter === 'AFID_TEMPORAL' ? 'all' : 'AFID_TEMPORAL'),
    },
    {
      id: 'afid-kpi-mdpi',
      label: 'Concentración Editorial MDPI',
      value: `${afidAnalytics.mdpi.count} arts (${pctStr(afidAnalytics.mdpi.count, afidAnalytics.totalCount)})`,
      hint: `${fmtCOP(afidAnalytics.mdpi.cop)} · ${afidAnalytics.mdpi.cites} citas · Feed XML 10.3390/*`,
      badge: { text: '10.3390/*', tone: 'warning' },
      active: afidDiagFilter === 'MDPI_XML',
      onClick: () => setAfidDiagFilter(afidDiagFilter === 'MDPI_XML' ? 'all' : 'MDPI_XML'),
    },
    {
      id: 'afid-kpi-auid',
      label: 'Estado Perfil Docente AU-ID',
      value: `${afidAnalytics.perfilDesviado.count} desv. / ${afidAnalytics.perfilOk.count} OK`,
      hint: `Desv.: ${fmtCOP(afidAnalytics.perfilDesviado.cop)} (${afidAnalytics.perfilDesviado.cites} citas) · OK: ${afidAnalytics.perfilOk.cites} citas`,
      badge: {
        text: afidDiagFilter === 'PERFIL_OK' ? 'AU-ID OK' : 'AU-ID Desviado',
        tone: afidDiagFilter === 'PERFIL_OK' ? 'success' : 'danger',
      },
      active: afidDiagFilter === 'PERFIL_DESVIADO' || afidDiagFilter === 'PERFIL_OK',
      onClick: () =>
        setAfidDiagFilter(afidDiagFilter === 'PERFIL_DESVIADO' ? 'all' : 'PERFIL_DESVIADO'),
    },
  ];

  const afidStatusRows: MetrikCrossFilterRow[] = afidAnalytics.byStatus.map((st) => {
    const meta = RECOVERY_STATUS_META[st.status] ?? RECOVERY_STATUS_META.DETECTADO_SIN_AFID;
    return {
      id: st.status,
      label: meta.label,
      primaryMetric: `${st.count} arts`,
      secondaryLeft: `${fmtCompactCOP(st.cop)} · ${st.cites} citas`,
      secondaryRight: pctStr(st.count, afidAnalytics.totalCount),
      sharePct: afidAnalytics.totalCount > 0 ? (st.count / afidAnalytics.totalCount) * 100 : 0,
      tone: meta.segmentTone,
    };
  });

  const afidCampusRows: MetrikCrossFilterRow[] = [
    {
      id: 'Barranquilla',
      label: 'Barranquilla · AF-ID 60106970',
      primaryMetric: fmtCompactCOP(afidAnalytics.bq.cop),
      secondaryLeft: `${afidAnalytics.bq.count} arts · ${afidAnalytics.bq.cites} citas`,
      secondaryRight: pctStr(afidAnalytics.bq.cop, afidAnalytics.totalCOP),
      sharePct: afidAnalytics.totalCOP > 0 ? (afidAnalytics.bq.cop / afidAnalytics.totalCOP) * 100 : 0,
      tone: 'primary',
    },
    {
      id: 'Cúcuta',
      label: 'Cúcuta · AF-ID 60112687',
      primaryMetric: fmtCompactCOP(afidAnalytics.cuc.cop),
      secondaryLeft: `${afidAnalytics.cuc.count} arts · ${afidAnalytics.cuc.cites} citas`,
      secondaryRight: pctStr(afidAnalytics.cuc.cop, afidAnalytics.totalCOP),
      sharePct:
        afidAnalytics.totalCOP > 0 ? (afidAnalytics.cuc.cop / afidAnalytics.totalCOP) * 100 : 0,
      tone: 'info',
    },
  ];

  const afidQuartileRows: MetrikCrossFilterRow[] = [
    {
      id: 'Q1',
      label: 'Cuartil Q1 (Alto Impacto)',
      primaryMetric: fmtCompactCOP(afidAnalytics.q1.cop),
      secondaryLeft: `${afidAnalytics.q1.count} arts · ${afidAnalytics.q1.cites} citas`,
      secondaryRight: pctStr(afidAnalytics.q1.cop, afidAnalytics.totalCOP),
      sharePct: afidAnalytics.totalCOP > 0 ? (afidAnalytics.q1.cop / afidAnalytics.totalCOP) * 100 : 0,
      tone: 'success',
    },
    {
      id: 'Q2',
      label: 'Cuartil Q2',
      primaryMetric: fmtCompactCOP(afidAnalytics.q2.cop),
      secondaryLeft: `${afidAnalytics.q2.count} arts · ${afidAnalytics.q2.cites} citas`,
      secondaryRight: pctStr(afidAnalytics.q2.cop, afidAnalytics.totalCOP),
      sharePct: afidAnalytics.totalCOP > 0 ? (afidAnalytics.q2.cop / afidAnalytics.totalCOP) * 100 : 0,
      tone: 'info',
    },
    ...(afidAnalytics.qOther.count > 0
      ? [
          {
            id: 'OTROS',
            label: 'Cuartil Q3 / Q4 / S/C',
            primaryMetric: fmtCompactCOP(afidAnalytics.qOther.cop),
            secondaryLeft: `${afidAnalytics.qOther.count} arts · ${afidAnalytics.qOther.cites} citas`,
            secondaryRight: pctStr(afidAnalytics.qOther.cop, afidAnalytics.totalCOP),
            sharePct:
              afidAnalytics.totalCOP > 0
                ? (afidAnalytics.qOther.cop / afidAnalytics.totalCOP) * 100
                : 0,
            tone: 'warning' as const,
          },
        ]
      : []),
  ];

  const afidTopAuthorRows: MetrikCrossFilterRow[] = afidAnalytics.topAuthors
    .slice(0, 6)
    .map((au) => ({
      id: au.author,
      label: au.author,
      primaryMetric: fmtCompactCOP(au.cop),
      secondaryLeft: `${au.count} art${au.count === 1 ? '' : 's'} · ${au.cites} citas`,
      secondaryRight: (
        <span className={cn('font-semibold', au.profileDeviated ? 'text-warning' : 'text-success')}>
          {au.profileDeviated ? 'AU-ID desviado' : 'AU-ID Unisimón'}
        </span>
      ),
      sharePct: afidAnalytics.totalCOP > 0 ? (au.cop / afidAnalytics.totalCOP) * 100 : 0,
      tone: au.profileDeviated ? 'warning' : 'primary',
    }));

  /* ─── Sub-Tab 3 Cards (13 Interactive Watchlist Forensic Cards) ────────── */

  const effectiveMissingAfidCount = hasExternalYearFilter
    ? afidAnalytics.activeCount
    : (f.missingAfidActiveCount ?? afidAnalytics.activeCount);
  const effectiveAtRiskCOP = hasExternalYearFilter
    ? afidAnalytics.activeCOP
    : (f.atRiskCOP ?? afidAnalytics.activeCOP);
  const effectiveAtRiskCites = hasExternalYearFilter
    ? afidAnalytics.activeCites
    : (f.atRiskCitations ?? afidAnalytics.activeCites);

  const effectivePendingCount = hasExternalYearFilter
    ? watchAnalytics.totalCount
    : (f.pendingScopusCount || 0);
  const effectivePendingCOP = hasExternalYearFilter
    ? watchAnalytics.totalCOP
    : (f.pendingScopusCOP || 0);
  const effectiveDiscArts = hasExternalYearFilter
    ? watchAnalytics.discCount
    : (f.pendingDiscontinuedArticlesCount || 0);
  const effectiveDiscJournals = hasExternalYearFilter
    ? watchAnalytics.discJournalsCount
    : (f.pendingDiscontinuedJournalsCount || 0);
  const effectiveDiscCOP = hasExternalYearFilter
    ? watchAnalytics.discCOP
    : (f.pendingDiscontinuedCOP || 0);
  const effectiveVigArts = hasExternalYearFilter
    ? watchAnalytics.vigCount
    : (f.pendingActiveArticlesCount || 0);
  const effectiveVigJournals = hasExternalYearFilter
    ? watchAnalytics.vigJournalsCount
    : (f.pendingActiveJournalsCount || 0);
  const effectiveVigCOP = hasExternalYearFilter
    ? watchAnalytics.vigCOP
    : (f.pendingActiveCOP || 0);
  const effectiveNonScopusArts = hasExternalYearFilter
    ? watchAnalytics.nonScopusCount
    : (f.pendingNonScopusArticlesCount || 0);
  const effectiveNonScopusCOP = hasExternalYearFilter
    ? watchAnalytics.nonScopusCOP
    : (f.pendingNonScopusCOP || 0);

  const watchCoverageKpis: MetrikKpiItem[] = [
    {
      id: 'watch-cov-all',
      label: 'Total Pendientes de Scopus',
      value: `${effectivePendingCount} arts · ${watchAnalytics.totalSources} revistas`,
      hint: `${fmtCOP(effectivePendingCOP)} · ${f.overlapAfidVsPendingCount ?? 0} repetidos frente a AF-ID`,
      badge: { text: '100%', tone: 'neutral' },
      active: watchJournalStatusFilter === 'all' && watchForensicFilter === 'all',
      onClick: () => {
        setWatchJournalStatusFilter('all');
        setWatchForensicFilter('all');
      },
    },
    {
      id: 'watch-cov-disc',
      label: 'Revistas Descontinuadas en Scopus',
      value: `${effectiveDiscArts} arts · ${effectiveDiscJournals} revistas`,
      hint: `${fmtCOP(effectiveDiscCOP)} (${pctStr(effectiveDiscCOP, effectivePendingCOP || 1)} del monto)`,
      badge: {
        text: pctStr(effectiveDiscArts, effectivePendingCount || 1),
        tone: 'danger',
      },
      icon: <AlertTriangle aria-hidden="true" />,
      active: watchJournalStatusFilter === 'DESCONTINUADA_SCOPUS',
      onClick: () =>
        setWatchJournalStatusFilter(
          watchJournalStatusFilter === 'DESCONTINUADA_SCOPUS' ? 'all' : 'DESCONTINUADA_SCOPUS',
        ),
    },
    {
      id: 'watch-cov-vig',
      label: 'Revistas Vigentes en Scopus',
      value: `${effectiveVigArts} arts · ${effectiveVigJournals} revistas`,
      hint: `${fmtCOP(effectiveVigCOP)} (${pctStr(effectiveVigCOP, effectivePendingCOP || 1)} del monto)`,
      badge: {
        text: pctStr(effectiveVigArts, effectivePendingCount || 1),
        tone: 'success',
      },
      icon: <CheckCircle2 aria-hidden="true" />,
      active: watchJournalStatusFilter === 'VIGENTE_SCOPUS',
      onClick: () =>
        setWatchJournalStatusFilter(
          watchJournalStatusFilter === 'VIGENTE_SCOPUS' ? 'all' : 'VIGENTE_SCOPUS',
        ),
    },
    {
      id: 'watch-cov-otras',
      label: 'No Indexadas / Capítulo Libro',
      value: `${effectiveNonScopusArts} registros`,
      hint: `${fmtCOP(effectiveNonScopusCOP)} (${pctStr(effectiveNonScopusCOP, effectivePendingCOP || 1)} del monto)`,
      badge: {
        text: pctStr(effectiveNonScopusArts, effectivePendingCount || 1),
        tone: 'neutral',
      },
      icon: <BookOpen aria-hidden="true" />,
      active: watchJournalStatusFilter === 'OTRAS',
      onClick: () =>
        setWatchJournalStatusFilter(watchJournalStatusFilter === 'OTRAS' ? 'all' : 'OTRAS'),
    },
  ];

  const watchForensicKpis: MetrikKpiItem[] = [
    {
      id: 'forensic-antes-corte',
      label: 'Pagados ANTES del Corte Scopus',
      value: `${watchAnalytics.buckets.DESCONTINUADA_ANTES_CORTE.count} arts`,
      hint: `${fmtCOP(watchAnalytics.buckets.DESCONTINUADA_ANTES_CORTE.cop)} · Reclamables a Elsevier`,
      badge: {
        text: pctStr(
          watchAnalytics.buckets.DESCONTINUADA_ANTES_CORTE.cop,
          watchAnalytics.totalCOP || 1,
        ),
        tone: 'warning',
      },
      active: watchForensicFilter === 'DESCONTINUADA_ANTES_CORTE',
      onClick: () => {
        setWatchForensicFilter(
          watchForensicFilter === 'DESCONTINUADA_ANTES_CORTE' ? 'all' : 'DESCONTINUADA_ANTES_CORTE',
        );
        setWatchJournalStatusFilter('all');
      },
    },
    {
      id: 'forensic-tras-corte',
      label: 'Pagados DESPUÉS del Corte Scopus',
      value: `${watchAnalytics.buckets.DESCONTINUADA_TRAS_CORTE.count} arts`,
      hint: `${fmtCOP(watchAnalytics.buckets.DESCONTINUADA_TRAS_CORTE.cop)} · Revista ya cerrada al pagar`,
      badge: {
        text: pctStr(
          watchAnalytics.buckets.DESCONTINUADA_TRAS_CORTE.cop,
          watchAnalytics.totalCOP || 1,
        ),
        tone: 'danger',
      },
      active: watchForensicFilter === 'DESCONTINUADA_TRAS_CORTE',
      onClick: () => {
        setWatchForensicFilter(
          watchForensicFilter === 'DESCONTINUADA_TRAS_CORTE' ? 'all' : 'DESCONTINUADA_TRAS_CORTE',
        );
        setWatchJournalStatusFilter('all');
      },
    },
    {
      id: 'forensic-transito',
      label: 'En Tránsito Reciente (2025–2026)',
      value: `${watchAnalytics.buckets.TRANSITO_RECIENTE.count} arts`,
      hint: `${fmtCOP(watchAnalytics.buckets.TRANSITO_RECIENTE.cop)} · Fuente activa en curso`,
      badge: {
        text: pctStr(watchAnalytics.buckets.TRANSITO_RECIENTE.cop, watchAnalytics.totalCOP || 1),
        tone: 'success',
      },
      active: watchForensicFilter === 'TRANSITO_RECIENTE',
      onClick: () => {
        setWatchForensicFilter(
          watchForensicFilter === 'TRANSITO_RECIENTE' ? 'all' : 'TRANSITO_RECIENTE',
        );
        setWatchJournalStatusFilter('all');
      },
    },
    {
      id: 'forensic-f1000',
      label: 'En Revisión Abierta F1000Research',
      value: `${watchAnalytics.buckets.OPEN_PEER_REVIEW.count} arts`,
      hint: `${fmtCOP(watchAnalytics.buckets.OPEN_PEER_REVIEW.cop)} · Requiere aprobar pares`,
      badge: {
        text: pctStr(watchAnalytics.buckets.OPEN_PEER_REVIEW.cop, watchAnalytics.totalCOP || 1),
        tone: 'info',
      },
      active: watchForensicFilter === 'OPEN_PEER_REVIEW',
      onClick: () => {
        setWatchForensicFilter(
          watchForensicFilter === 'OPEN_PEER_REVIEW' ? 'all' : 'OPEN_PEER_REVIEW',
        );
        setWatchJournalStatusFilter('all');
      },
    },
    {
      id: 'forensic-rezago',
      label: 'Rezago Crítico (<= 2024) Activa',
      value: `${watchAnalytics.buckets.REZAGADO_VIGENTE.count} arts`,
      hint: `${fmtCOP(watchAnalytics.buckets.REZAGADO_VIGENTE.cop)} · Validar DOI o cambio título`,
      badge: {
        text: pctStr(watchAnalytics.buckets.REZAGADO_VIGENTE.cop, watchAnalytics.totalCOP || 1),
        tone: 'primary',
      },
      active: watchForensicFilter === 'REZAGADO_VIGENTE',
      onClick: () => {
        setWatchForensicFilter(
          watchForensicFilter === 'REZAGADO_VIGENTE' ? 'all' : 'REZAGADO_VIGENTE',
        );
        setWatchJournalStatusFilter('all');
      },
    },
    {
      id: 'forensic-clon',
      label: 'Alerta Histórica Revista Clonada',
      value: `${watchAnalytics.buckets.ALERTA_CLONACION.count} arts`,
      hint: `${fmtCOP(watchAnalytics.buckets.ALERTA_CLONACION.cop)} · Dominios espejo detectados`,
      badge: {
        text: pctStr(watchAnalytics.buckets.ALERTA_CLONACION.cop, watchAnalytics.totalCOP || 1),
        tone: 'warning',
      },
      active: watchForensicFilter === 'ALERTA_CLONACION',
      onClick: () => {
        setWatchForensicFilter(
          watchForensicFilter === 'ALERTA_CLONACION' ? 'all' : 'ALERTA_CLONACION',
        );
        setWatchJournalStatusFilter('all');
      },
    },
  ];

  const watchFacultyRows: MetrikCrossFilterRow[] = watchAnalytics.byFaculty.map((fc) => ({
    id: fc.faculty,
    label: fc.faculty,
    primaryMetric: fmtCompactCOP(fc.cop),
    secondaryLeft: `${fc.total} arts totales`,
    secondaryRight: (
      <span className="tabular-nums">
        <span className="font-semibold text-success">{fc.vigCount} vig.</span>
        {' · '}
        <span className="font-semibold text-danger">{fc.discCount} desc.</span>
      </span>
    ),
    sharePct: fc.cop > 0 ? (fc.vigCOP / fc.cop) * 100 : 0,
    tone: 'success',
    secondarySharePct: fc.cop > 0 ? (fc.discCOP / fc.cop) * 100 : 0,
    secondaryTone: 'danger',
  }));

  const watchYearRows: MetrikCrossFilterRow[] = watchAnalytics.byYear.map((yr) => ({
    id: String(yr.year),
    label: `Vigencia ${yr.year} (${yr.total} arts)`,
    primaryMetric: fmtCompactCOP(yr.cop),
    secondaryLeft: `${pctStr(yr.cop, watchAnalytics.totalCOP || 1)} del monto pendiente`,
    secondaryRight: (
      <span className="tabular-nums">
        <span className="font-semibold text-success">{yr.vigCount}V</span>
        {' / '}
        <span className="font-semibold text-danger">{yr.discCount}D</span>
      </span>
    ),
    sharePct: yr.cop > 0 ? (yr.vigCOP / yr.cop) * 100 : 0,
    tone: 'success',
    secondarySharePct: yr.cop > 0 ? (yr.discCOP / yr.cop) * 100 : 0,
    secondaryTone: 'danger',
  }));

  const maxTopJournalCOP = watchAnalytics.topJournalsByCOP[0]?.totalCOP || 1;
  const watchTopJournalRows: MetrikCrossFilterRow[] = watchAnalytics.topJournalsByCOP.map((jr) => {
    const isDisc = jr.status === 'DESCONTINUADA_SCOPUS';
    return {
      id: jr.key,
      label: jr.officialTitle,
      primaryMetric: fmtCompactCOP(jr.totalCOP),
      secondaryLeft: `${jr.articlesCount} art${jr.articlesCount === 1 ? '' : 's'} (${(jr.years || []).join(', ')})`,
      secondaryRight: (
        <span
          className={cn(
            'font-semibold',
            isDisc ? 'text-danger' : jr.hijackAlert ? 'text-warning' : 'text-success',
          )}
        >
          {isDisc
            ? `Cerrada (${jr.latestScopusDocDate?.slice(0, 7) || 'Scopus'})`
            : jr.hijackAlert
              ? 'Vigente · Alerta clon'
              : `Vigente · CS ${jr.citeScoreTracker || '—'}`}
        </span>
      ),
      sharePct: maxTopJournalCOP > 0 ? (jr.totalCOP / maxTopJournalCOP) * 100 : 0,
      tone: isDisc ? 'danger' : jr.hijackAlert ? 'warning' : 'success',
    };
  });

  const activeRecoveryDraft = selectedRecoveryItem
    ? drafts[selectedRecoveryItem.id] ?? {
        status: selectedRecoveryItem.recovery_status || 'DETECTADO_SIN_AFID',
        ticket: selectedRecoveryItem.elsevier_ticket_code || '',
        notes: selectedRecoveryItem.notes || '',
      }
    : null;

  return (
    <div className="metrik-scope w-full max-w-full min-w-0 space-y-4 sm:space-y-5 font-sans text-fg">
      <Tabs
        value={subTab}
        onValueChange={(v) => startTransition(() => setSubTab(v as SubTabKey))}
        className="w-full max-w-full min-w-0 space-y-4 sm:space-y-5"
      >
        {/* 1. Cabecera de Sub-Pestañas Sincronizadas con URL + Acciones Globales */}
        <Card className="w-full max-w-full min-w-0 rounded-xl bg-surface shadow-xs">
          <CardContent className="px-3.5 pt-3 pb-0 sm:px-5 sm:pt-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-[10.5px] uppercase tracking-widest text-fg-subtle">
                Tubería Editorial · Recuperación AF-ID · Vigilancia Forense APC
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <MetrikShareViewButton
                  title="Auditoría AF-ID y Bolsa APC Scopus — Unisimón"
                  summaryText="Corte interactivo de recuperación AF-ID Scopus y vigilancia forense de artículos financiados con APC — Universidad Simón Bolívar."
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  loading={refreshing}
                  leftIcon={<RefreshCw aria-hidden="true" />}
                  onClick={() => void handleManualRefresh()}
                >
                  Actualizar en Vivo
                </Button>
              </div>
            </div>

            <MetrikScrollableTabsList>
              <TabsTrigger value="funnel" className="inline-flex items-center gap-1.5">
                <Layers className="size-4 shrink-0" aria-hidden="true" />
                <span>1. Embudo Borrador a Scopus</span>
                <Badge tone="primary" size="sm" className="tabular-nums">
                  {f.totalUnifiedDossiers || 0}
                </Badge>
              </TabsTrigger>

              <TabsTrigger value="afid" className="inline-flex items-center gap-1.5">
                <ShieldAlert className="size-4 shrink-0" aria-hidden="true" />
                <span>2. Recuperación AF-ID Scopus</span>
                <Badge tone="danger" size="sm" className="tabular-nums">
                  {effectiveMissingAfidCount} · {fmtCompactCOP(effectiveAtRiskCOP)}
                </Badge>
              </TabsTrigger>

              <TabsTrigger value="watchlist" className="inline-flex items-center gap-1.5">
                <Clock className="size-4 shrink-0" aria-hidden="true" />
                <span>3. Financiados APC Pendientes de Scopus</span>
                <Badge tone="warning" size="sm" className="tabular-nums">
                  {effectivePendingCount} · {fmtCompactCOP(effectivePendingCOP)}
                </Badge>
              </TabsTrigger>
            </MetrikScrollableTabsList>
          </CardContent>
        </Card>

        {/* 2. Bloque Persistente: Conciliación Integral Bolsa APC Ejecutada (visible en afid y watchlist) */}
        {(subTab === 'afid' || subTab === 'watchlist') &&
        (apcPort.totalExecutedCount || 0) > 0 ? (
          <MetrikSectionCard
            eyebrow="CONCILIACIÓN INTEGRAL BOLSA APC EJECUTADA (2020–2026) · CONJUNTOS 100% EXCLUYENTES"
            title={`${apcPort.totalExecutedCount || 0} pagos ejecutados por ${fmtCOP(apcPort.totalExecutedCOP || 0)}`}
            description={`Al vincular los ${apcPort.missingAfidCount || 0} artículos ya indexados sin AF-ID (${apcPort.missingAfidCitations || 0} citaciones), la totalidad del capital publicado suma directamente al perfil institucional en Scopus.`}
            actions={
              <Badge tone="success" size="md" className="tabular-nums">
                Efectividad recuperable: de {pctActual} a {pctRecuperado}
              </Badge>
            }
            contentClassName="space-y-4"
          >
            <MetrikKpiStrip columns={3} items={portfolioKpiItems} />

            <div className="space-y-2">
              <MetrikSegmentedBar
                showLegend={false}
                ariaLabel="Distribución proporcional de la bolsa APC ejecutada"
                segments={[
                  {
                    id: 'seg-consolidados',
                    label: 'Consolidados AF-ID Unisimón',
                    value: apcPort.consolidatedAfidCOP || 0,
                    tone: 'success',
                    detail: `${apcPort.consolidatedAfidCount || 0} (${pctActual})`,
                  },
                  {
                    id: 'seg-sin-afid',
                    label: 'En Scopus sin AF-ID Unisimón',
                    value: apcPort.missingAfidCOP || 0,
                    tone: 'danger',
                    detail: `${apcPort.missingAfidCount || 0} (${pctStr(apcPort.missingAfidCOP || 0, apcPort.totalExecutedCOP || 0)})`,
                  },
                  {
                    id: 'seg-pendientes',
                    label: 'Pendientes de aparecer en Scopus',
                    value: pendingTotalCOP,
                    tone: 'warning',
                    detail: `${pendingTotalCount} (${pctStr(pendingTotalCOP, apcPort.totalExecutedCOP || 0)})`,
                  },
                ]}
              />

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs tabular-nums">
                <span className="inline-flex items-center gap-1.5 text-fg-muted">
                  <span aria-hidden="true" className="size-2 rounded-full bg-success shrink-0" />
                  <span className="font-medium text-fg">Consolidados AF-ID:</span>
                  <span className="font-mono text-[11px]">
                    {apcPort.consolidatedAfidCount || 0} ({pctActual})
                  </span>
                </span>

                <button
                  type="button"
                  onClick={() =>
                    startTransition(() => {
                      setSubTab('afid');
                      resetAfidFilters();
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-sm text-fg-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span aria-hidden="true" className="size-2 rounded-full bg-danger shrink-0" />
                  <span className="font-medium text-fg underline decoration-border-strong underline-offset-2">
                    En Scopus sin AF-ID:
                  </span>
                  <span className="font-mono text-[11px]">
                    {apcPort.missingAfidCount || 0} (
                    {pctStr(apcPort.missingAfidCOP || 0, apcPort.totalExecutedCOP || 0)})
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    startTransition(() => {
                      setSubTab('watchlist');
                      resetWatchFilters();
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-sm text-fg-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span aria-hidden="true" className="size-2 rounded-full bg-warning shrink-0" />
                  <span className="font-medium text-fg underline decoration-border-strong underline-offset-2">
                    Pendientes de Scopus:
                  </span>
                  <span className="font-mono text-[11px]">
                    {pendingTotalCount} ({pctStr(pendingTotalCOP, apcPort.totalExecutedCOP || 0)})
                  </span>
                </button>
              </div>
            </div>
          </MetrikSectionCard>
        ) : null}

        {/* 3. Sub-Pestaña 1: Embudo Borrador -> Similitud -> ENAGO -> APC -> Scopus */}
        <TabsContent value="funnel" className="mt-0 space-y-4 sm:space-y-5">
          <MetrikKpiStrip columns={5} items={funnelKpiItems} />

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 min-w-0">
            <MetrikSectionCard
              eyebrow={
                hasExternalYearFilter
                  ? `SERIE INTERANUAL · VIGENCIA ${externalYearsLabel}`
                  : 'SERIE INTERANUAL 2020–2026'
              }
              title="Evolución Histórica de la Tubería Editorial"
              description="Articulación interanual entre Traducciones ENAGO, Pagos APC e Indexación Efectiva en Scopus con AF-ID institucional."
              className="xl:col-span-5"
            >
              <div className="h-64 sm:h-72 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <BarChart data={baseByYear}>
                    <CartesianGrid strokeDasharray="3 3" stroke={METRIK_CHART_COLORS.border} />
                    <XAxis dataKey="year" tick={METRIK_CHART_AXIS_TICK} />
                    <YAxis tick={METRIK_CHART_AXIS_TICK} />
                    <Tooltip contentStyle={METRIK_CHART_TOOLTIP_STYLE} />
                    <Legend />
                    <Bar
                      dataKey="translations"
                      name="Traducciones ENAGO"
                      fill={METRIK_CHART_COLORS.blue}
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="apc"
                      name="Financiados APC"
                      fill={METRIK_CHART_COLORS.teal}
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="scopusWithAfid"
                      name="Scopus con AF-ID USB"
                      fill={METRIK_CHART_COLORS.tealDark}
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </MetrikSectionCard>

            <MetrikSectionCard
              eyebrow="DESGLOSE POR UNIDAD ACADÉMICA"
              title="Conversión a Scopus y Brechas AF-ID por Facultad Oficial"
              description="Efectividad de impacto Q1/Q2 y alertas operativas activas (clic en alertas abre el filtro correspondiente)."
              className="xl:col-span-7"
            >
              <MetrikDataTable
                columns={facultyFunnelColumns}
                data={data?.byFaculty ?? []}
                pageSize={10}
                hideToolbar
                stackOnMobile
                emptyTitle="Sin facultades registradas"
                emptyDescription="No hay expedientes consolidados para el alcance actual."
              />
            </MetrikSectionCard>
          </div>

          <MetrikSectionCard
            eyebrow={
              hasExternalYearFilter
                ? `TRAZABILIDAD RELACIONAL EN POSTGRESQL · VIGENCIA ${externalYearsLabel}`
                : 'TRAZABILIDAD RELACIONAL EN POSTGRESQL'
            }
            title={`Expedientes con Ruta Multiservicio Integrada (${baseMultiServiceItems.length})`}
            description="Manuscritos enlazados automáticamente que combinaron Revisión de Similitud Compilatio, Traducción ENAGO y/o Financiación APC hasta su publicación."
          >
            <MetrikDataTable
              columns={multiServiceColumns}
              data={baseMultiServiceItems}
              resetKey={`multi|${externalYearsKey}`}
              searchFn={searchMultiService}
              searchPlaceholder="Buscar por código, investigador, facultad, manuscrito o revista..."
              searchAriaLabel="Buscar expedientes con ruta multiservicio"
              pageSize={15}
              stackOnMobile
              emptyTitle="No se encontraron expedientes multiservicio"
              emptyDescription="Ajusta los criterios de búsqueda para visualizar los manuscritos cruzados."
            />
          </MetrikSectionCard>
        </TabsContent>

        {/* 4. Sub-Pestaña 2: Centro de Recuperación AF-ID Scopus (9 Tarjetas + Tabla + Sheet) */}
        <TabsContent value="afid" className="mt-0 space-y-4 sm:space-y-5">
          <MetrikSectionCard
            eyebrow={
              hasExternalYearFilter
                ? `RECUPERACIÓN DE INDICADORES SCOPUS · VIGENCIA ${externalYearsLabel} · AF-ID 60106970 / 60112687`
                : 'RECUPERACIÓN DE INDICADORES INSTITUCIONALES SCOPUS · AF-ID 60106970 (BARRANQUILLA) / 60112687 (CÚCUTA)'
            }
            title="Artículos Financiados con APC en Scopus sin Afiliación Unisimón"
            description="Cada artículo corregido ante Elsevier incorpora inmediatamente la publicación y sus citaciones al perfil institucional SCImago/Scopus de la Universidad Simón Bolívar."
            actions={
              <>
                <Badge tone="danger" size="md" className="tabular-nums">
                  {fmtCOP(effectiveAtRiskCOP)} por recuperar · {effectiveAtRiskCites} citas
                </Badge>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  loading={exportingAfid}
                  leftIcon={<FileSpreadsheet aria-hidden="true" />}
                  onClick={() => void handleExportAfidExcel()}
                >
                  Exportar Excel ({filteredRecoveries.length})
                </Button>
              </>
            }
            contentClassName="space-y-4"
          >
            {/* Fila 1: 5 KPIs de Causa Raíz Clicables */}
            <div className="space-y-1.5">
              <div className="font-mono text-[10.5px] uppercase tracking-widest text-fg-subtle">
                Diagnóstico Forense de Causa Raíz y Salud de Perfil AU-ID (clic filtra en vivo)
              </div>
              <MetrikKpiStrip columns={5} items={afidRootCauseKpis} />
            </div>

            {/* Fila 2: 4 Tarjetas Analíticas Cruzadas (Estado · Sede+Facultad · Cuartil · Top Docentes) */}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 min-w-0">
              <MetrikCrossFilterCard
                eyebrow="FLUJO OPERATIVO"
                title="Estado de Gestión / Radicación"
                icon={<Scale aria-hidden="true" />}
                rows={afidStatusRows}
                selectedId={statusFilter === 'all' ? null : statusFilter}
                onSelect={(id) => setStatusFilter(statusFilter === id ? 'all' : id)}
                footer={
                  <button
                    type="button"
                    aria-pressed={afidDiagFilter === 'PERFIL_OK'}
                    onClick={() =>
                      startTransition(() =>
                        setAfidDiagFilter(afidDiagFilter === 'PERFIL_OK' ? 'all' : 'PERFIL_OK'),
                      )
                    }
                    className={cn(
                      'w-full text-left rounded-lg border px-2.5 py-1.5 text-[11px] transition-colors duration-fast tabular-nums',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      afidDiagFilter === 'PERFIL_OK'
                        ? 'border-primary bg-primary-soft/35 text-fg font-semibold'
                        : 'border-border bg-surface-muted/50 text-fg-muted hover:bg-surface-muted',
                    )}
                  >
                    Reenlace directo (AU-ID ya en Unisimón):{' '}
                    <span className="font-mono font-semibold text-success">
                      {afidAnalytics.perfilOk.count} arts · {afidAnalytics.perfilOk.cites} citas
                    </span>
                  </button>
                }
              />

              <MetrikCrossFilterCard
                eyebrow="SEDE Y UNIDAD ACADÉMICA"
                title="Sede AF-ID Objetivo y Facultad"
                icon={<Building2 aria-hidden="true" />}
                rows={afidCampusRows}
                selectedId={afidCampusFilter === 'all' ? null : afidCampusFilter}
                onSelect={(id) =>
                  setAfidCampusFilter(
                    afidCampusFilter === id ? 'all' : (id as AfidCampusFilter),
                  )
                }
                footer={
                  <div className="space-y-1 pt-1 border-t border-border">
                    <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                      Por Facultad (clic filtra)
                    </div>
                    {afidAnalytics.byFaculty.map((fc) => {
                      const active = facFilter === fc.faculty;
                      return (
                        <button
                          key={fc.faculty}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            startTransition(() =>
                              setFacFilter(active ? 'all' : fc.faculty),
                            )
                          }
                          className={cn(
                            'w-full flex items-center justify-between gap-2 rounded-md border px-2 py-1 text-[11px] transition-colors duration-fast tabular-nums',
                            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            active
                              ? 'border-primary bg-primary-soft/35 font-semibold text-fg'
                              : 'border-border bg-bg/60 text-fg-muted hover:bg-surface-muted/70',
                          )}
                        >
                          <span className="truncate text-fg">{fc.faculty}</span>
                          <span className="font-mono shrink-0 text-fg">
                            {fc.count} · {fmtCompactCOP(fc.cop)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                }
              />

              <MetrikCrossFilterCard
                eyebrow="IMPACTO BIBLIOMÉTRICO"
                title="Impacto por Cuartil y Citas"
                icon={<Award aria-hidden="true" />}
                rows={afidQuartileRows}
                selectedId={afidQuartileFilter === 'all' ? null : afidQuartileFilter}
                onSelect={(id) =>
                  setAfidQuartileFilter(afidQuartileFilter === id ? 'all' : id)
                }
                footer={
                  <div className="text-[11px] text-fg-muted tabular-nums">
                    Concentración Q1/Q2:{' '}
                    <span className="font-mono font-semibold text-fg">
                      {afidAnalytics.q1q2Pct}
                    </span>{' '}
                    · Total citas:{' '}
                    <span className="font-mono font-semibold text-info">
                      {afidAnalytics.totalCites}
                    </span>
                  </div>
                }
              />

              <MetrikCrossFilterCard
                eyebrow="CONCENTRACIÓN POR AUTOR"
                title="Docentes Prioritarios (Monto y Citas)"
                icon={<Users aria-hidden="true" />}
                rows={afidTopAuthorRows}
                selectedId={afidAuthorFilter === 'all' ? null : afidAuthorFilter}
                onSelect={(id) =>
                  setAfidAuthorFilter(afidAuthorFilter === id ? 'all' : id)
                }
              />
            </div>

            <MetrikActiveFilterBar
              visible={hasActiveAfidFilters}
              summary={
                <span>
                  Selección activa: <strong>{filteredRecoveries.length}</strong> de{' '}
                  {afidAnalytics.totalCount} artículos ·{' '}
                  <strong>{fmtCOP(filteredRecoveriesCOP)}</strong> ·{' '}
                  <strong>{filteredRecoveriesCites} citas</strong>
                </span>
              }
              onReset={resetAfidFilters}
            />

            <MetrikDataTable
              columns={afidRecoveryColumns}
              data={filteredRecoveries}
              resetKey={`${externalYearsKey}|${facFilter}|${statusFilter}|${afidDiagFilter}|${afidCampusFilter}|${afidQuartileFilter}|${afidAuthorFilter}`}
              searchFn={searchAfidRecovery}
              searchPlaceholder="Buscar por título, docente, revista, EID, DOI o caso Elsevier..."
              searchAriaLabel="Buscar casos de recuperación AF-ID"
              pageSize={15}
              stackOnMobile
              onClearFilters={hasActiveAfidFilters ? resetAfidFilters : undefined}
              emptyTitle="Sin casos AF-ID para los filtros actuales"
              emptyDescription="Restablece los filtros interactivos para visualizar el universo completo de recuperación."
              toolbarActions={
                <div className="flex flex-wrap items-center gap-2">
                  <Select value={facFilter} onValueChange={setFacFilter}>
                    <SelectTrigger
                      aria-label="Filtrar casos AF-ID por facultad"
                      className="w-full sm:w-52 h-9 text-xs"
                    >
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

                  <Select value={statusFilter} onValueChange={setStatusFilter}>
                    <SelectTrigger
                      aria-label="Filtrar casos AF-ID por estado de gestión"
                      className="w-full sm:w-48 h-9 text-xs"
                    >
                      <SelectValue placeholder="Todos los estados" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">
                        Todos los estados ({afidAnalytics.totalCount})
                      </SelectItem>
                      {Object.entries(RECOVERY_STATUS_META).map(([k, v]) => (
                        <SelectItem key={k} value={k}>
                          {v.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              }
            />
          </MetrikSectionCard>
        </TabsContent>

        {/* 5. Sub-Pestaña 3: Vigilancia Forense Post-APC Pendientes de Scopus (13 Tarjetas + 2 Vistas) */}
        <TabsContent value="watchlist" className="mt-0 space-y-4 sm:space-y-5">
          <MetrikSectionCard
            eyebrow={
              hasExternalYearFilter
                ? `AUDITORÍA FORENSE POST-PAGO APC · VIGENCIA ${externalYearsLabel}`
                : 'AUDITORÍA FORENSE POST-PAGO APC · CONJUNTO 100% EXCLUYENTE FRENTE A RECUPERACIÓN AF-ID'
            }
            title={`Artículos Financiados Pendientes de Indexación en Scopus (${effectivePendingCount} casos · ${watchAnalytics.totalSources} revistas)`}
            description={`Inversión ejecutada aún fuera de Scopus: ${fmtCOP(effectivePendingCOP)} (${f.overlapAfidVsPendingCount ?? 0} artículos repetidos frente a los ${fmtCOP(effectiveAtRiskCOP)} de Recuperación AF-ID).`}
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <Tabs
                  value={watchViewMode}
                  onValueChange={(v) =>
                    startTransition(() => setWatchViewMode(v as WatchViewMode))
                  }
                >
                  <TabsList variant="pill">
                    <TabsTrigger value="articles" className="text-xs tabular-nums">
                      Por Artículo ({filteredWatchlist.length})
                    </TabsTrigger>
                    <TabsTrigger value="journals" className="text-xs tabular-nums">
                      Resumen por Revista ({filteredJournalSummary.length})
                    </TabsTrigger>
                  </TabsList>
                </Tabs>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  loading={exportingWatch}
                  leftIcon={<FileSpreadsheet aria-hidden="true" />}
                  onClick={() => void handleExportWatchlistExcel()}
                >
                  Exportar Excel
                </Button>
              </div>
            }
            contentClassName="space-y-4"
          >
            {/* Fila 1: 4 KPIs de Cobertura Scopus de la Revista */}
            <div className="space-y-1.5">
              <div className="font-mono text-[10.5px] uppercase tracking-widest text-fg-subtle">
                Cobertura Oficial en Scopus de la Fuente Destino (clic filtra en vivo)
              </div>
              <MetrikKpiStrip columns={4} items={watchCoverageKpis} />
            </div>

            {/* Fila 2: 6 KPIs Forenses Pago APC vs Fecha de Corte Scopus */}
            <div className="space-y-1.5">
              <div className="font-mono text-[10.5px] uppercase tracking-widest text-fg-subtle">
                Diagnóstico Forense de Recuperabilidad · Fecha de Pago APC vs. Corte Scopus (clic filtra)
              </div>
              <MetrikKpiStrip columns={6} items={watchForensicKpis} />
            </div>

            {/* Fila 3: Tarjetas Analíticas Cruzadas (Facultad · Año Pago si no es externo · Top Revistas) */}
            <div
              className={cn(
                'grid grid-cols-1 gap-4 min-w-0',
                isExternallyYearControlled ? 'lg:grid-cols-2' : 'lg:grid-cols-3',
              )}
            >
              <MetrikCrossFilterCard
                eyebrow="VIGENTES VS. DESCONTINUADAS"
                title="Exposición por Facultad"
                icon={<Building2 aria-hidden="true" />}
                rows={watchFacultyRows}
                selectedId={facFilter === 'all' ? null : facFilter}
                onSelect={(id) => setFacFilter(facFilter === id ? 'all' : id)}
              />

              {!isExternallyYearControlled ? (
                <MetrikCrossFilterCard
                  eyebrow="COHORTES DE DESEMBOLSO"
                  title="Evolución por Año de Pago APC"
                  icon={<Clock aria-hidden="true" />}
                  rows={watchYearRows}
                  selectedId={watchYearFilter === 'all' ? null : watchYearFilter}
                  onSelect={(id) =>
                    setWatchYearFilter(watchYearFilter === id ? 'all' : id)
                  }
                />
              ) : null}

              <MetrikCrossFilterCard
                eyebrow="CONCENTRACIÓN EDITORIAL"
                title="Top Revistas por Exposición Financiera"
                icon={<BookOpen aria-hidden="true" />}
                rows={watchTopJournalRows}
                selectedId={watchJournalKeyFilter === 'all' ? null : watchJournalKeyFilter}
                onSelect={(id) =>
                  setWatchJournalKeyFilter(watchJournalKeyFilter === id ? 'all' : id)
                }
              />
            </div>

            <MetrikActiveFilterBar
              visible={hasActiveWatchFilters}
              summary={
                <span>
                  Filtro activo: <strong>{filteredWatchlist.length}</strong> de{' '}
                  {watchAnalytics.totalCount} artículos ·{' '}
                  <strong>{filteredJournalSummary.length}</strong> revistas · Monto filtrado:{' '}
                  <strong>{fmtCOP(filteredWatchlistCOP)}</strong>
                </span>
              }
              onReset={resetWatchFilters}
            />

            {watchViewMode === 'journals' ? (
              <MetrikDataTable
                columns={journalSummaryColumns}
                data={filteredJournalSummary}
                resetKey={`journals|${externalYearsKey}|${facFilter}|${watchJournalStatusFilter}|${watchForensicFilter}|${effectiveWatchYearFilter}|${watchJournalKeyFilter}`}
                searchFn={searchJournalSummary}
                searchPlaceholder="Buscar por revista oficial, editorial, ISSN o fecha de corte..."
                searchAriaLabel="Buscar revistas con artículos APC pendientes"
                pageSize={25}
                stackOnMobile
                onClearFilters={hasActiveWatchFilters ? resetWatchFilters : undefined}
                emptyTitle="Sin revistas pendientes para los filtros seleccionados"
                emptyDescription="Restablece los filtros para inspeccionar las fuentes auditadas."
              />
            ) : (
              <MetrikDataTable
                columns={watchlistArticleColumns}
                data={filteredWatchlist}
                resetKey={`articles|${externalYearsKey}|${facFilter}|${watchJournalStatusFilter}|${watchForensicFilter}|${effectiveWatchYearFilter}|${watchJournalKeyFilter}`}
                searchFn={searchWatchlistArticle}
                searchPlaceholder="Buscar por artículo, investigador, revista, ISSN o fecha de corte..."
                searchAriaLabel="Buscar artículos financiados pendientes de Scopus"
                pageSize={25}
                stackOnMobile
                onClearFilters={hasActiveWatchFilters ? resetWatchFilters : undefined}
                emptyTitle="Sin artículos pendientes para los filtros seleccionados"
                emptyDescription="Restablece los filtros interactivos para ver todos los casos en seguimiento."
                toolbarActions={
                  <Select value={facFilter} onValueChange={setFacFilter}>
                    <SelectTrigger
                      aria-label="Filtrar artículos pendientes por facultad"
                      className="w-full sm:w-56 h-9 text-xs"
                    >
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
                }
              />
            )}
          </MetrikSectionCard>
        </TabsContent>
      </Tabs>

      {/* Sheet Forense y Gestión de Recuperación AF-ID (Caso Seleccionado) */}
      <MetrikResponsiveSheet
        open={Boolean(selectedRecoveryItem)}
        onOpenChange={(open) => {
          if (!open) setSelectedRecoveryId(null);
        }}
        eyebrow={
          selectedRecoveryItem
            ? `GESTIÓN AF-ID OBJETIVO ${selectedRecoveryItem.target_afid} (${selectedRecoveryItem.campus}) · VIGENCIA ${selectedRecoveryItem.year}`
            : undefined
        }
        title={selectedRecoveryItem?.title ?? 'Caso de Recuperación AF-ID'}
        description={
          selectedRecoveryItem
            ? `${selectedRecoveryItem.author_name} · ${selectedRecoveryItem.faculty_name} · APC: ${fmtCOP(selectedRecoveryItem.paid_cop)} · ${selectedRecoveryItem.citations || 0} citaciones Scopus`
            : undefined
        }
        desktopClassName="sm:max-w-2xl"
      >
        {selectedRecoveryItem && activeRecoveryDraft ? (
          <div className="space-y-5">
            {/* Barra superior de acciones rápidas */}
            <div className="flex flex-wrap items-center gap-2">
              <MetrikNativeShareButton
                title={`Recuperación AF-ID Scopus — ${selectedRecoveryItem.author_name}`}
                text={buildAfidShareSummary(selectedRecoveryItem)}
                label="Enviar por WhatsApp / Correo"
                variant="outline"
              />
              {canEdit ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  loading={busyRowId === selectedRecoveryItem.id}
                  leftIcon={<RefreshCw aria-hidden="true" />}
                  onClick={() => void handleVerifyLiveScopus(selectedRecoveryItem.id)}
                >
                  Verificar ahora en API Elsevier Scopus
                </Button>
              ) : null}
              <Button type="button" variant="outline" size="sm" asChild>
                <a
                  href="https://service.elsevier.com/app/contact/supporthub/scopuscontent/"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <span>Portal Soporte Elsevier</span>
                  <ExternalLink className="size-3.5 ml-1.5" aria-hidden="true" />
                </a>
              </Button>
            </div>

            {/* Ficha Forense de Afiliación Scopus */}
            <div className="rounded-xl border border-border bg-surface-muted/50 p-3.5 sm:p-4 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[10.5px] uppercase tracking-widest text-fg-subtle">
                  Ficha Forense de Afiliación Detectada en Scopus
                </span>
                <Badge
                  tone={
                    selectedRecoveryItem.scopus_afid_audit?.issueType ===
                    'HOMONIMIA_USB_VENEZUELA'
                      ? 'warning'
                      : 'neutral'
                  }
                  size="sm"
                >
                  {selectedRecoveryItem.scopus_afid_audit?.issueType ===
                  'HOMONIMIA_USB_VENEZUELA'
                    ? 'Homonimia Elsevier -> USB Caracas [60026438]'
                    : 'AF-ID Temporal / Variante en Manuscrito'}
                </Badge>
              </div>

              <div className="space-y-1.5 text-fg">
                <div>
                  <span className="text-fg-muted">Filiación indexada en el artículo: </span>
                  <span className="font-semibold text-danger">
                    {selectedRecoveryItem.scopus_afid_audit?.articleIndexedAffiliation ||
                      'Sin AF-ID institucional de Unisimón'}
                  </span>
                </div>

                {selectedRecoveryItem.scopus_afid_audit?.articleRawAffiliationText ? (
                  <div>
                    <span className="text-fg-muted">Texto literal PDF/XML en Scopus: </span>
                    <em className="text-fg">
                      “{selectedRecoveryItem.scopus_afid_audit.articleRawAffiliationText}”
                    </em>
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span>
                    <span className="text-fg-muted">Perfil actual AU-ID del docente: </span>
                    <span
                      className={cn(
                        'font-semibold',
                        isAuthorProfileInUnisimon(selectedRecoveryItem)
                          ? 'text-success'
                          : 'text-warning',
                      )}
                    >
                      {selectedRecoveryItem.scopus_afid_audit?.authorCurrentProfileAffiliation ||
                        'Sin perfil consolidado'}
                    </span>
                  </span>

                  {selectedRecoveryItem.scopus_afid_audit?.scopusAuthorId ||
                  selectedRecoveryItem.scopus_author_id ? (
                    <a
                      href={`https://www.scopus.com/authid/detail.uri?authorId=${encodeURIComponent(
                        selectedRecoveryItem.scopus_afid_audit?.scopusAuthorId ||
                          selectedRecoveryItem.scopus_author_id ||
                          '',
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-info hover:underline"
                    >
                      <span>
                        AU-ID:{' '}
                        {selectedRecoveryItem.scopus_afid_audit?.scopusAuthorId ||
                          selectedRecoveryItem.scopus_author_id}
                      </span>
                      <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                    </a>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 border-t border-border">
                  <span>
                    <span className="text-fg-muted">AF-ID objetivo oficial: </span>
                    <code className="font-mono font-semibold text-primary">
                      {selectedRecoveryItem.target_afid}
                    </code>{' '}
                    (Universidad Simón Bolívar, {selectedRecoveryItem.campus}, Colombia)
                  </span>

                  {selectedRecoveryItem.scopus_eid ? (
                    <a
                      href={`https://www.scopus.com/record/display.uri?eid=${encodeURIComponent(selectedRecoveryItem.scopus_eid)}&origin=resultslist`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-info hover:underline"
                    >
                      <span>EID: {selectedRecoveryItem.scopus_eid}</span>
                      <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                    </a>
                  ) : null}

                  {selectedRecoveryItem.scopus_doi ? (
                    <a
                      href={`https://doi.org/${String(selectedRecoveryItem.scopus_doi).replace(/^https?:\/\/doi\.org\//i, '')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-info hover:underline"
                    >
                      <span>DOI: {selectedRecoveryItem.scopus_doi}</span>
                      <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                    </a>
                  ) : null}
                </div>
              </div>
            </div>

            {/* Formulario de Seguimiento Operativo PostgreSQL */}
            <div className="rounded-xl border border-border bg-surface p-3.5 sm:p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10.5px] uppercase tracking-widest text-fg-subtle">
                  Seguimiento de Radicación · Gestor: {selectedRecoveryItem.assigned_staff_name}
                </span>
                <Badge
                  tone={
                    (
                      RECOVERY_STATUS_META[selectedRecoveryItem.recovery_status] ??
                      RECOVERY_STATUS_META.DETECTADO_SIN_AFID
                    ).badgeTone
                  }
                  size="sm"
                >
                  {
                    (
                      RECOVERY_STATUS_META[selectedRecoveryItem.recovery_status] ??
                      RECOVERY_STATUS_META.DETECTADO_SIN_AFID
                    ).label
                  }
                </Badge>
              </div>

              {canEdit ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="afid-status-select">Estado de recuperación</Label>
                      <Select
                        value={activeRecoveryDraft.status}
                        onValueChange={(nextStatus) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [selectedRecoveryItem.id]: {
                              ...activeRecoveryDraft,
                              status: nextStatus,
                            },
                          }))
                        }
                      >
                        <SelectTrigger id="afid-status-select">
                          <SelectValue placeholder="Seleccionar estado" />
                        </SelectTrigger>
                        <SelectContent>
                          {Object.entries(RECOVERY_STATUS_META).map(([k, v]) => (
                            <SelectItem key={k} value={k}>
                              {v.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="afid-ticket-input">N° Caso Elsevier</Label>
                      <Input
                        id="afid-ticket-input"
                        value={activeRecoveryDraft.ticket}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [selectedRecoveryItem.id]: {
                              ...activeRecoveryDraft,
                              ticket: e.target.value,
                            },
                          }))
                        }
                        placeholder="Ej. 260914-001245"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="afid-notes-textarea">Observación de seguimiento</Label>
                    <Textarea
                      id="afid-notes-textarea"
                      rows={3}
                      value={activeRecoveryDraft.notes}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [selectedRecoveryItem.id]: {
                            ...activeRecoveryDraft,
                            notes: e.target.value,
                          },
                        }))
                      }
                      placeholder="Registra número de radicado, respuesta del autor o confirmación de Scopus Support..."
                    />
                  </div>

                  <div className="flex justify-end">
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      loading={busyRowId === selectedRecoveryItem.id}
                      leftIcon={<Save aria-hidden="true" />}
                      onClick={() => void handleSaveRow(selectedRecoveryItem.id)}
                    >
                      Guardar Seguimiento
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="text-xs text-fg-muted space-y-1">
                  <div>
                    <span className="font-medium text-fg">Caso Elsevier: </span>
                    <span className="font-mono">
                      {selectedRecoveryItem.elsevier_ticket_code || 'Sin radicado registrado'}
                    </span>
                  </div>
                  <div>
                    <span className="font-medium text-fg">Notas: </span>
                    <span>{selectedRecoveryItem.notes || 'Sin observaciones registradas.'}</span>
                  </div>
                </div>
              )}
            </div>

            {/* Pestañas de Plantillas Prellenadas (Ticket Elsevier Inglés + Correo Docente) */}
            <Tabs defaultValue="elsevier" className="w-full min-w-0 space-y-3">
              <MetrikScrollableTabsList>
                <TabsTrigger value="elsevier" className="text-xs">
                  1. Ticket Soporte Elsevier (Inglés)
                </TabsTrigger>
                <TabsTrigger value="autor" className="text-xs">
                  2. Correo Institucional para el Docente
                </TabsTrigger>
              </MetrikScrollableTabsList>

              <TabsContent value="elsevier" className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-fg-muted">
                    Plantilla prellenada para Scopus Affiliation Support Hub
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    leftIcon={<Copy aria-hidden="true" />}
                    onClick={async () => {
                      await navigator.clipboard.writeText(
                        buildElsevierTicketText(selectedRecoveryItem),
                      );
                      toast.success('Plantilla de ticket en inglés copiada al portapapeles.');
                    }}
                  >
                    Copiar Ticket Inglés
                  </Button>
                </div>
                <Textarea
                  readOnly
                  rows={10}
                  aria-label="Texto del ticket en inglés para soporte Elsevier Scopus"
                  value={buildElsevierTicketText(selectedRecoveryItem)}
                  className="font-mono text-xs bg-surface-muted/40"
                />
              </TabsContent>

              <TabsContent value="autor" className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-fg-muted">
                    Comunicación oficial para {selectedRecoveryItem.author_name}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    leftIcon={<Copy aria-hidden="true" />}
                    onClick={async () => {
                      await navigator.clipboard.writeText(
                        buildAuthorEmailText(selectedRecoveryItem),
                      );
                      toast.success('Correo institucional para el docente copiado al portapapeles.');
                    }}
                  >
                    Copiar Correo Docente
                  </Button>
                </div>
                <Textarea
                  readOnly
                  rows={9}
                  aria-label="Texto del correo institucional para el docente investigador"
                  value={buildAuthorEmailText(selectedRecoveryItem)}
                  className="font-mono text-xs bg-surface-muted/40"
                />
              </TabsContent>
            </Tabs>
          </div>
        ) : null}
      </MetrikResponsiveSheet>

      {/* Sheet Forense de Artículo Financiado APC Pendiente de Scopus */}
      <MetrikResponsiveSheet
        open={Boolean(selectedWatchItem)}
        onOpenChange={(open) => {
          if (!open) setSelectedWatchId(null);
        }}
        eyebrow={
          selectedWatchItem
            ? `FICHA FORENSE POST-PAGO APC · VIGENCIA ${selectedWatchItem.year}`
            : undefined
        }
        title={selectedWatchItem?.title ?? 'Artículo Financiado APC Pendiente'}
        description={
          selectedWatchItem
            ? `${selectedWatchItem.authorName} · ${selectedWatchItem.faculty} · Valor pagado: ${fmtCOP(selectedWatchItem.paidCOP)}`
            : undefined
        }
        desktopClassName="sm:max-w-xl"
      >
        {selectedWatchItem ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <MetrikNativeShareButton
                title={`Auditoría APC Pendiente Scopus — ${selectedWatchItem.authorName}`}
                text={buildWatchShareSummary(selectedWatchItem)}
                label="Compartir por WhatsApp / Correo"
                variant="outline"
              />
              {selectedWatchItem.journalAudit?.scopusSourceUrl ? (
                <Button type="button" variant="outline" size="sm" asChild>
                  <a
                    href={selectedWatchItem.journalAudit.scopusSourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <span>Ver Fuente en Scopus</span>
                    <ExternalLink className="size-3.5 ml-1.5" aria-hidden="true" />
                  </a>
                </Button>
              ) : null}
            </div>

            <div className="rounded-xl border border-border bg-surface-muted/50 p-4 space-y-2.5 text-xs tabular-nums">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge
                  tone={
                    selectedWatchItem.journalAudit?.status === 'DESCONTINUADA_SCOPUS'
                      ? 'danger'
                      : selectedWatchItem.journalAudit?.status === 'VIGENTE_SCOPUS'
                        ? 'success'
                        : 'neutral'
                  }
                  size="sm"
                >
                  {selectedWatchItem.journalAudit?.status === 'DESCONTINUADA_SCOPUS'
                    ? 'Revista Descontinuada en Scopus'
                    : selectedWatchItem.journalAudit?.status === 'VIGENTE_SCOPUS'
                      ? 'Revista Vigente en Scopus'
                      : selectedWatchItem.journalAudit?.status === 'CAPITULO_LIBRO'
                        ? 'Capítulo de Libro'
                        : 'No Indexada en Scopus'}
                </Badge>

                <Badge tone={getQuartileBadgeTone(selectedWatchItem.quartile)} size="sm">
                  Cuartil {selectedWatchItem.quartile || 'S/C'}
                </Badge>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                <div>
                  <span className="text-fg-muted block">Revista registrada / oficial:</span>
                  <span className="font-semibold text-fg">
                    {selectedWatchItem.journalAudit?.officialTitle ||
                      selectedWatchItem.journal ||
                      '—'}
                  </span>
                </div>
                <div>
                  <span className="text-fg-muted block">ISSN verificado:</span>
                  <span className="font-mono font-semibold text-fg">
                    {(selectedWatchItem.journalAudit?.issns || []).join(', ') ||
                      selectedWatchItem.issn ||
                      '—'}
                  </span>
                </div>
                <div>
                  <span className="text-fg-muted block">Fecha desembolso APC:</span>
                  <span className="font-mono font-semibold text-fg">
                    {selectedWatchItem.paidDate || `Vigencia ${selectedWatchItem.year}`}
                  </span>
                </div>
                <div>
                  <span className="text-fg-muted block">Valor ejecutado:</span>
                  <span className="font-mono font-semibold text-fg">
                    {fmtCOP(selectedWatchItem.paidCOP)}
                  </span>
                </div>
              </div>

              {selectedWatchItem.journalAudit?.discontinuedDateLabel ? (
                <div className="pt-2 border-t border-border">
                  <span className="text-fg-muted">Corte oficial en Scopus: </span>
                  <span className="font-semibold text-danger">
                    {selectedWatchItem.journalAudit.discontinuedDateLabel}
                  </span>
                </div>
              ) : null}

              {selectedWatchItem.journalAudit?.hijackAlert ? (
                <div className="pt-2 border-t border-border flex items-start gap-1.5 text-warning font-medium">
                  <AlertTriangle className="size-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{selectedWatchItem.journalAudit.hijackAlert}</span>
                </div>
              ) : null}
            </div>

            {FORENSIC_BUCKET_META[selectedWatchItem.forensicBucket] ? (
              <div className="rounded-xl border border-border bg-surface p-4 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[10.5px] uppercase tracking-widest text-fg-subtle">
                    Dictamen y Ruta de Acción Institucional
                  </span>
                  <Badge
                    tone={FORENSIC_BUCKET_META[selectedWatchItem.forensicBucket].tone}
                    size="sm"
                  >
                    {FORENSIC_BUCKET_META[selectedWatchItem.forensicBucket].label}
                  </Badge>
                </div>
                <p className="text-xs text-fg-muted leading-relaxed">
                  {FORENSIC_BUCKET_META[selectedWatchItem.forensicBucket].actionGuide}
                </p>
              </div>
            ) : null}
          </div>
        ) : null}
      </MetrikResponsiveSheet>
    </div>
  );
}
