'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import {
  FileSearch,
  Languages,
  Receipt,
  Megaphone,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Download,
  ExternalLink,
  Clock,
  Plus,
  RefreshCw,
  RotateCcw,
  Award,
  FileText,
  Building2,
  ArrowUpRight,
  Landmark,
  BookOpenCheck,
  SearchCheck,
  ClipboardCheck,
  History,
  Layers,
  Search,
  Users,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import {
  canViewProfessorFinancialInvestment,
  isUnitLockedOperationalRole,
} from '@/lib/roleAccessMatrix';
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
  EmptyState,
  Input,
  Label,
  MetrikActiveFilterBar,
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
  Switch,
  Tabs,
  TabsContent,
  TabsTrigger,
  Textarea,
  cn,
  toast,
  type MetrikBadgeTone,
  type MetrikCrossFilterRow,
  type MetrikKpiItem,
  type MetrikSegmentItem,
} from '@/components/ui/metrik-patterns';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';
import { readInitialUrlParam, syncParamsToUrl } from '@/lib/useUrlSyncedState';
import {
  buildVigenciaItemsFromCounts,
  formatVigenciaSelectionLabel,
  matchesVigenciaYear,
  parseInitialVigenciaYears,
  serializeVigenciaYears,
  toggleVigenciaYear,
} from '@/lib/vigenciaMultiSelect';
import type { ArticleLifecycleDossier } from '@/components/UnifiedArticleLifecycleExplorer';
import {
  CANONICAL_FACULTIES,
  INSTITUTIONAL_LINEAMIENTOS,
  OFFICIAL_FACULTY_ASSIGNMENTS,
  extractArticleServiceActionRequired,
  normalizeCanonicalFaculty,
  type ApcStatus,
  type ArticleStage,
  type ComplianceValue,
  type MentorEnrichmentSheet,
  type QuartileType,
  type ScientificArticle,
  type SimilarityStatus,
  type TranslationStatus,
} from '@/lib/articlesTypesAndConstants';

/* ─── Carga diferida de subcomponentes pesados (Vercel Best Practices) ───── */

const UnifiedArticleLifecycleExplorer = dynamic(
  () => import('@/components/UnifiedArticleLifecycleExplorer'),
  { loading: () => <MetrikLoadingState kpiCount={4} rows={5} /> },
);

const ResearcherPortalWorkspace = dynamic(
  () => import('@/components/ResearcherPortalWorkspace'),
  { loading: () => <MetrikLoadingState kpiCount={4} rows={5} /> },
);

const JournalPredatoryChecker = dynamic(
  () => import('@/components/JournalPredatoryChecker'),
  { loading: () => <MetrikLoadingState kpiCount={4} rows={5} /> },
);

/* ─── Constantes y utilidades de formato ─────────────────────────────────── */

const ALLOWED_TABS = [
  'historico',
  'expedientes',
  'aprobaciones',
  'metrik',
] as const;
type MainTab = (typeof ALLOWED_TABS)[number];

type DrawerTab =
  | 'ficha'
  | 'similitud'
  | 'traduccion'
  | 'apc'
  | 'metrik'
  | 'revista'
  | 'bitacora';

type ApprovalKind =
  | 'TRADUCCION_DIRECCION'
  | 'APC_PROYECTOS'
  | 'APC_DIRECCION'
  | 'APC_VICERRECTORIA'
  | 'APC_TESORERIA';

interface ApprovalQueueItem {
  id: string;
  article: ScientificArticle;
  kind: ApprovalKind;
  label: string;
  responsible: string;
}

interface RejectionDialogState {
  articleId: string;
  articleCode: string;
  title: string;
  kind:
    | 'TRADUCCION_DIRECCION'
    | 'APC_PROYECTOS'
    | 'APC_DIRECCION'
    | 'APC_VICERRECTORIA';
}

interface FacultyConsolidadoRow {
  key: string;
  canonicalFaculty: string;
  campus: 'Barranquilla' | 'Cúcuta';
  professionalName: string;
  professionalEmail: string;
  totalArticulos: number;
  postulados: number;
  aceptadosIndexados: number;
  coautoriaEstudiantes: number;
  traduccionUsd: number;
  apcCop: number;
}

interface ArticlesApiResponse {
  articles?: ScientificArticle[];
  dossiers360?: ArticleLifecycleDossier[];
  researchersCount?: number;
  article?: ScientificArticle;
  url?: string;
  fileName?: string;
  error?: string;
}

const ALWAYS_INCLUDE_VIGENCIA_YEARS = [
  2026, 2025, 2024, 2023, 2022, 2021, 2020,
] as const;

function getArticleVigenciaYear(a: ScientificArticle): number {
  return a.year || (a.createdAt ? Number(a.createdAt.slice(0, 4)) : 2026);
}

interface LiveLookupAuthor {
  fullName: string;
  scopusAuthorId?: string;
}

interface LiveLookupResponse {
  found?: boolean;
  doi?: string;
  eid?: string;
  source?: string;
  citedByCount?: number;
  quartile?: string;
  unisimonAuthors?: LiveLookupAuthor[];
}

interface BongaSearchResponse {
  items?: Array<{ handleUrl: string; title?: string }>;
}

const STAGE_LABELS: Record<ArticleStage, string> = {
  EN_PREPARACION: 'En preparación',
  POSTULADO: 'Postulado (S1)',
  ACEPTADO: 'Aceptado',
  PUBLICADO: 'Publicado',
  INDEXADO: 'Indexado Scopus/WoS',
};

const MINCIENCIAS_CATEGORIES = [
  'Investigador Senior',
  'Investigador Asociado',
  'Investigador Junior',
  'Sin categoría vigente',
  'Por verificar',
] as const;

const GROUP_CATEGORIES = ['A1', 'A', 'B', 'C', 'Reconocido'] as const;
const CVLAC_OPTIONS = ['Sí', 'En verificación', 'No'] as const;
const SCOPUS_COVERAGE_OPTIONS = [
  'Vigente Activa',
  'En revisión',
  'Discontinuada — No elegible',
] as const;
const QUARTILE_OPTIONS: readonly QuartileType[] = ['Q1', 'Q2', 'Q3', 'Q4', 'S/C'];
const PREDATORY_MENTOR_OPTIONS = [
  'Idónea (Verificada por mentor)',
  'Segunda verificación requerida',
  'No idónea — Alerta depredadora',
  'Idónea',
  'No idónea',
] as const;
const MENTOR_RECOMMENDATION_OPTIONS = [
  'Cumple lineamientos — Se recomienda aprobar',
  'Excepción justificada — Sujeto a criterio Dirección',
  'No cumple lineamiento — Se recomienda devolver',
] as const;

const cop = (n: number) =>
  new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(n || 0);

const usd = (n: number) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 2,
  }).format(n || 0);

function normSearch(s?: string | null): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const SIMILARITY_STATUS_META: Record<
  SimilarityStatus,
  { label: string; shortLabel: string; tone: MetrikBadgeTone }
> = {
  NO_SOLICITADO: { label: 'No solicitado', shortLabel: '—', tone: 'neutral' },
  SOLICITADO: { label: 'Solicitado (Pendiente)', shortLabel: 'Solicitado', tone: 'info' },
  EN_REVISION: {
    label: 'En revisión Compilatio',
    shortLabel: 'En revisión',
    tone: 'info',
  },
  DEVUELTO_FORMAL: {
    label: 'Devuelto (Ajuste Formal · Sin gastar intento)',
    shortLabel: 'Devuelto formal',
    tone: 'warning',
  },
  REQUIERE_AJUSTES: {
    label: 'Requiere ajustes (> 20%)',
    shortLabel: 'Ajustes >20%',
    tone: 'warning',
  },
  APROBADO: {
    label: 'Aprobado (≤ 20%)',
    shortLabel: 'Aprobado ≤20%',
    tone: 'success',
  },
  RECHAZADO_MAX_INTENTOS: {
    label: 'Cerrado (Tope 3 intentos)',
    shortLabel: 'Tope 3 int.',
    tone: 'danger',
  },
  RECHAZADO_PUBLICACIONES: {
    label: 'Rechazado en Publicaciones',
    shortLabel: 'Rechazado Pub.',
    tone: 'danger',
  },
};

const TRANSLATION_STATUS_META: Record<
  TranslationStatus,
  { label: string; shortLabel: string; tone: MetrikBadgeTone }
> = {
  NO_SOLICITADO: { label: 'No solicitado', shortLabel: '—', tone: 'neutral' },
  SOLICITADO: {
    label: 'Solicitado (En revisión Publicaciones)',
    shortLabel: 'Solicitado',
    tone: 'info',
  },
  COTIZANDO_ENAGO: {
    label: 'Cotizando en ENAGO',
    shortLabel: 'Cotizando',
    tone: 'info',
  },
  PENDIENTE_VOBO_DIRECCION: {
    label: 'Pendiente VoBo Dirección',
    shortLabel: 'Pend. VoBo Dir.',
    tone: 'warning',
  },
  DEVUELTA_CORRECCION: {
    label: 'Devuelta para subsanación',
    shortLabel: 'Devuelta subsanar',
    tone: 'warning',
  },
  APROBADA_DIRECCION: {
    label: 'Aprobada por Dirección (Pendiente UNISIL)',
    shortLabel: 'Aprobada Dir.',
    tone: 'success',
  },
  RECHAZADA_PUBLICACIONES: {
    label: 'Rechazada en Publicaciones',
    shortLabel: 'Rechazada Pub.',
    tone: 'danger',
  },
  RECHAZADA_DIRECCION: {
    label: 'Rechazada por Dirección',
    shortLabel: 'Rechazada Dir.',
    tone: 'danger',
  },
  EN_TRADUCCION_PROVEEDOR: {
    label: 'En traducción ENAGO',
    shortLabel: 'En ENAGO',
    tone: 'info',
  },
  ENTREGADA_AUTOR: {
    label: 'Entregada al autor',
    shortLabel: 'Entregada',
    tone: 'primary',
  },
  REQUIERE_AJUSTE_PROVEEDOR: {
    label: 'En ajuste de calidad ENAGO',
    shortLabel: 'Ajuste ENAGO',
    tone: 'warning',
  },
  FINALIZADA: { label: 'Finalizada', shortLabel: 'Finalizada', tone: 'success' },
};

const APC_STATUS_META: Record<
  ApcStatus,
  { label: string; shortLabel: string; tone: MetrikBadgeTone }
> = {
  NO_SOLICITADO: { label: 'No solicitado', shortLabel: '—', tone: 'neutral' },
  SOLICITADO: { label: 'Solicitado', shortLabel: 'Solicitado', tone: 'info' },
  EN_REVISION_PUBLICACIONES: {
    label: 'En revisión Publicaciones',
    shortLabel: 'Rev. Publicaciones',
    tone: 'info',
  },
  EN_REVISION_PROYECTOS: {
    label: 'En revisión bancaria Proyectos',
    shortLabel: 'Rev. Proyectos',
    tone: 'warning',
  },
  PENDIENTE_VOBO_DIRECCION: {
    label: 'Pendiente VoBo Dirección',
    shortLabel: 'Pend. VoBo Dir.',
    tone: 'warning',
  },
  PENDIENTE_AUTORIZACION_VICERRECTORIA: {
    label: 'Pendiente Autorización Vicerrectoría',
    shortLabel: 'Pend. Vicerrectoría',
    tone: 'warning',
  },
  EN_GESTION_PAGO_TESORERIA: {
    label: 'En gestión de pago Tesorería',
    shortLabel: 'Tesorería',
    tone: 'primary',
  },
  PAGADO: { label: 'Pagado', shortLabel: 'Pagado', tone: 'success' },
  DEVUELTO_CORRECCION: {
    label: 'Devuelto para subsanación',
    shortLabel: 'Devuelto subsanar',
    tone: 'warning',
  },
  RECHAZADO: { label: 'Rechazado', shortLabel: 'Rechazado', tone: 'danger' },
};

function formatStatusCode(raw?: string | null): string {
  if (!raw) return '—';
  if (raw in TRANSLATION_STATUS_META) {
    return TRANSLATION_STATUS_META[raw as TranslationStatus].label;
  }
  if (raw in APC_STATUS_META) {
    return APC_STATUS_META[raw as ApcStatus].label;
  }
  if (raw in SIMILARITY_STATUS_META) {
    return SIMILARITY_STATUS_META[raw as SimilarityStatus].label;
  }
  return raw.replace(/_/g, ' ');
}

function getQuartileBadgeTone(q?: string | null): MetrikBadgeTone {
  if (q === 'Q1') return 'success';
  if (q === 'Q2') return 'info';
  if (q === 'Q3') return 'warning';
  if (q === 'Q4') return 'accent';
  return 'neutral';
}

function buildInitialMentorSheet(
  article: ScientificArticle,
  allArticles: ScientificArticle[],
): MentorEnrichmentSheet {
  const savedSheet =
    article.translationService?.mentorSheet || article.apcService?.mentorSheet || {};

  const sameAuthor = allArticles.filter(
    (o) =>
      o.id !== article.id &&
      ((article.docId && o.docId === article.docId) ||
        (article.authorEmail &&
          o.authorEmail.toLowerCase() === article.authorEmail.toLowerCase())),
  );
  const prevTrans = sameAuthor.filter(
    (o) =>
      o.translationService?.active &&
      o.translationService.status !== 'RECHAZADA_DIRECCION' &&
      o.translationService.status !== 'RECHAZADA_PUBLICACIONES',
  ).length;
  const prevApc = sameAuthor.filter(
    (o) => o.apcService?.active && o.apcService.status !== 'RECHAZADO',
  ).length;

  return {
    mincienciasCategory:
      savedSheet.mincienciasCategory || article.mincienciasCategory || 'Por verificar',
    groupNameVerified: savedSheet.groupNameVerified || article.groupName || '',
    groupCategory: savedSheet.groupCategory || 'Reconocido',
    cvlacGruplacLinked: savedSheet.cvlacGruplacLinked || 'Sí',
    priorSupportsSummary:
      savedSheet.priorSupportsSummary ||
      `${prevTrans} traducción(es) ENAGO y ${prevApc} apoyo(s) APC previos en ventanilla`,
    correspondingAuthorUsb:
      savedSheet.correspondingAuthorUsb ||
      (article.correspondingAuthorIsUSB ? 'Sí' : 'No'),
    institutionalAffiliationOk: savedSheet.institutionalAffiliationOk || 'Sí',
    verifiedJournal: savedSheet.verifiedJournal || article.journalName || '',
    verifiedIssn: savedSheet.verifiedIssn || article.issn || '',
    verifiedPublisher:
      savedSheet.verifiedPublisher ||
      article.apcService?.beneficiaryPublisher ||
      article.publisher ||
      '',
    scopusCoverageStatus:
      savedSheet.scopusCoverageStatus ||
      (article.journalActiveCoverage ? 'Vigente Activa' : 'En revisión'),
    quartileScopus: savedSheet.quartileScopus || article.quartile || 'Q2',
    quartileWosOrPublindex:
      savedSheet.quartileWosOrPublindex || article.indexing || 'Scopus',
    openAccessModality:
      savedSheet.openAccessModality ||
      (article.isOpenAccess ? 'Open Access Gold' : 'Híbrida / Vía Verde Bonga'),
    predatoryVerdict:
      savedSheet.predatoryVerdict ||
      (article.predatoryCheck?.verdict === 'IDONEA'
        ? 'Idónea'
        : article.predatoryCheck?.verdict === 'NO_IDONEA'
          ? 'No idónea'
          : 'Idónea (Verificada por mentor)'),
    similarityPctVerified:
      savedSheet.similarityPctVerified !== undefined &&
      savedSheet.similarityPctVerified !== null
        ? savedSheet.similarityPctVerified
        : (article.similarityService?.latestPercentage ?? null),
    paymentSourceLabel:
      savedSheet.paymentSourceLabel ||
      'Paquete Prepagado ENAGO (Descuento UNISIL post-VoBo)',
    mentorRecommendation:
      savedSheet.mentorRecommendation || 'Cumple lineamientos — Se recomienda aprobar',
    mentorNotesForDirector: savedSheet.mentorNotesForDirector || '',
  };
}

/* ─── Subcomponente de contenido del Expediente Único (7 sub-pestañas) ────── */

interface ExpedienteDrawerContentProps {
  article: ScientificArticle;
  allArticles: ScientificArticle[];
  drawerTab: DrawerTab;
  onDrawerTabChange: (next: DrawerTab) => void;
  role: string;
  canPublicationsEdit: boolean;
  canProjectsEdit: boolean;
  canDirectorApprove: boolean;
  canVicerrectoriaAuth: boolean;
  canSeeJournalEvaluator: boolean;
  canSeeMoney: boolean;
  busyAction: boolean;
  uploadingKind: string | null;
  onUploadSupport: (
    articleCode: string,
    kind: string,
    file: File,
    setter: (v: { url: string; fileName: string }) => void,
  ) => Promise<void>;
  onRunAction: (payload: Record<string, unknown>, successMessage: string) => Promise<boolean>;
}

function ExpedienteDrawerContent({
  article,
  allArticles,
  drawerTab,
  onDrawerTabChange,
  role,
  canPublicationsEdit,
  canProjectsEdit,
  canDirectorApprove,
  canVicerrectoriaAuth,
  canSeeJournalEvaluator,
  canSeeMoney,
  busyAction,
  uploadingKind,
  onUploadSupport,
  onRunAction,
}: ExpedienteDrawerContentProps) {
  const [simPctInput, setSimPctInput] = useState<string>(() =>
    article.similarityService?.latestPercentage != null
      ? String(article.similarityService.latestPercentage)
      : '',
  );
  const [simObsInput, setSimObsInput] = useState('');
  const [simReportFile, setSimReportFile] = useState<{
    url: string;
    fileName: string;
  } | null>(null);

  const [inqCodeInput, setInqCodeInput] = useState<string>(
    () => article.translationService?.inquiryCode || '',
  );
  const [inqWordsInput, setInqWordsInput] = useState<string>(() =>
    article.translationService?.wordCount
      ? String(article.translationService.wordCount)
      : '',
  );
  const [inqAmountInput, setInqAmountInput] = useState<string>(() =>
    article.translationService?.quotedAmountUSD
      ? String(article.translationService.quotedAmountUSD)
      : '',
  );
  const [inqServiceType, setInqServiceType] = useState<string>(
    () => article.translationService?.serviceType || 'Traducción + Edición',
  );
  const [inqQuoteFile, setInqQuoteFile] = useState<{
    url: string;
    fileName: string;
  } | null>(null);

  const [mentorSheetForm, setMentorSheetForm] = useState<MentorEnrichmentSheet>(() =>
    buildInitialMentorSheet(article, allArticles),
  );

  const [unisilInput, setUnisilInput] = useState<string>(
    () => article.translationService?.unisilCode || '',
  );
  const [transStatusInput, setTransStatusInput] = useState<string>(() =>
    article.translationService?.status === 'FINALIZADA'
      ? 'FINALIZADA'
      : 'ENTREGADA_AUTOR',
  );
  const [transDeliveredFile, setTransDeliveredFile] = useState<{
    url: string;
    fileName: string;
  } | null>(null);

  const [simFormalComments, setSimFormalComments] = useState('');
  const [transPubReviewComments, setTransPubReviewComments] = useState('');
  const [transDirectorComments, setTransDirectorComments] = useState('');
  const [apcProjectsComments, setApcProjectsComments] = useState('');
  const [apcDirectorComments, setApcDirectorComments] = useState('');
  const [apcViceComments, setApcViceComments] = useState('');
  const [apcPaidCOPInput, setApcPaidCOPInput] = useState<string>(() =>
    article.apcService?.paidAmountCOP ? String(article.apcService.paidAmountCOP) : '',
  );
  const [apcWithholdingInput, setApcWithholdingInput] = useState<string>(() =>
    article.apcService?.withholdingCOP ? String(article.apcService.withholdingCOP) : '0',
  );
  const [apcOrderInput, setApcOrderInput] = useState<string>(
    () => article.apcService?.purchaseOrder || '',
  );
  const [apcVoucherFile, setApcVoucherFile] = useState<{
    url: string;
    fileName: string;
  } | null>(null);

  const [repStageInput, setRepStageInput] = useState<string>(
    () => article.publicationReport?.articleStage || 'PUBLICADO',
  );
  const [repStatusInput, setRepStatusInput] = useState<string>(() =>
    article.publicationReport?.status === 'NO_REPORTADO'
      ? 'VALIDADA'
      : article.publicationReport?.status || 'VALIDADA',
  );
  const [repDoiInput, setRepDoiInput] = useState<string>(
    () => article.publicationReport?.doi || '',
  );
  const [repEidInput, setRepEidInput] = useState<string>(
    () => article.publicationReport?.eidScopus || '',
  );
  const [repVolInput, setRepVolInput] = useState<string>(
    () => article.publicationReport?.volume || '',
  );
  const [repBongaInput, setRepBongaInput] = useState<string>(
    () => article.publicationReport?.bongaRepositoryUrl || '',
  );
  const [repObsInput, setRepObsInput] = useState<string>(
    () => article.publicationReport?.observations || '',
  );

  const [verifyingScopus, setVerifyingScopus] = useState(false);
  const [searchingBonga, setSearchingBonga] = useState(false);

  const currentMincienciasCat = mentorSheetForm.mincienciasCategory || 'Por verificar';
  const currentGroupCat = mentorSheetForm.groupCategory || 'Reconocido';
  const currentCvlac = mentorSheetForm.cvlacGruplacLinked || 'Sí';
  const currentScopusCov = mentorSheetForm.scopusCoverageStatus || 'Vigente Activa';
  const currentQuartileScopus = mentorSheetForm.quartileScopus || 'Q2';
  const currentPredatoryVerdict =
    mentorSheetForm.predatoryVerdict || 'Idónea (Verificada por mentor)';
  const currentMentorRec =
    mentorSheetForm.mentorRecommendation ||
    'Cumple lineamientos — Se recomienda aprobar';

  const canExecutePostVoBo =
    Boolean(article.translationService.directorDecision?.approved) || role === 'admin';

  const serviceDiagnostics = useMemo(
    () => extractArticleServiceActionRequired(article),
    [article],
  );
  const transDiagnostic = useMemo(
    () => serviceDiagnostics.items.find((i) => i.service === 'TRADUCCION') || null,
    [serviceDiagnostics],
  );
  const apcDiagnostic = useMemo(
    () => serviceDiagnostics.items.find((i) => i.service === 'APC') || null,
    [serviceDiagnostics],
  );

  const handleScopusVerify = async () => {
    const q = (repEidInput || repDoiInput).trim();
    if (!q) {
      toast.warning(
        'Ingrese primero el DOI o el EID Scopus para consultar en Elsevier.',
      );
      return;
    }
    setVerifyingScopus(true);
    try {
      const res = await fetch(
        `/api/live-sync?action=lookup-article&query=${encodeURIComponent(q)}`,
      );
      const meta = (await res.json()) as LiveLookupResponse;
      if (!res.ok || !meta.found) {
        toast.warning('No se encontró aún en Scopus ni Crossref.');
        return;
      }
      if (meta.doi) setRepDoiInput(meta.doi);
      if (meta.eid) {
        setRepEidInput(meta.eid);
        setRepStageInput('INDEXADO');
      }
      const usbNames = (meta.unisimonAuthors || [])
        .map(
          (a) =>
            `${a.fullName}${a.scopusAuthorId ? ` (AUID: ${a.scopusAuthorId})` : ''}`,
        )
        .join(', ');
      setRepObsInput(
        `Verificado en ${meta.source || 'Scopus'} el ${new Date().toLocaleDateString('es-CO')} · Citas: ${meta.citedByCount ?? 0} · Cuartil: ${meta.quartile || 'S/C'}${usbNames ? ` · Autores Unisimón: ${usbNames}` : ''}`,
      );
      toast.success(
        `Verificado en ${meta.source || 'Scopus'}: ${meta.eid ? `Indexado EID ${meta.eid}` : `DOI ${meta.doi || q}`}`,
      );
    } catch {
      toast.error('Error al consultar la API en vivo de Scopus / Crossref.');
    } finally {
      setVerifyingScopus(false);
    }
  };

  const handleBongaSearch = async () => {
    const q = (article.title || repDoiInput).trim();
    if (!q) return;
    setSearchingBonga(true);
    try {
      const res = await fetch(
        `/api/live-sync?action=search-bonga&scope=articles&query=${encodeURIComponent(q)}`,
      );
      const data = (await res.json()) as BongaSearchResponse;
      if (res.ok && data.items && data.items.length > 0) {
        const hit = data.items[0];
        setRepBongaInput(hit.handleUrl);
        toast.success(`Encontrado en Bonga: ${hit.handleUrl}`);
      } else {
        toast.info('Aún no figura depositado con ese título en el repositorio Bonga.');
      }
    } catch {
      toast.error('No se pudo consultar el repositorio institucional Bonga.');
    } finally {
      setSearchingBonga(false);
    }
  };

  return (
    <Tabs
      value={drawerTab}
      onValueChange={(val) => onDrawerTabChange(val as DrawerTab)}
      className="w-full min-w-0 space-y-4"
    >
      <MetrikScrollableTabsList>
        <TabsTrigger value="ficha" className="gap-1.5">
          <ClipboardCheck className="size-3.5" aria-hidden="true" />
          <span>Ficha y 10 Lineamientos</span>
        </TabsTrigger>
        <TabsTrigger value="similitud" className="gap-1.5">
          <FileSearch className="size-3.5" aria-hidden="true" />
          <span>1. Similitud</span>
          <Badge size="sm" tone="neutral">
            {article.similarityService.currentAttempt}/3
          </Badge>
        </TabsTrigger>
        <TabsTrigger value="traduccion" className="gap-1.5">
          <Languages className="size-3.5" aria-hidden="true" />
          <span>2. Traducción ENAGO</span>
        </TabsTrigger>
        <TabsTrigger value="apc" className="gap-1.5">
          <Receipt className="size-3.5" aria-hidden="true" />
          <span>3. Pago APC</span>
        </TabsTrigger>
        <TabsTrigger value="metrik" className="gap-1.5">
          <Megaphone className="size-3.5" aria-hidden="true" />
          <span>4. Publicación / Metri-K</span>
        </TabsTrigger>
        {canSeeJournalEvaluator ? (
          <TabsTrigger value="revista" className="gap-1.5">
            <ShieldCheck className="size-3.5" aria-hidden="true" />
            <span>Test Revista (15 preg.)</span>
          </TabsTrigger>
        ) : null}
        <TabsTrigger value="bitacora" className="gap-1.5">
          <History className="size-3.5" aria-hidden="true" />
          <span>Bitácora</span>
          <Badge size="sm" tone="neutral">
            {article.auditTrail.length}
          </Badge>
        </TabsTrigger>
      </MetrikScrollableTabsList>

      {/* SUB-TAB 1: FICHA Y 10 LINEAMIENTOS INSTITUCIONALES */}
      <TabsContent value="ficha" className="space-y-4">
        <Card className="rounded-xl border border-border bg-surface-muted/40">
          <CardContent className="p-4 space-y-2 text-xs sm:text-sm text-fg">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <span className="text-fg-muted">Correo Autor: </span>
                <span className="font-medium break-all">{article.authorEmail || '—'}</span>
              </div>
              <div>
                <span className="text-fg-muted">Programa: </span>
                <span className="font-medium">{article.program || '—'}</span>
              </div>
              <div>
                <span className="text-fg-muted">Grupo de Investigación: </span>
                <span className="font-medium">
                  {article.groupName || '—'} ({article.groupCode || '—'})
                </span>
              </div>
              <div>
                <span className="text-fg-muted">Autor Correspondencia: </span>
                <span className="font-medium">
                  {article.correspondingAuthorName} (
                  {article.correspondingAuthorIsUSB ? 'Filiación Unisimón' : 'Externo'})
                </span>
              </div>
              <div>
                <span className="text-fg-muted">Open Access: </span>
                <span className="font-medium">{article.isOpenAccess ? 'Sí' : 'No'}</span>
              </div>
              <div>
                <span className="text-fg-muted">Coautoría Estudiantes: </span>
                <span className="font-medium">
                  {article.hasStudentCoauthors
                    ? `Sí (${article.studentNames || ''} — ${article.studentPrograms || ''})`
                    : 'No'}
                </span>
              </div>
              <div className="sm:col-span-2">
                <span className="text-fg-muted">Proyecto / Financiación: </span>
                <span className="font-medium">
                  {article.hasProject
                    ? `${article.projectName} (${article.fundingEntity || article.fundingType})`
                    : 'Sin proyecto asociado'}
                </span>
              </div>
            </div>
            {article.suggestedAffiliation ? (
              <div className="pt-2 border-t border-border text-xs text-primary font-semibold">
                Filiación normalizada sugerida: {article.suggestedAffiliation}
              </div>
            ) : null}
          </CardContent>
        </Card>

        <div className="space-y-2.5">
          <h4 className="font-display text-sm font-semibold text-fg">
            Auditoría de los 10 Lineamientos Institucionales (Formatos Oficiales USB)
          </h4>
          <div className="space-y-2">
            {INSTITUTIONAL_LINEAMIENTOS.map((lin) => {
              const val = article.complianceChecklist?.[lin.id] || 'PENDIENTE';
              return (
                <div
                  key={lin.id}
                  className={cn(
                    'flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 rounded-lg border px-3.5 py-2.5',
                    val === 'CUMPLE'
                      ? 'border-success/40 bg-success-soft/35'
                      : val === 'NO_CUMPLE'
                        ? 'border-danger/40 bg-danger-soft/35'
                        : 'border-border bg-surface',
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-xs sm:text-sm font-semibold text-fg">
                      {lin.number}. {lin.label}{' '}
                      {lin.mandatory ? (
                        <span className="text-danger font-bold">*</span>
                      ) : null}
                    </div>
                    <div className="text-xs text-fg-muted mt-0.5">{lin.helper}</div>
                  </div>
                  <div className="w-full sm:w-44 shrink-0">
                    <Select
                      disabled={!canPublicationsEdit && !canProjectsEdit}
                      value={val}
                      onValueChange={(nextVal) => {
                        const nextChecklist = {
                          ...article.complianceChecklist,
                          [lin.id]: nextVal as ComplianceValue,
                        };
                        void onRunAction(
                          {
                            articleId: article.id,
                            action: 'update_compliance_and_metadata',
                            complianceChecklist: nextChecklist,
                          },
                          `Lineamiento ${lin.number} actualizado`,
                        );
                      }}
                    >
                      <SelectTrigger aria-label={`Lineamiento ${lin.number}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="PENDIENTE">Pendiente</SelectItem>
                        <SelectItem value="CUMPLE">Cumple</SelectItem>
                        <SelectItem value="NO_CUMPLE">No cumple</SelectItem>
                        <SelectItem value="NO_APLICA">No aplica</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </TabsContent>

      {/* SUB-TAB 2: SERVICIO 1 — REVISIÓN DE SIMILITUD */}
      <TabsContent value="similitud" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-muted/40 px-3.5 py-2.5">
          <span className="text-xs sm:text-sm font-semibold text-fg">
            Estado actual Similitud:
          </span>
          <Badge
            size="sm"
            dot
            tone={
              SIMILARITY_STATUS_META[article.similarityService.status]?.tone ?? 'info'
            }
          >
            {SIMILARITY_STATUS_META[article.similarityService.status]?.label ??
              formatStatusCode(article.similarityService.status)}
          </Badge>
        </div>

        <Alert tone="info">
          <AlertTitle>Regla Lineamiento 2026 y Procedimiento Compilatio Magister+</AlertTitle>
          <AlertDescription>
            Porcentaje de similitud obligatorio menor o igual al 20%. Se admiten máximo 3
            intentos de revisión sobre el mismo manuscrito.
            {canSeeMoney ? ' Impacto financiero en costo acumulado: $0.' : ''}
          </AlertDescription>
        </Alert>

        {article.similarityService.formalReturn ? (
          <Alert
            tone={
              article.similarityService.status === 'RECHAZADO_PUBLICACIONES' ||
              article.similarityService.formalReturn.disposition ===
                'RECHAZADO_PUBLICACIONES'
                ? 'danger'
                : 'warning'
            }
          >
            <AlertTitle>
              {article.similarityService.status === 'RECHAZADO_PUBLICACIONES' ||
              article.similarityService.formalReturn.disposition ===
                'RECHAZADO_PUBLICACIONES'
                ? 'Solicitud rechazada en Departamento de Publicaciones'
                : 'Devolución formal registrada (sin consumir intento)'}{' '}
              · {article.similarityService.formalReturn.returnedBy}
              {article.similarityService.formalReturn.returnedAt
                ? ` (${article.similarityService.formalReturn.returnedAt.slice(0, 10)})`
                : ''}
            </AlertTitle>
            <AlertDescription>
              {article.similarityService.formalReturn.comments}
            </AlertDescription>
          </Alert>
        ) : null}

        {article.similarityService.attempts.length > 0 ? (
          <div className="space-y-2.5">
            {article.similarityService.attempts.map((att) => (
              <Card
                key={att.attemptNumber}
                className="rounded-xl border border-border bg-surface-muted/35"
              >
                <CardContent className="p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-semibold text-fg">
                    <span>
                      Intento {att.attemptNumber} de 3 · Enviado{' '}
                      <span className="font-mono">{att.submittedAt.slice(0, 10)}</span>
                    </span>
                    {att.similarityPct != null ? (
                      <Badge
                        size="sm"
                        tone={att.passed ? 'success' : 'danger'}
                        className="tabular-nums"
                      >
                        Resultado: {att.similarityPct}% (
                        {att.passed ? 'APROBADO <= 20%' : 'SUPERÓ EL 20%'})
                      </Badge>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    {att.manuscriptUrl ? (
                      <a
                        href={att.manuscriptUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 font-semibold text-info hover:underline"
                      >
                        <FileText className="size-3.5" aria-hidden="true" />
                        <span>
                          Descargar Manuscrito Autor ({att.manuscriptName || 'Archivo'})
                        </span>
                      </a>
                    ) : null}
                    {att.reportPdfUrl ? (
                      <a
                        href={att.reportPdfUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline"
                      >
                        <BookOpenCheck className="size-3.5" aria-hidden="true" />
                        <span>Ver Reporte PDF Compilatio Magister+</span>
                      </a>
                    ) : null}
                  </div>
                  {att.observations ? (
                    <div className="text-xs text-fg-muted">
                      Observaciones: {att.observations}
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<FileSearch aria-hidden="true" />}
            title="Sin intentos registrados aún"
            description="Registre el dictamen de revisión en Compilatio Magister+ para este manuscrito."
          />
        )}

        {canPublicationsEdit ? (
          <>
            <Card className="rounded-xl border border-border bg-surface">
              <CardContent className="p-4 space-y-3">
                <h4 className="font-display text-sm font-semibold text-fg">
                  Registrar Resultado de Revisión en Compilatio Magister+
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <Label htmlFor="sim-pct-input" required>
                      Porcentaje Arrojado por Software (%)
                    </Label>
                    <Input
                      id="sim-pct-input"
                      type="number"
                      min={0}
                      max={100}
                      step="0.1"
                      value={simPctInput}
                      onChange={(e) => setSimPctInput(e.target.value)}
                      placeholder="Ej: 14"
                      className="tabular-nums"
                    />
                  </div>
                  <div className="space-y-1.5 min-w-0">
                    <Label htmlFor="sim-pdf-input">
                      Subir Reporte PDF Compilatio Magister+
                    </Label>
                    <Input
                      id="sim-pdf-input"
                      type="file"
                      accept=".pdf"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          void onUploadSupport(
                            article.articleCode,
                            'ithenticate_report',
                            f,
                            setSimReportFile,
                          );
                        }
                      }}
                      className="cursor-pointer file:mr-2.5 file:rounded-md file:border-0 file:bg-primary-soft file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-fg"
                    />
                    {simReportFile ? (
                      <div className="text-xs text-primary font-semibold truncate">
                        Archivo cargado: {simReportFile.fileName}
                      </div>
                    ) : null}
                  </div>
                </div>
                <div className="space-y-1.5 min-w-0">
                  <Label
                    htmlFor="sim-obs-input"
                    required={
                      simPctInput.trim() !== '' &&
                      !Number.isNaN(Number(simPctInput)) &&
                      Number(simPctInput) > 20
                    }
                  >
                    Observaciones técnicas para el investigador
                  </Label>
                  <Textarea
                    id="sim-obs-input"
                    rows={2}
                    invalid={
                      simPctInput.trim() !== '' &&
                      !Number.isNaN(Number(simPctInput)) &&
                      Number(simPctInput) > 20 &&
                      simObsInput.trim().length < 4
                    }
                    value={simObsInput}
                    onChange={(e) => setSimObsInput(e.target.value)}
                    placeholder="Observaciones técnicas o ajustes requeridos para el investigador..."
                  />
                  {simPctInput.trim() !== '' &&
                  !Number.isNaN(Number(simPctInput)) &&
                  Number(simPctInput) > 20 ? (
                    <p
                      className={
                        simObsInput.trim().length < 4
                          ? 'text-xs font-medium text-danger'
                          : 'text-xs text-fg-muted'
                      }
                    >
                      Cuando el porcentaje supera el 20%, es obligatorio indicar las
                      observaciones o secciones a corregir para el autor (mínimo 4
                      caracteres).
                    </p>
                  ) : null}
                </div>
                <div>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    loading={busyAction || uploadingKind === 'ithenticate_report'}
                    disabled={
                      Boolean(uploadingKind) ||
                      busyAction ||
                      (simPctInput.trim() !== '' &&
                        !Number.isNaN(Number(simPctInput)) &&
                        Number(simPctInput) > 20 &&
                        simObsInput.trim().length < 4)
                    }
                    onClick={async () => {
                      const pctNum = Number(simPctInput);
                      if (
                        simPctInput.trim() === '' ||
                        Number.isNaN(pctNum) ||
                        pctNum < 0 ||
                        pctNum > 100
                      ) {
                        toast.warning(
                          'Ingrese un porcentaje de similitud válido entre 0 y 100.',
                        );
                        return;
                      }
                      if (pctNum > 20 && simObsInput.trim().length < 4) {
                        toast.warning(
                          'Cuando el porcentaje supera el 20%, es obligatorio registrar observaciones para el autor (mínimo 4 caracteres).',
                        );
                        return;
                      }
                      const ok = await onRunAction(
                        {
                          articleId: article.id,
                          action: 'review_similarity',
                          similarityPct: pctNum,
                          reportPdfUrl: simReportFile?.url,
                          reportPdfName: simReportFile?.fileName,
                          observations: simObsInput.trim(),
                        },
                        'Resultado de similitud registrado',
                      );
                      if (ok) {
                        setSimObsInput('');
                        setSimReportFile(null);
                      }
                    }}
                  >
                    Guardar Dictamen de Similitud
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card className="rounded-xl border border-border bg-surface-muted/35">
              <CardContent className="p-4 space-y-3">
                <div className="space-y-0.5">
                  <h4 className="font-display text-sm font-semibold text-fg">
                    ¿El archivo no es evaluable aún? Devolver sin gastar intento / Rechazar
                  </h4>
                  <p className="text-xs text-fg-muted">
                    Use esta opción si el manuscrito llegó escaneado como imagen, es un
                    archivo equivocado, incluye anexos que alteran el conteo o la solicitud
                    es inelegible.
                  </p>
                </div>
                <div className="space-y-1.5 min-w-0">
                  <Label htmlFor="drawer-sim-formal-comments" required>
                    Motivo de devolución formal o rechazo (mínimo 4 caracteres)
                  </Label>
                  <Textarea
                    id="drawer-sim-formal-comments"
                    rows={2}
                    value={simFormalComments}
                    onChange={(e) => setSimFormalComments(e.target.value)}
                    placeholder="Ej: El PDF está escaneado como imagen y Compilatio no extrae texto; por favor cargue el archivo editable en Word (.docx)..."
                  />
                  {simFormalComments.trim().length > 0 &&
                  simFormalComments.trim().length < 4 ? (
                    <p className="text-xs font-medium text-danger">
                      Escriba al menos 4 caracteres detallando el motivo para el docente.
                    </p>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    leftIcon={<RotateCcw aria-hidden="true" />}
                    loading={busyAction}
                    disabled={busyAction || simFormalComments.trim().length < 4}
                    onClick={async () => {
                      const reason = simFormalComments.trim();
                      if (reason.length < 4) {
                        toast.warning(
                          'Ingrese el motivo de la devolución formal (mínimo 4 caracteres).',
                        );
                        return;
                      }
                      const ok = await onRunAction(
                        {
                          articleId: article.id,
                          action: 'return_or_reject_similarity',
                          disposition: 'DEVOLVER',
                          comments: reason,
                        },
                        'Manuscrito devuelto por requisito formal sin gastar intento',
                      );
                      if (ok) setSimFormalComments('');
                    }}
                  >
                    Devolver por requisito formal sin gastar intento
                  </Button>
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    leftIcon={<XCircle aria-hidden="true" />}
                    loading={busyAction}
                    disabled={busyAction || simFormalComments.trim().length < 4}
                    onClick={async () => {
                      const reason = simFormalComments.trim();
                      if (reason.length < 4) {
                        toast.warning(
                          'Ingrese el motivo del rechazo de la solicitud (mínimo 4 caracteres).',
                        );
                        return;
                      }
                      const ok = await onRunAction(
                        {
                          articleId: article.id,
                          action: 'return_or_reject_similarity',
                          disposition: 'RECHAZAR',
                          comments: reason,
                        },
                        'Solicitud de similitud rechazada en Publicaciones',
                      );
                      if (ok) setSimFormalComments('');
                    }}
                  >
                    Rechazar solicitud
                  </Button>
                </div>
              </CardContent>
            </Card>
          </>
        ) : null}
      </TabsContent>

      {/* SUB-TAB 3: SERVICIO 2 — TRADUCCIÓN ENAGO */}
      <TabsContent value="traduccion" className="space-y-4">
        <Alert tone="info">
          <AlertTitle>
            Estado actual: {formatStatusCode(article.translationService.status)}
          </AlertTitle>
          {article.translationService.manuscriptUrl ? (
            <AlertDescription>
              <a
                href={article.translationService.manuscriptUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-semibold text-info hover:underline mt-1"
              >
                <FileText className="size-3.5" aria-hidden="true" />
                <span>Ver manuscrito original del autor</span>
              </a>
            </AlertDescription>
          ) : null}
        </Alert>

        {(article.translationService.status === 'DEVUELTA_CORRECCION' ||
          article.translationService.status === 'RECHAZADA_PUBLICACIONES' ||
          article.translationService.status === 'RECHAZADA_DIRECCION') &&
        transDiagnostic ? (
          <Alert
            tone={
              article.translationService.status === 'DEVUELTA_CORRECCION'
                ? 'warning'
                : 'danger'
            }
          >
            <AlertTitle>
              {article.translationService.status === 'DEVUELTA_CORRECCION'
                ? 'Solicitud devuelta al docente para subsanación'
                : 'Solicitud de traducción rechazada'}{' '}
              · {transDiagnostic.stageLabel} ({transDiagnostic.actorName}
              {transDiagnostic.at ? ` · ${transDiagnostic.at.slice(0, 10)}` : ''})
            </AlertTitle>
            <AlertDescription>{transDiagnostic.reason}</AlertDescription>
          </Alert>
        ) : null}

        {(canPublicationsEdit || canProjectsEdit) ? (
          <Card className="rounded-xl border border-border bg-surface">
            <CardContent className="p-4 space-y-4">
              <div>
                <h4 className="font-display text-sm font-semibold text-fg">
                  {canSeeMoney
                    ? 'Paso 1 (Mentor / Proyectos): Ficha Técnica de Verificación + Cotización Inicial ENAGO (INQ)'
                    : 'Paso 1 (Mentor): Ficha Técnica de Verificación Editorial ENAGO'}
                </h4>
                <p className="text-xs text-fg-muted mt-1">
                  {canSeeMoney
                    ? 'Diligencie la información técnica verificada (categoría, grupo, revista, % Compilatio y cotización INQ). Dirección de Investigación leerá esta ficha completa para decidir el VoBo.'
                    : 'Diligencie la verificación técnica (categoría, grupo, revista, vigencia Scopus y % Compilatio) y remítala a Coordinación de Proyectos para cotización ENAGO.'}
                </p>
              </div>

              <div className="rounded-lg border border-border bg-surface-muted/40 p-3.5 space-y-3">
                <div className="font-mono text-[11px] uppercase tracking-widest text-primary font-semibold">
                  A. Información Verificada por el Mentor (Consolidado para Dirección)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label>Categoría Minciencias</Label>
                    <Select
                      value={currentMincienciasCat}
                      onValueChange={(v) =>
                        setMentorSheetForm((p) => ({ ...p, mincienciasCategory: v }))
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {MINCIENCIAS_CATEGORIES.map((opt) => (
                          <SelectItem key={opt} value={opt}>
                            {opt}
                          </SelectItem>
                        ))}
                        {!(MINCIENCIAS_CATEGORIES as readonly string[]).includes(
                          currentMincienciasCat,
                        ) ? (
                          <SelectItem value={currentMincienciasCat}>
                            {currentMincienciasCat}
                          </SelectItem>
                        ) : null}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label>Grupo de Investigación</Label>
                    <Input
                      value={mentorSheetForm.groupNameVerified || ''}
                      onChange={(e) =>
                        setMentorSheetForm((p) => ({
                          ...p,
                          groupNameVerified: e.target.value,
                        }))
                      }
                      placeholder="Nombre del grupo USB"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label>Cat. Grupo Minciencias</Label>
                    <Select
                      value={currentGroupCat}
                      onValueChange={(v) =>
                        setMentorSheetForm((p) => ({ ...p, groupCategory: v }))
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {GROUP_CATEGORIES.map((opt) => (
                          <SelectItem key={opt} value={opt}>
                            {opt}
                          </SelectItem>
                        ))}
                        {!(GROUP_CATEGORIES as readonly string[]).includes(
                          currentGroupCat,
                        ) ? (
                          <SelectItem value={currentGroupCat}>
                            {currentGroupCat}
                          </SelectItem>
                        ) : null}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label>Vinculado CvLAC / GrupLAC</Label>
                    <Select
                      value={currentCvlac}
                      onValueChange={(v) =>
                        setMentorSheetForm((p) => ({ ...p, cvlacGruplacLinked: v }))
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {CVLAC_OPTIONS.map((opt) => (
                          <SelectItem key={opt} value={opt}>
                            {opt}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label>ISSN Verificado</Label>
                    <Input
                      value={mentorSheetForm.verifiedIssn || ''}
                      onChange={(e) =>
                        setMentorSheetForm((p) => ({ ...p, verifiedIssn: e.target.value }))
                      }
                      placeholder="Ej: 1872-8286"
                      className="font-mono"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label>Editorial Revista</Label>
                    <Input
                      value={mentorSheetForm.verifiedPublisher || ''}
                      onChange={(e) =>
                        setMentorSheetForm((p) => ({
                          ...p,
                          verifiedPublisher: e.target.value,
                        }))
                      }
                      placeholder="Ej: Elsevier, Springer, MDPI..."
                    />
                  </div>

                  <div className="space-y-1">
                    <Label>Vigencia en Scopus</Label>
                    <Select
                      value={currentScopusCov}
                      onValueChange={(v) =>
                        setMentorSheetForm((p) => ({ ...p, scopusCoverageStatus: v }))
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {SCOPUS_COVERAGE_OPTIONS.map((opt) => (
                          <SelectItem key={opt} value={opt}>
                            {opt}
                          </SelectItem>
                        ))}
                        {!(SCOPUS_COVERAGE_OPTIONS as readonly string[]).includes(
                          currentScopusCov,
                        ) ? (
                          <SelectItem value={currentScopusCov}>
                            {currentScopusCov}
                          </SelectItem>
                        ) : null}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label>Cuartil Verificado (Scopus)</Label>
                    <Select
                      value={currentQuartileScopus}
                      onValueChange={(v) =>
                        setMentorSheetForm((p) => ({ ...p, quartileScopus: v }))
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {QUARTILE_OPTIONS.map((opt) => (
                          <SelectItem key={opt} value={opt}>
                            {opt}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label>% Similitud Compilatio</Label>
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      value={mentorSheetForm.similarityPctVerified ?? ''}
                      onChange={(e) =>
                        setMentorSheetForm((p) => ({
                          ...p,
                          similarityPctVerified:
                            e.target.value === '' ? null : Number(e.target.value),
                        }))
                      }
                      placeholder="Ej: 10"
                      className="tabular-nums"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label>Idoneidad Editorial de Revista</Label>
                    <Select
                      value={currentPredatoryVerdict}
                      onValueChange={(v) =>
                        setMentorSheetForm((p) => ({ ...p, predatoryVerdict: v }))
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PREDATORY_MENTOR_OPTIONS.map((opt) => (
                          <SelectItem key={opt} value={opt}>
                            {opt}
                          </SelectItem>
                        ))}
                        {!(PREDATORY_MENTOR_OPTIONS as readonly string[]).includes(
                          currentPredatoryVerdict,
                        ) ? (
                          <SelectItem value={currentPredatoryVerdict}>
                            {currentPredatoryVerdict}
                          </SelectItem>
                        ) : null}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label>Autor Correspondencia USB</Label>
                    <Select
                      value={mentorSheetForm.correspondingAuthorUsb || 'Sí'}
                      onValueChange={(v) =>
                        setMentorSheetForm((p) => ({ ...p, correspondingAuthorUsb: v }))
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Sí">Sí (Filiación Unisimón)</SelectItem>
                        <SelectItem value="No">No (Externa)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label>Recomendación del Mentor</Label>
                    <Select
                      value={currentMentorRec}
                      onValueChange={(v) =>
                        setMentorSheetForm((p) => ({ ...p, mentorRecommendation: v }))
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {MENTOR_RECOMMENDATION_OPTIONS.map((opt) => (
                          <SelectItem key={opt} value={opt}>
                            {opt}
                          </SelectItem>
                        ))}
                        {!(MENTOR_RECOMMENDATION_OPTIONS as readonly string[]).includes(
                          currentMentorRec,
                        ) ? (
                          <SelectItem value={currentMentorRec}>
                            {currentMentorRec}
                          </SelectItem>
                        ) : null}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="sm:col-span-2 space-y-1">
                    <Label>
                      Histórico de Apoyos Previos / Observaciones para Dirección
                    </Label>
                    <Input
                      value={mentorSheetForm.mentorNotesForDirector || ''}
                      onChange={(e) =>
                        setMentorSheetForm((p) => ({
                          ...p,
                          mentorNotesForDirector: e.target.value,
                        }))
                      }
                      placeholder={`Apoyos previos: ${mentorSheetForm.priorSupportsSummary || '0'} · Agregue nota técnica para la Dra. Nataly...`}
                    />
                  </div>
                </div>
              </div>

              {canSeeMoney ? (
                <div className="space-y-3">
                  <div className="font-mono text-[11px] uppercase tracking-widest text-info font-semibold">
                    B. Cotización Inicial ENAGO bajo Código INQ (Antes de generar UNISIL)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label required>Código Cotización (INQ)</Label>
                      <Input
                        value={inqCodeInput}
                        onChange={(e) => setInqCodeInput(e.target.value)}
                        placeholder="Ej: INQ-298451"
                        className="font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>N.º de Palabras</Label>
                      <Input
                        type="number"
                        value={inqWordsInput}
                        onChange={(e) => setInqWordsInput(e.target.value)}
                        placeholder="Ej: 6400"
                        className="tabular-nums"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label required>Valor Cotizado (USD)</Label>
                      <Input
                        type="number"
                        step="0.01"
                        value={inqAmountInput}
                        onChange={(e) => setInqAmountInput(e.target.value)}
                        placeholder="Ej: 412.50"
                        className="tabular-nums"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>Servicio ENAGO</Label>
                      <Select value={inqServiceType} onValueChange={setInqServiceType}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Traducción + Edición">
                            Traducción + Edición
                          </SelectItem>
                          <SelectItem value="Corrección de estilo">
                            Corrección de estilo
                          </SelectItem>
                          <SelectItem value="Edición sustantiva">
                            Edición sustantiva
                          </SelectItem>
                          <SelectItem value="Servicios varios">Servicios varios</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="sm:col-span-2 space-y-1">
                      <Label>Adjuntar Soporte Cotización ENAGO PDF (Opcional)</Label>
                      <Input
                        type="file"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            void onUploadSupport(
                              article.articleCode,
                              'enago_quote',
                              f,
                              setInqQuoteFile,
                            );
                          }
                        }}
                        className="cursor-pointer file:mr-2.5 file:rounded-md file:border-0 file:bg-primary-soft file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-fg"
                      />
                      {inqQuoteFile ? (
                        <div className="text-xs text-primary font-semibold truncate">
                          Cotización adjunta: {inqQuoteFile.fileName}
                        </div>
                      ) : null}
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    loading={busyAction || uploadingKind === 'enago_quote'}
                    disabled={Boolean(uploadingKind)}
                    onClick={() => {
                      void onRunAction(
                        {
                          articleId: article.id,
                          action: 'quote_translation',
                          inquiryCode: inqCodeInput,
                          wordCount: inqWordsInput,
                          quotedAmountUSD: inqAmountInput,
                          serviceType: inqServiceType,
                          quoteFileUrl: inqQuoteFile?.url,
                          quoteFileName: inqQuoteFile?.fileName,
                          mentorSheet: mentorSheetForm,
                        },
                        'Ficha del mentor y cotización INQ enviadas a VoBo de Dirección',
                      );
                    }}
                  >
                    Enviar Ficha del Mentor + Cotización INQ a VoBo Dirección
                  </Button>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="font-mono text-[11px] uppercase tracking-widest text-info font-semibold">
                    B. Alcance Técnico del Manuscrito para Coordinación de Proyectos
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label>N.º de Palabras Estimadas</Label>
                      <Input
                        type="number"
                        value={inqWordsInput}
                        onChange={(e) => setInqWordsInput(e.target.value)}
                        placeholder="Ej: 6400"
                        className="tabular-nums"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>Modalidad de Servicio ENAGO</Label>
                      <Select value={inqServiceType} onValueChange={setInqServiceType}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Traducción + Edición">
                            Traducción + Edición
                          </SelectItem>
                          <SelectItem value="Corrección de estilo">
                            Corrección de estilo
                          </SelectItem>
                          <SelectItem value="Edición sustantiva">
                            Edición sustantiva
                          </SelectItem>
                          <SelectItem value="Servicios varios">Servicios varios</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    leftIcon={<CheckCircle2 aria-hidden="true" />}
                    loading={busyAction}
                    onClick={() => {
                      void onRunAction(
                        {
                          articleId: article.id,
                          action: 'save_translation_mentor_sheet',
                          wordCount: inqWordsInput,
                          serviceType: inqServiceType,
                          mentorSheet: mentorSheetForm,
                        },
                        'Ficha técnica del mentor guardada y remitida a Proyectos (Fernando) para cotización ENAGO',
                      );
                    }}
                  >
                    Avalar Ficha del Mentor y Remitir a Proyectos (Fernando)
                  </Button>
                </div>
              )}

              <div className="rounded-lg border border-warning/40 bg-warning-soft/25 p-3.5 space-y-2.5">
                <div className="font-mono text-[11px] uppercase tracking-widest text-fg font-semibold">
                  C. Devolver al docente para subsanación / Rechazar solicitud
                </div>
                <p className="text-xs text-fg-muted">
                  Si el manuscrito no cumple requisitos editoriales o falta documentación
                  previa antes de cotizar en ENAGO, devuélvalo para corrección o rechace
                  motivadamente.
                </p>
                <div className="space-y-1 min-w-0">
                  <Label htmlFor="trans-pub-review-comments" required>
                    Motivo de devolución o rechazo en Publicaciones (mínimo 4 caracteres)
                  </Label>
                  <Textarea
                    id="trans-pub-review-comments"
                    rows={2}
                    value={transPubReviewComments}
                    onChange={(e) => setTransPubReviewComments(e.target.value)}
                    placeholder="Ej: Adjuntar versión final editable en Word sin control de cambios, o verificar cobertura vigente de la revista..."
                  />
                  {transPubReviewComments.trim().length > 0 &&
                  transPubReviewComments.trim().length < 4 ? (
                    <p className="text-xs font-medium text-danger">
                      Ingrese al menos 4 caracteres con el motivo para el docente.
                    </p>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    leftIcon={<RotateCcw aria-hidden="true" />}
                    loading={busyAction}
                    disabled={busyAction || transPubReviewComments.trim().length < 4}
                    onClick={async () => {
                      const reason = transPubReviewComments.trim();
                      if (reason.length < 4) {
                        toast.warning(
                          'Ingrese el motivo de devolución para el docente (mínimo 4 caracteres).',
                        );
                        return;
                      }
                      const ok = await onRunAction(
                        {
                          articleId: article.id,
                          action: 'translation_publications_review',
                          disposition: 'DEVOLVER',
                          comments: reason,
                        },
                        'Solicitud de traducción devuelta al docente para subsanación',
                      );
                      if (ok) setTransPubReviewComments('');
                    }}
                  >
                    Devolver al docente para subsanación
                  </Button>
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    leftIcon={<XCircle aria-hidden="true" />}
                    loading={busyAction}
                    disabled={busyAction || transPubReviewComments.trim().length < 4}
                    onClick={async () => {
                      const reason = transPubReviewComments.trim();
                      if (reason.length < 4) {
                        toast.warning(
                          'Ingrese el motivo del rechazo de la solicitud (mínimo 4 caracteres).',
                        );
                        return;
                      }
                      const ok = await onRunAction(
                        {
                          articleId: article.id,
                          action: 'translation_publications_review',
                          disposition: 'RECHAZAR',
                          comments: reason,
                        },
                        'Solicitud de traducción rechazada en Publicaciones',
                      );
                      if (ok) setTransPubReviewComments('');
                    }}
                  >
                    Rechazar solicitud
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        ) : null}

        {article.translationService.inquiryCode ? (
          <Card className="rounded-xl border border-info/40 bg-info-soft/20">
            <CardContent className="p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-display text-sm font-semibold text-fg">
                  Paso 2: Visto Bueno Dirección de Investigación (Dra. Nataly Galán)
                </h4>
                <Badge tone="info" size="sm" className="font-mono tabular-nums">
                  {article.translationService.inquiryCode}
                  {canSeeMoney
                    ? ` · ${usd(article.translationService.quotedAmountUSD || 0)}`
                    : ''}
                </Badge>
              </div>

              {article.translationService.mentorSheet ? (
                <div className="rounded-lg border border-border bg-surface p-3 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-fg">
                  <div>
                    <span className="text-fg-muted">Cat. Minciencias: </span>
                    <strong>
                      {article.translationService.mentorSheet.mincienciasCategory || '—'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-fg-muted">Grupo: </span>
                    <strong>
                      {article.translationService.mentorSheet.groupNameVerified || '—'} (
                      {article.translationService.mentorSheet.groupCategory || '—'})
                    </strong>
                  </div>
                  <div>
                    <span className="text-fg-muted">Revista / ISSN: </span>
                    <strong>
                      {article.translationService.mentorSheet.verifiedJournal ||
                        article.journalName}{' '}
                      · {article.translationService.mentorSheet.verifiedIssn || 'S/N'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-fg-muted">Vigencia / Cuartil: </span>
                    <strong>
                      {article.translationService.mentorSheet.scopusCoverageStatus} ·{' '}
                      {article.translationService.mentorSheet.quartileScopus}
                    </strong>
                  </div>
                  <div>
                    <span className="text-fg-muted">% Similitud Compilatio: </span>
                    <strong className="tabular-nums">
                      {article.translationService.mentorSheet.similarityPctVerified != null
                        ? `${article.translationService.mentorSheet.similarityPctVerified}%`
                        : 'Pendiente'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-fg-muted">Idoneidad revista: </span>
                    <strong>
                      {article.translationService.mentorSheet.predatoryVerdict}
                    </strong>
                  </div>
                  <div>
                    <span className="text-fg-muted">Correspondencia USB: </span>
                    <strong>
                      {article.translationService.mentorSheet.correspondingAuthorUsb} ·
                      CvLAC: {article.translationService.mentorSheet.cvlacGruplacLinked}
                    </strong>
                  </div>
                  <div>
                    <span className="text-fg-muted">Apoyos previos: </span>
                    <strong>
                      {article.translationService.mentorSheet.priorSupportsSummary}
                    </strong>
                  </div>
                  <div className="sm:col-span-2 pt-1 border-t border-border text-primary font-semibold">
                    Concepto Mentor (
                    {article.translationService.mentorSheet.completedBy ||
                      article.assignedProfessionalName}
                    ): {article.translationService.mentorSheet.mentorRecommendation}
                    {article.translationService.mentorSheet.mentorNotesForDirector
                      ? ` — "${article.translationService.mentorSheet.mentorNotesForDirector}"`
                      : ''}
                  </div>
                </div>
              ) : null}

              {article.translationService.directorDecision ? (
                <Alert
                  tone={
                    article.translationService.directorDecision.approved
                      ? 'success'
                      : article.translationService.directorDecision.disposition ===
                            'DEVUELTA_CORRECCION' ||
                          article.translationService.status === 'DEVUELTA_CORRECCION'
                        ? 'warning'
                        : 'danger'
                  }
                >
                  <AlertTitle>
                    {article.translationService.directorDecision.approved
                      ? 'Cotización INQ APROBADA'
                      : article.translationService.directorDecision.disposition ===
                            'DEVUELTA_CORRECCION' ||
                          article.translationService.status === 'DEVUELTA_CORRECCION'
                        ? 'Cotización INQ DEVUELTA PARA SUBSANAR'
                        : 'Cotización INQ RECHAZADA'}{' '}
                    por {article.translationService.directorDecision.decidedBy}
                  </AlertTitle>
                  {article.translationService.directorDecision.comments ? (
                    <AlertDescription>
                      {article.translationService.directorDecision.comments}
                    </AlertDescription>
                  ) : null}
                </Alert>
              ) : null}

              {canDirectorApprove ? (
                <div className="space-y-2.5 pt-1">
                  <div className="space-y-1 min-w-0">
                    <Label htmlFor="trans-director-comments">
                      Observaciones de Dirección de Investigación (obligatorio mín. 4
                      caracteres al devolver o rechazar)
                    </Label>
                    <Input
                      id="trans-director-comments"
                      value={transDirectorComments}
                      onChange={(e) => setTransDirectorComments(e.target.value)}
                      placeholder="Observaciones o motivo de devolución/rechazo..."
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      leftIcon={<CheckCircle2 aria-hidden="true" />}
                      loading={busyAction}
                      onClick={async () => {
                        const ok = await onRunAction(
                          {
                            articleId: article.id,
                            action: 'director_translation_vobo',
                            approved: true,
                            comments: transDirectorComments.trim(),
                          },
                          'Cotización ENAGO (INQ) aprobada — habilitado para generar UNISIL',
                        );
                        if (ok) setTransDirectorComments('');
                      }}
                    >
                      Aprobar Cotización INQ
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      leftIcon={<RotateCcw aria-hidden="true" />}
                      disabled={busyAction}
                      onClick={async () => {
                        const reason = transDirectorComments.trim();
                        if (reason.length < 4) {
                          toast.warning(
                            'Ingrese las observaciones para que el docente o mentor subsane (mínimo 4 caracteres).',
                          );
                          return;
                        }
                        const ok = await onRunAction(
                          {
                            articleId: article.id,
                            action: 'director_translation_vobo',
                            approved: false,
                            disposition: 'DEVOLVER',
                            comments: reason,
                          },
                          'Solicitud de traducción devuelta para subsanar',
                        );
                        if (ok) setTransDirectorComments('');
                      }}
                    >
                      Devolver para subsanar
                    </Button>
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      leftIcon={<XCircle aria-hidden="true" />}
                      disabled={busyAction}
                      onClick={async () => {
                        const reason = transDirectorComments.trim();
                        if (reason.length < 4) {
                          toast.warning(
                            'Ingrese el motivo del rechazo definitivo en Dirección (mínimo 4 caracteres).',
                          );
                          return;
                        }
                        const ok = await onRunAction(
                          {
                            articleId: article.id,
                            action: 'director_translation_vobo',
                            approved: false,
                            disposition: 'RECHAZAR',
                            comments: reason,
                          },
                          'Cotización ENAGO rechazada definitivamente',
                        );
                        if (ok) setTransDirectorComments('');
                      }}
                    >
                      Rechazar definitivamente
                    </Button>
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>
        ) : null}

        {(canPublicationsEdit || canProjectsEdit) ? (
          <Card
            className={cn(
              'rounded-xl border border-border bg-surface',
              !canExecutePostVoBo && 'opacity-75',
            )}
          >
            <CardContent className="p-4 space-y-3">
              <h4 className="font-display text-sm font-semibold text-fg">
                Paso 3 (Post-VoBo): Registrar Código UNISIL Generado por ENAGO y Entrega
                al Autor
              </h4>

              {!article.translationService.directorDecision?.approved ? (
                <Alert tone="warning">
                  <AlertTitle>
                    Pendiente aprobación de cotización{' '}
                    {article.translationService.inquiryCode || 'INQ'}
                  </AlertTitle>
                  <AlertDescription>
                    ENAGO primero cotiza bajo código INQ y solo genera el código UNISIL
                    después de otorgado el Visto Bueno de Dirección de Investigación.
                  </AlertDescription>
                </Alert>
              ) : null}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Código Asignación ENAGO (UNISIL)</Label>
                  <Input
                    value={unisilInput}
                    disabled={!canExecutePostVoBo}
                    onChange={(e) => setUnisilInput(e.target.value)}
                    placeholder="Ej: UNISIL-415"
                    className="font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <Label>Estado de Ejecución / Entrega</Label>
                  <Select
                    value={transStatusInput}
                    disabled={!canExecutePostVoBo}
                    onValueChange={setTransStatusInput}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="EN_TRADUCCION_PROVEEDOR">
                        Confirmado con UNISIL · En traducción ENAGO
                      </SelectItem>
                      <SelectItem value="ENTREGADA_AUTOR">Entregada al autor</SelectItem>
                      <SelectItem value="REQUIERE_AJUSTE_PROVEEDOR">
                        Solicita ajuste de calidad a ENAGO
                      </SelectItem>
                      <SelectItem value="FINALIZADA">
                        Finalizada y descontada del paquete
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="sm:col-span-2 space-y-1">
                  <Label>Subir Manuscrito Traducido / Certificado ENAGO</Label>
                  <Input
                    type="file"
                    disabled={!canExecutePostVoBo}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        void onUploadSupport(
                          article.articleCode,
                          'translated_doc',
                          f,
                          setTransDeliveredFile,
                        );
                      }
                    }}
                    className="cursor-pointer file:mr-2.5 file:rounded-md file:border-0 file:bg-primary-soft file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-fg"
                  />
                  {transDeliveredFile ? (
                    <div className="text-xs text-primary font-semibold truncate">
                      Documento cargado: {transDeliveredFile.fileName}
                    </div>
                  ) : null}
                </div>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={busyAction || uploadingKind === 'translated_doc'}
                disabled={!canExecutePostVoBo || Boolean(uploadingKind)}
                onClick={() => {
                  void onRunAction(
                    {
                      articleId: article.id,
                      action: 'complete_or_update_translation',
                      unisilCode: unisilInput,
                      status: transStatusInput,
                      quotedAmountUSD:
                        inqAmountInput || article.translationService.quotedAmountUSD,
                      wordCount: inqWordsInput || article.translationService.wordCount,
                      translatedFileUrl: transDeliveredFile?.url,
                      translatedFileName: transDeliveredFile?.fileName,
                    },
                    'Código UNISIL y estado actualizados y sincronizados con /traducciones',
                  );
                }}
              >
                Guardar Código UNISIL / Entrega y Sincronizar con /traducciones
              </Button>
            </CardContent>
          </Card>
        ) : null}
      </TabsContent>

      {/* SUB-TAB 4: SERVICIO 3 — PAGO APC */}
      <TabsContent value="apc" className="space-y-4">
        <Card className="rounded-xl border border-primary/35 bg-primary-soft/25">
          <CardContent className="p-4 space-y-2 text-xs sm:text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-fg">Estado Flujo APC:</span>
              <Badge
                tone={APC_STATUS_META[article.apcService.status]?.tone ?? 'primary'}
                size="sm"
              >
                {formatStatusCode(article.apcService.status)}
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              {article.apcService.acceptanceLetterUrl ? (
                <a
                  href={article.apcService.acceptanceLetterUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline"
                >
                  <FileText className="size-3.5" aria-hidden="true" />
                  <span>Carta Aceptación</span>
                </a>
              ) : null}
              {article.apcService.invoiceFileUrl ? (
                <a
                  href={article.apcService.invoiceFileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline"
                >
                  <Receipt className="size-3.5" aria-hidden="true" />
                  <span>Factura APC</span>
                </a>
              ) : null}
              {article.apcService.pg01TransferFileUrl ? (
                <a
                  href={article.apcService.pg01TransferFileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline"
                >
                  <Landmark className="size-3.5" aria-hidden="true" />
                  <span>Formato PG01 / Transferencia</span>
                </a>
              ) : null}
              {article.apcService.paymentSupportUrl ? (
                <a
                  href={article.apcService.paymentSupportUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline"
                >
                  <CheckCircle2 className="size-3.5" aria-hidden="true" />
                  <span>Comprobante de Pago</span>
                </a>
              ) : null}
            </div>
          </CardContent>
        </Card>

        {apcDiagnostic ? (
          <Alert tone={apcDiagnostic.kind === 'RECHAZADO' ? 'danger' : 'warning'}>
            <AlertTitle>
              {apcDiagnostic.kind === 'RECHAZADO'
                ? 'Solicitud APC rechazada'
                : 'Solicitud APC devuelta para subsanación'}{' '}
              · {apcDiagnostic.stageLabel} ({apcDiagnostic.actorName}
              {apcDiagnostic.at ? ` · ${apcDiagnostic.at.slice(0, 10)}` : ''})
            </AlertTitle>
            <AlertDescription>{apcDiagnostic.reason}</AlertDescription>
          </Alert>
        ) : null}

        {article.apcService.policyAlerts && article.apcService.policyAlerts.length > 0 ? (
          <Alert tone="warning">
            <AlertTitle>
              Alertas de Verificación Institucional (No bloqueantes — sujetas a criterio
              directivo)
            </AlertTitle>
            <AlertDescription>
              <ul className="list-disc pl-4 mt-1 space-y-0.5 text-xs">
                {article.apcService.policyAlerts.map((al, idx) => (
                  <li key={idx}>{al}</li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        ) : null}

        {canPublicationsEdit ? (
          <Card className="rounded-xl border border-border bg-surface">
            <CardContent className="p-4 space-y-3">
              <h4 className="font-display text-sm font-semibold text-fg">
                1. Revisión Técnica del Mentor (Publicaciones) y Ficha para Dirección
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Categoría Minciencias</Label>
                  <Input
                    value={mentorSheetForm.mincienciasCategory || ''}
                    onChange={(e) =>
                      setMentorSheetForm((p) => ({
                        ...p,
                        mincienciasCategory: e.target.value,
                      }))
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label>Vigencia Scopus</Label>
                  <Select
                    value={currentScopusCov}
                    onValueChange={(v) =>
                      setMentorSheetForm((p) => ({ ...p, scopusCoverageStatus: v }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SCOPUS_COVERAGE_OPTIONS.map((opt) => (
                        <SelectItem key={opt} value={opt}>
                          {opt}
                        </SelectItem>
                      ))}
                      {!(SCOPUS_COVERAGE_OPTIONS as readonly string[]).includes(
                        currentScopusCov,
                      ) ? (
                        <SelectItem value={currentScopusCov}>
                          {currentScopusCov}
                        </SelectItem>
                      ) : null}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label>% Similitud Compilatio</Label>
                  <Input
                    type="number"
                    value={mentorSheetForm.similarityPctVerified ?? ''}
                    onChange={(e) =>
                      setMentorSheetForm((p) => ({
                        ...p,
                        similarityPctVerified:
                          e.target.value === '' ? null : Number(e.target.value),
                      }))
                    }
                    className="tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <Label>Recomendación del Mentor</Label>
                  <Select
                    value={currentMentorRec}
                    onValueChange={(v) =>
                      setMentorSheetForm((p) => ({ ...p, mentorRecommendation: v }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {MENTOR_RECOMMENDATION_OPTIONS.map((opt) => (
                        <SelectItem key={opt} value={opt}>
                          {opt}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="sm:col-span-2 space-y-1">
                  <Label htmlFor="apc-mentor-notes-input">
                    Concepto / Observaciones del Mentor (obligatorio mín. 4 caracteres
                    para devolver o rechazar)
                  </Label>
                  <Input
                    id="apc-mentor-notes-input"
                    value={mentorSheetForm.mentorNotesForDirector || ''}
                    onChange={(e) =>
                      setMentorSheetForm((p) => ({
                        ...p,
                        mentorNotesForDirector: e.target.value,
                      }))
                    }
                    placeholder={`Apoyos previos: ${mentorSheetForm.priorSupportsSummary || '0'} · Observaciones técnicas o motivo...`}
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  leftIcon={<CheckCircle2 aria-hidden="true" />}
                  loading={busyAction}
                  onClick={() => {
                    void onRunAction(
                      {
                        articleId: article.id,
                        action: 'apc_publications_review',
                        approved: true,
                        comments:
                          (mentorSheetForm.mentorNotesForDirector || '').trim() ||
                          'Cumple revisión documental en Publicaciones.',
                        mentorSheet: mentorSheetForm,
                      },
                      'Ficha del mentor guardada y remitida a Coordinación de Proyectos',
                    );
                  }}
                >
                  Avalar Ficha y Remitir a Proyectos (Fernando)
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  leftIcon={<RotateCcw aria-hidden="true" />}
                  disabled={busyAction}
                  onClick={() => {
                    const reason = (mentorSheetForm.mentorNotesForDirector || '').trim();
                    if (reason.length < 4) {
                      toast.warning(
                        'Indique en Concepto / Observaciones los ajustes o soportes requeridos para subsanar (mínimo 4 caracteres).',
                      );
                      return;
                    }
                    void onRunAction(
                      {
                        articleId: article.id,
                        action: 'apc_publications_review',
                        approved: false,
                        disposition: 'DEVOLVER',
                        comments: reason,
                        mentorSheet: mentorSheetForm,
                      },
                      'Solicitud APC devuelta al autor para subsanación',
                    );
                  }}
                >
                  Devolver para Subsanación
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  leftIcon={<XCircle aria-hidden="true" />}
                  disabled={busyAction}
                  onClick={() => {
                    const reason = (mentorSheetForm.mentorNotesForDirector || '').trim();
                    if (reason.length < 4) {
                      toast.warning(
                        'Indique en Concepto / Observaciones el motivo del rechazo por inelegibilidad (mínimo 4 caracteres).',
                      );
                      return;
                    }
                    void onRunAction(
                      {
                        articleId: article.id,
                        action: 'apc_publications_review',
                        approved: false,
                        disposition: 'RECHAZAR',
                        comments: reason,
                        mentorSheet: mentorSheetForm,
                      },
                      'Solicitud APC rechazada por inelegibilidad en Publicaciones',
                    );
                  }}
                >
                  Rechazar por Inelegibilidad
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : null}

        {canProjectsEdit ? (
          <Card className="rounded-xl border border-border bg-surface">
            <CardContent className="p-4 space-y-2.5">
              <h4 className="font-display text-sm font-semibold text-fg">
                2. Revisión Bancaria Coordinación de Proyectos (Fernando Peñaranda)
              </h4>
              <div className="space-y-1 min-w-0">
                <Label htmlFor="apc-projects-comments">
                  Observaciones sobre factura / datos bancarios (obligatorio mín. 4
                  caracteres al devolver o rechazar)
                </Label>
                <Input
                  id="apc-projects-comments"
                  value={apcProjectsComments}
                  onChange={(e) => setApcProjectsComments(e.target.value)}
                  placeholder="Ej: El invoice no incluye SWIFT/IBAN o requiere actualizar formato PG01..."
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  leftIcon={<CheckCircle2 aria-hidden="true" />}
                  loading={busyAction}
                  onClick={async () => {
                    const ok = await onRunAction(
                      {
                        articleId: article.id,
                        action: 'apc_projects_review',
                        bankVerified: true,
                        comments:
                          apcProjectsComments.trim() ||
                          'Datos bancarios e invoice verificados.',
                      },
                      'Enviado a Visto Bueno de Dirección de Investigación',
                    );
                    if (ok) setApcProjectsComments('');
                  }}
                >
                  Confirmar Datos Bancarios y Enviar a Dirección (Dra. Nataly)
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  leftIcon={<RotateCcw aria-hidden="true" />}
                  disabled={busyAction}
                  onClick={async () => {
                    const reason = apcProjectsComments.trim();
                    if (reason.length < 4) {
                      toast.warning(
                        'Indique la observación sobre la factura o datos bancarios para el docente (mínimo 4 caracteres).',
                      );
                      return;
                    }
                    const ok = await onRunAction(
                      {
                        articleId: article.id,
                        action: 'apc_projects_review',
                        bankVerified: false,
                        disposition: 'DEVOLVER',
                        comments: reason,
                      },
                      'Solicitud APC devuelta por observación en factura / datos bancarios',
                    );
                    if (ok) setApcProjectsComments('');
                  }}
                >
                  Devolver / Observar Factura
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  leftIcon={<XCircle aria-hidden="true" />}
                  disabled={busyAction}
                  onClick={async () => {
                    const reason = apcProjectsComments.trim();
                    if (reason.length < 4) {
                      toast.warning(
                        'Indique el motivo del rechazo definitivo en Proyectos (mínimo 4 caracteres).',
                      );
                      return;
                    }
                    const ok = await onRunAction(
                      {
                        articleId: article.id,
                        action: 'apc_projects_review',
                        bankVerified: false,
                        disposition: 'RECHAZAR',
                        comments: reason,
                      },
                      'Solicitud APC rechazada en revisión de Proyectos',
                    );
                    if (ok) setApcProjectsComments('');
                  }}
                >
                  Rechazar definitivamente
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : null}

        {canDirectorApprove ? (
          <Card className="rounded-xl border border-info/40 bg-info-soft/20">
            <CardContent className="p-4 space-y-3">
              <h4 className="font-display text-sm font-semibold text-fg">
                3. Visto Bueno Dirección de Investigación (Dra. Nataly Galán)
              </h4>
              {article.apcService.mentorSheet ? (
                <div className="rounded-lg border border-border bg-surface p-3 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-fg">
                  <div>
                    <span className="text-fg-muted">Cat. Minciencias: </span>
                    <strong>
                      {article.apcService.mentorSheet.mincienciasCategory || '—'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-fg-muted">Revista / Cuartil: </span>
                    <strong>
                      {article.apcService.mentorSheet.verifiedJournal ||
                        article.journalName}{' '}
                      ({article.apcService.mentorSheet.quartileScopus || article.quartile}
                      )
                    </strong>
                  </div>
                  <div>
                    <span className="text-fg-muted">Vigencia Scopus: </span>
                    <strong>
                      {article.apcService.mentorSheet.scopusCoverageStatus || 'Vigente'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-fg-muted">% Similitud Compilatio: </span>
                    <strong className="tabular-nums">
                      {article.apcService.mentorSheet.similarityPctVerified != null
                        ? `${article.apcService.mentorSheet.similarityPctVerified}%`
                        : 'Pendiente'}
                    </strong>
                  </div>
                  <div className="sm:col-span-2">
                    <span className="text-fg-muted">Apoyos previos: </span>
                    <strong>
                      {article.apcService.mentorSheet.priorSupportsSummary}
                    </strong>
                  </div>
                  <div className="sm:col-span-2 pt-1 border-t border-border text-primary font-semibold">
                    Recomendación Mentor:{' '}
                    {article.apcService.mentorSheet.mentorRecommendation}
                    {article.apcService.mentorSheet.mentorNotesForDirector
                      ? ` — "${article.apcService.mentorSheet.mentorNotesForDirector}"`
                      : ''}
                  </div>
                </div>
              ) : null}
              <div className="space-y-1 min-w-0">
                <Label htmlFor="apc-director-comments">
                  Observaciones de Dirección de Investigación (obligatorio mín. 4
                  caracteres al devolver o rechazar)
                </Label>
                <Input
                  id="apc-director-comments"
                  value={apcDirectorComments}
                  onChange={(e) => setApcDirectorComments(e.target.value)}
                  placeholder="Observaciones de Dirección de Investigación para APC..."
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  leftIcon={<CheckCircle2 aria-hidden="true" />}
                  loading={busyAction}
                  onClick={async () => {
                    const ok = await onRunAction(
                      {
                        articleId: article.id,
                        action: 'director_apc_vobo',
                        approved: true,
                        comments: apcDirectorComments.trim() || 'VoBo Dirección otorgado.',
                      },
                      'Enviado a Autorización Final de Vicerrectoría',
                    );
                    if (ok) setApcDirectorComments('');
                  }}
                >
                  Otorgar Visto Bueno Dirección
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  leftIcon={<RotateCcw aria-hidden="true" />}
                  disabled={busyAction}
                  onClick={async () => {
                    const reason = apcDirectorComments.trim();
                    if (reason.length < 4) {
                      toast.warning(
                        'Ingrese las observaciones para subsanar la solicitud APC (mínimo 4 caracteres).',
                      );
                      return;
                    }
                    const ok = await onRunAction(
                      {
                        articleId: article.id,
                        action: 'director_apc_vobo',
                        approved: false,
                        disposition: 'DEVOLVER',
                        comments: reason,
                      },
                      'Solicitud APC devuelta para subsanación en Dirección',
                    );
                    if (ok) setApcDirectorComments('');
                  }}
                >
                  Devolver para subsanar
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  leftIcon={<XCircle aria-hidden="true" />}
                  disabled={busyAction}
                  onClick={async () => {
                    const reason = apcDirectorComments.trim();
                    if (reason.length < 4) {
                      toast.warning(
                        'Ingrese el motivo del rechazo definitivo en Dirección (mínimo 4 caracteres).',
                      );
                      return;
                    }
                    const ok = await onRunAction(
                      {
                        articleId: article.id,
                        action: 'director_apc_vobo',
                        approved: false,
                        disposition: 'RECHAZAR',
                        comments: reason,
                      },
                      'Solicitud APC rechazada definitivamente en Dirección',
                    );
                    if (ok) setApcDirectorComments('');
                  }}
                >
                  Rechazar definitivamente
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : null}

        {canVicerrectoriaAuth ? (
          <Card className="rounded-xl border border-warning/40 bg-warning-soft/30">
            <CardContent className="p-4 space-y-2.5">
              <h4 className="font-display text-sm font-semibold text-fg">
                4. Autorización de Pago Vicerrectoría (Dr. Luis Ortiz / Lizyany Coronado)
              </h4>
              <div className="space-y-1 min-w-0">
                <Label htmlFor="apc-vice-comments">
                  Observaciones de Vicerrectoría (obligatorio mín. 4 caracteres para
                  devolver o no autorizar)
                </Label>
                <Input
                  id="apc-vice-comments"
                  value={apcViceComments}
                  onChange={(e) => setApcViceComments(e.target.value)}
                  placeholder="Observaciones de autorización o motivo de devolución / no autorización..."
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  leftIcon={<CheckCircle2 aria-hidden="true" />}
                  loading={busyAction}
                  onClick={async () => {
                    const ok = await onRunAction(
                      {
                        articleId: article.id,
                        action: 'vicerrectoria_apc_authorize',
                        authorized: true,
                        comments:
                          apcViceComments.trim() || 'Pago autorizado para Tesorería.',
                      },
                      'Pago APC autorizado por Vicerrectoría',
                    );
                    if (ok) setApcViceComments('');
                  }}
                >
                  Autorizar Desembolso a Compras / Tesorería
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  leftIcon={<RotateCcw aria-hidden="true" />}
                  disabled={busyAction}
                  onClick={async () => {
                    const reason = apcViceComments.trim();
                    if (reason.length < 4) {
                      toast.warning(
                        'Ingrese el motivo para devolver la solicitud APC a subsanación (mínimo 4 caracteres).',
                      );
                      return;
                    }
                    const ok = await onRunAction(
                      {
                        articleId: article.id,
                        action: 'vicerrectoria_apc_authorize',
                        authorized: false,
                        disposition: 'DEVOLVER',
                        comments: reason,
                      },
                      'Solicitud APC devuelta para subsanación en Vicerrectoría',
                    );
                    if (ok) setApcViceComments('');
                  }}
                >
                  Devolver para subsanar
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  leftIcon={<XCircle aria-hidden="true" />}
                  disabled={busyAction}
                  onClick={async () => {
                    const reason = apcViceComments.trim();
                    if (reason.length < 4) {
                      toast.warning(
                        'Ingrese el motivo para rechazar definitivamente la autorización APC (mínimo 4 caracteres).',
                      );
                      return;
                    }
                    const ok = await onRunAction(
                      {
                        articleId: article.id,
                        action: 'vicerrectoria_apc_authorize',
                        authorized: false,
                        disposition: 'RECHAZAR',
                        comments: reason,
                      },
                      'Pago APC rechazado definitivamente en Vicerrectoría',
                    );
                    if (ok) setApcViceComments('');
                  }}
                >
                  Rechazar definitivamente
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : null}

        {canProjectsEdit ? (
          <Card className="rounded-xl border border-primary bg-surface">
            <CardContent className="p-4 space-y-3">
              <h4 className="font-display text-sm font-semibold text-fg">
                5. Cierre de Pago APC (Tesorería) y Sincronización Automática con Módulo
                /apc
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label required>Valor Pagado en Pesos (COP)</Label>
                  <Input
                    type="number"
                    value={apcPaidCOPInput}
                    onChange={(e) => setApcPaidCOPInput(e.target.value)}
                    placeholder="Ej: 11450000"
                    className="tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <Label>Retención COP</Label>
                  <Input
                    type="number"
                    value={apcWithholdingInput}
                    onChange={(e) => setApcWithholdingInput(e.target.value)}
                    className="tabular-nums"
                  />
                </div>
                <div className="sm:col-span-2 space-y-1">
                  <Label>Orden de Compra / Giro</Label>
                  <Input
                    value={apcOrderInput}
                    onChange={(e) => setApcOrderInput(e.target.value)}
                    placeholder="OC-2026-..."
                    className="font-mono"
                  />
                </div>
                <div className="sm:col-span-2 space-y-1">
                  <Label>Subir Soporte de Pago Enviado a la Revista</Label>
                  <Input
                    type="file"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        void onUploadSupport(
                          article.articleCode,
                          'payment_support',
                          f,
                          setApcVoucherFile,
                        );
                      }
                    }}
                    className="cursor-pointer file:mr-2.5 file:rounded-md file:border-0 file:bg-primary-soft file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-fg"
                  />
                  {apcVoucherFile ? (
                    <div className="text-xs text-primary font-semibold truncate">
                      Comprobante cargado: {apcVoucherFile.fileName}
                    </div>
                  ) : null}
                </div>
              </div>
              <Button
                type="button"
                variant="primary"
                size="sm"
                loading={busyAction || uploadingKind === 'payment_support'}
                disabled={Boolean(uploadingKind)}
                onClick={() => {
                  void onRunAction(
                    {
                      articleId: article.id,
                      action: 'projects_apc_mark_paid',
                      paidAmountCOP: apcPaidCOPInput,
                      withholdingCOP: apcWithholdingInput,
                      purchaseOrder: apcOrderInput,
                      paymentSupportUrl: apcVoucherFile?.url,
                      paymentSupportName: apcVoucherFile?.fileName,
                    },
                    'Pago APC registrado, sumado al costo del artículo y sincronizado con /apc',
                  );
                }}
              >
                Marcar PAGADO y Sincronizar con Módulo APC
              </Button>
            </CardContent>
          </Card>
        ) : null}
      </TabsContent>

      {/* SUB-TAB 5: SERVICIO 4 — VALIDACIÓN DE PUBLICACIÓN Y REPORTE METRI-K */}
      <TabsContent value="metrik" className="space-y-4">
        <Card className="rounded-xl border border-info/35 bg-info-soft/20">
          <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="text-xs text-fg min-w-0">
              <strong className="font-semibold">
                Validación Oficial en Vivo (Elsevier Scopus API):
              </strong>{' '}
              Consulte por el DOI o el EID para completar automáticamente ambos
              identificadores, confirmar indexación en Scopus y verificar citas/autores.
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              leftIcon={<SearchCheck aria-hidden="true" />}
              loading={verifyingScopus}
              onClick={() => void handleScopusVerify()}
              className="bg-surface shrink-0"
            >
              Verificar DOI / EID en Scopus
            </Button>
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label>Etapa del Artículo</Label>
            <Select value={repStageInput} onValueChange={setRepStageInput}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="EN_PREPARACION">En preparación</SelectItem>
                <SelectItem value="POSTULADO">Postulado (Corte Semestre 1)</SelectItem>
                <SelectItem value="ACEPTADO">Aceptado</SelectItem>
                <SelectItem value="PUBLICADO">Publicado</SelectItem>
                <SelectItem value="INDEXADO">
                  Indexado en Scopus / WoS (Corte Semestre 2)
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label>Estado de Validación Publicaciones</Label>
            <Select value={repStatusInput} onValueChange={setRepStatusInput}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="RECIBIDA">Recibida</SelectItem>
                <SelectItem value="OBSERVADA">Observada (Solicitar ajuste)</SelectItem>
                <SelectItem value="VALIDADA">Validada para Metri-K</SelectItem>
                <SelectItem value="REPORTADA_METRIK">
                  Reportada oficialmente a Metri-K
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label>DOI</Label>
            <Input
              value={repDoiInput}
              onChange={(e) => setRepDoiInput(e.target.value)}
              placeholder="10.xxxx/..."
              className="font-mono"
            />
          </div>

          <div className="space-y-1">
            <Label>EID Scopus</Label>
            <Input
              value={repEidInput}
              onChange={(e) => setRepEidInput(e.target.value)}
              placeholder="2-s2.0-..."
              className="font-mono"
            />
          </div>

          <div className="space-y-1">
            <Label>Volumen / Número</Label>
            <Input
              value={repVolInput}
              onChange={(e) => setRepVolInput(e.target.value)}
              placeholder="Ej: Vol. 18 (2)"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <Label>Repositorio Institucional Bonga</Label>
              <Button
                type="button"
                variant="link"
                size="sm"
                loading={searchingBonga}
                onClick={() => void handleBongaSearch()}
                className="h-auto p-0 text-xs"
              >
                Buscar en Bonga
              </Button>
            </div>
            <Input
              value={repBongaInput}
              onChange={(e) => setRepBongaInput(e.target.value)}
              placeholder="https://hdl.handle.net/20.500.12442/..."
              className="font-mono"
            />
          </div>
        </div>

        <div className="space-y-1">
          <Label>Observaciones de validación para Metri-K</Label>
          <Textarea
            rows={2}
            value={repObsInput}
            onChange={(e) => setRepObsInput(e.target.value)}
            placeholder="Observaciones de validación para Metri-K..."
          />
        </div>

        {(canPublicationsEdit || canProjectsEdit) ? (
          <div>
            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={busyAction}
              onClick={() => {
                void onRunAction(
                  {
                    articleId: article.id,
                    action: 'validate_publication_report',
                    articleStage: repStageInput,
                    status: repStatusInput,
                    doi: repDoiInput,
                    eidScopus: repEidInput,
                    volume: repVolInput,
                    bongaRepositoryUrl: repBongaInput,
                    observations: repObsInput,
                  },
                  'Estado de publicación actualizado para consolidado Metri-K',
                );
              }}
            >
              Guardar Validación de Producción Científica
            </Button>
          </div>
        ) : null}
      </TabsContent>

      {/* SUB-TAB 6: TEST DE 15 PREGUNTAS DENTRO DEL EXPEDIENTE */}
      {canSeeJournalEvaluator ? (
        <TabsContent value="revista">
          <JournalPredatoryChecker
            compact
            initialJournalName={article.journalName}
            initialPublisher={article.publisher}
            initialIssn={article.issn}
            initialQuartile={article.quartile}
            initialAnswers={article.predatoryCheck?.answers || {}}
            initialResponsibilityAccepted={
              article.predatoryCheck?.responsibilityAccepted || true
            }
            onSaveResult={async ({ answers, responsibilityAccepted }) => {
              await onRunAction(
                {
                  articleId: article.id,
                  action: 'save_predatory_check',
                  answers,
                  responsibilityAccepted,
                },
                'Evaluación de idoneidad de revista guardada en el expediente',
              );
            }}
          />
        </TabsContent>
      ) : null}

      {/* SUB-TAB 7: BITÁCORA INMUTABLE DE AUDITORÍA */}
      <TabsContent value="bitacora" className="space-y-2.5">
        {article.auditTrail.length === 0 ? (
          <EmptyState
            icon={<History aria-hidden="true" />}
            title="Sin eventos en bitácora"
            description="Los movimientos y decisiones sobre el expediente quedarán registrados aquí."
          />
        ) : (
          article.auditTrail.map((log) => (
            <Card
              key={log.id}
              className="rounded-lg border border-border bg-surface-muted/35"
            >
              <CardContent className="p-3 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-fg-muted">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <strong className="text-fg">{log.actorName}</strong>
                    <span>({log.actorRole})</span>
                    <Badge size="sm" tone="primary">
                      {log.service}
                    </Badge>
                  </div>
                  <span className="font-mono text-[11px] tabular-nums">
                    {new Date(log.at).toLocaleString('es-CO')}
                  </span>
                </div>
                <div className="text-xs sm:text-sm font-semibold text-fg">
                  {log.action}
                </div>
                {log.detail ? (
                  <div className="text-xs text-fg-muted">{log.detail}</div>
                ) : null}
              </CardContent>
            </Card>
          ))
        )}
      </TabsContent>
    </Tabs>
  );
}

/* ─── Subcomponente de Radicación Rápida en Metri-K UI ───────────────────── */

interface QuickCreateSheetContentProps {
  defaultFaculty: string;
  onCreated: (newArticle: ScientificArticle) => void;
  onReloadAll: () => void;
}

function QuickCreateSheetContent({
  defaultFaculty,
  onCreated,
  onReloadAll,
}: QuickCreateSheetContentProps) {
  const [createMode, setCreateMode] = useState<'express' | 'portal'>('express');
  const [submitting, setSubmitting] = useState(false);

  const [initialService, setInitialService] = useState<'SIMILITUD' | 'TRADUCCION' | 'APC'>(
    'SIMILITUD',
  );
  const [researcherQuery, setResearcherQuery] = useState('');
  const [searchingResearcher, setSearchingResearcher] = useState(false);
  const [researcherCandidates, setResearcherCandidates] = useState<
    Array<{
      id: string;
      docId: string;
      name: string;
      email: string;
      campus: 'Barranquilla' | 'Cúcuta';
      faculty: string;
      program: string;
      groupCode: string;
      groupName: string;
      mincienciasCategory: string;
    }>
  >([]);

  const [title, setTitle] = useState('');
  const [authorName, setAuthorName] = useState('');
  const [docId, setDocId] = useState('');
  const [authorEmail, setAuthorEmail] = useState('');
  const [campus, setCampus] = useState<'Barranquilla' | 'Cúcuta'>('Barranquilla');
  const [faculty, setFaculty] = useState<string>(
    defaultFaculty !== 'all' &&
      (CANONICAL_FACULTIES as readonly string[]).includes(defaultFaculty)
      ? defaultFaculty
      : CANONICAL_FACULTIES[0],
  );
  const [program, setProgram] = useState('');
  const [groupCode, setGroupCode] = useState('');
  const [groupName, setGroupName] = useState('');
  const [mincienciasCategory, setMincienciasCategory] = useState('');
  const [journalName, setJournalName] = useState('');
  const [publisher, setPublisher] = useState('');
  const [issn, setIssn] = useState('');
  const [quartile, setQuartile] = useState<QuartileType>('Q1');
  const [indexing, setIndexing] = useState<string>('Scopus');
  const [language, setLanguage] = useState<string>('Inglés');
  const [similarityPct, setSimilarityPct] = useState('');
  const [translationServiceType, setTranslationServiceType] =
    useState<string>('Traducción + Edición');
  const [wordCount, setWordCount] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [currency, setCurrency] = useState<string>('USD');
  const [manuscriptFile, setManuscriptFile] = useState<{
    url: string;
    fileName: string;
  } | null>(null);
  const [acceptanceFile, setAcceptanceFile] = useState<{
    url: string;
    fileName: string;
  } | null>(null);
  const [invoiceFile, setInvoiceFile] = useState<{
    url: string;
    fileName: string;
  } | null>(null);
  const [uploadingQuickFile, setUploadingQuickFile] = useState<string | null>(null);
  const [observations, setObservations] = useState('');

  const applyResearcherCandidate = (cand: {
    docId: string;
    name: string;
    email: string;
    campus: 'Barranquilla' | 'Cúcuta';
    faculty: string;
    program: string;
    groupCode?: string;
    groupName: string;
    mincienciasCategory?: string;
  }) => {
    setAuthorName(cand.name || '');
    setDocId(cand.docId || '');
    setAuthorEmail(cand.email || '');
    setCampus(cand.campus === 'Cúcuta' ? 'Cúcuta' : 'Barranquilla');
    if ((CANONICAL_FACULTIES as readonly string[]).includes(cand.faculty)) {
      setFaculty(cand.faculty);
    }
    if (cand.program) setProgram(cand.program);
    if (cand.groupCode) setGroupCode(cand.groupCode);
    if (cand.groupName) setGroupName(cand.groupName);
    if (cand.mincienciasCategory) setMincienciasCategory(cand.mincienciasCategory);
    setResearcherCandidates([]);
    toast.success(`Datos institucionales cargados: ${cand.name}`);
  };

  const handleQuickResearcherLookup = async () => {
    const q = researcherQuery.trim();
    if (!q) return;
    setSearchingResearcher(true);
    try {
      const res = await fetch(
        `/api/public/researcher-portal?search=${encodeURIComponent(q)}`,
      );
      const data = (await res.json()) as {
        error?: string;
        researcher?: {
          docId: string;
          name: string;
          email: string;
          campus: 'Barranquilla' | 'Cúcuta';
          faculty: string;
          program: string;
          groupCode: string;
          groupName: string;
          mincienciasCategory: string;
          foundInDb?: boolean;
        } | null;
        candidates?: Array<{
          id: string;
          docId: string;
          name: string;
          email: string;
          campus: 'Barranquilla' | 'Cúcuta';
          faculty: string;
          program: string;
          groupCode: string;
          groupName: string;
          mincienciasCategory: string;
        }>;
      };
      if (!res.ok) {
        toast.warning(data.error || 'No se encontraron coincidencias.');
        setResearcherCandidates([]);
        return;
      }
      if (data.researcher && data.researcher.name) {
        applyResearcherCandidate(data.researcher);
        return;
      }
      if (Array.isArray(data.candidates) && data.candidates.length > 0) {
        setResearcherCandidates(data.candidates);
        return;
      }
      toast.info('No se encontraron investigadores con ese criterio.');
    } catch {
      toast.error('Error al consultar el directorio de investigadores.');
    } finally {
      setSearchingResearcher(false);
    }
  };

  const handleQuickUpload = async (
    kind: string,
    file: File,
    setter: (v: { url: string; fileName: string }) => void,
  ) => {
    setUploadingQuickFile(kind);
    try {
      const fd = new FormData();
      fd.append('article_code', 'radicacion');
      fd.append('kind', kind);
      fd.append('file', file);
      const res = await fetch('/api/articles', { method: 'POST', body: fd });
      const data = (await res.json()) as ArticlesApiResponse;
      if (!res.ok || !data.url || !data.fileName) {
        toast.error(data.error || 'No se pudo cargar el soporte.');
        return;
      }
      setter({ url: data.url, fileName: data.fileName });
      toast.success(`Soporte adjunto: ${data.fileName}`);
    } catch {
      toast.error('Error de conexión al cargar el soporte.');
    } finally {
      setUploadingQuickFile(null);
    }
  };

  const handleExpressSubmit = async () => {
    if (!title.trim() || !authorName.trim()) {
      toast.warning(
        'El título del manuscrito y el nombre del investigador son obligatorios.',
      );
      return;
    }
    if (initialService === 'APC' && !journalName.trim()) {
      toast.warning('Indique la revista destino para radicar la solicitud de Pago APC.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/articles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_internal_article_request',
          initialService,
          title: title.trim(),
          authorName: authorName.trim(),
          docId: docId.trim(),
          authorEmail: authorEmail.trim(),
          campus,
          faculty,
          program: program.trim(),
          groupCode: groupCode.trim(),
          groupName: groupName.trim(),
          mincienciasCategory: mincienciasCategory.trim(),
          journalName: journalName.trim() || 'Por definir',
          publisher: publisher.trim(),
          issn: issn.trim(),
          quartile,
          indexing,
          language,
          similarityPct: similarityPct.trim(),
          translationServiceType,
          wordCount: wordCount.trim(),
          invoiceNumber: invoiceNumber.trim(),
          currency,
          manuscriptUrl: manuscriptFile?.url,
          manuscriptName: manuscriptFile?.fileName,
          acceptanceLetterUrl: acceptanceFile?.url,
          acceptanceLetterName: acceptanceFile?.fileName,
          invoiceFileUrl: invoiceFile?.url,
          invoiceFileName: invoiceFile?.fileName,
          observations: observations.trim(),
        }),
      });
      const data = (await res.json()) as ArticlesApiResponse;
      if (!res.ok || !data.article) {
        toast.error(data.error || 'No se pudo radicar el expediente.');
        return;
      }
      toast.success(`Expediente ${data.article.articleCode} radicado exitosamente.`);
      onCreated(data.article);
    } catch {
      toast.error('Error de conexión al radicar el expediente.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Tabs
      value={createMode}
      onValueChange={(v) => setCreateMode(v as 'express' | 'portal')}
      className="w-full min-w-0 space-y-4"
    >
      <MetrikScrollableTabsList>
        <TabsTrigger value="express" className="gap-1.5">
          <Plus className="size-3.5" aria-hidden="true" />
          <span>Radicación Rápida Interna</span>
        </TabsTrigger>
        <TabsTrigger value="portal" className="gap-1.5">
          <Users className="size-3.5" aria-hidden="true" />
          <span>Portal Asistido Completo</span>
        </TabsTrigger>
      </MetrikScrollableTabsList>

      <TabsContent value="express" className="space-y-4">
        <Alert tone="info">
          <AlertTitle>Creación inmediata de Expediente Único (ART-YYYY-XXXX)</AlertTitle>
          <AlertDescription>
            Seleccione el servicio inicial recibido del profesor (Similitud, Traducción
            ENAGO o Pago APC) y autocompletará su facultad, grupo y gestor asignado.
          </AlertDescription>
        </Alert>

        <div className="space-y-2">
          <div className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
            1. Servicio Inicial a Radicar
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {(
              [
                {
                  key: 'SIMILITUD',
                  label: 'Revisión de Similitud',
                  sub: 'Compilatio Magister+ (≤ 20%)',
                  Icon: FileSearch,
                },
                {
                  key: 'TRADUCCION',
                  label: 'Traducción / Estilo',
                  sub: 'Solicitud ENAGO',
                  Icon: Languages,
                },
                {
                  key: 'APC',
                  label: 'Solicitud Pago APC',
                  sub: 'Financiación Q1–Q4',
                  Icon: Receipt,
                },
              ] as const
            ).map((svc) => {
              const Icon = svc.Icon;
              const active = initialService === svc.key;
              return (
                <button
                  key={svc.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setInitialService(svc.key)}
                  className={cn(
                    'rounded-xl border p-3 text-left transition-colors duration-fast flex items-start gap-2.5',
                    active
                      ? 'border-primary bg-primary-soft/35'
                      : 'border-border bg-surface hover:bg-surface-muted/60',
                  )}
                >
                  <Icon
                    className={cn(
                      'size-4 shrink-0 mt-0.5',
                      active ? 'text-primary' : 'text-fg-muted',
                    )}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-semibold text-fg">
                      {svc.label}
                    </div>
                    <div className="text-[11px] text-fg-muted">{svc.sub}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-border bg-surface-muted/35 p-3.5 space-y-2.5">
          <div className="font-mono text-[11px] uppercase tracking-widest text-primary font-semibold">
            2. Buscar Investigador(a) por Nombre, Grupo, Cédula o Correo
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <Input
              value={researcherQuery}
              onChange={(e) => setResearcherQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleQuickResearcherLookup();
                }
              }}
              placeholder="Ej: Neida Albornoz, grupo de investigación, cédula o correo..."
              aria-label="Buscar investigador institucional"
              className="flex-1 min-w-0"
            />
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={searchingResearcher}
              leftIcon={<Search aria-hidden="true" />}
              onClick={() => void handleQuickResearcherLookup()}
              className="shrink-0"
            >
              Buscar docente
            </Button>
          </div>
          {researcherCandidates.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 max-h-48 overflow-y-auto">
              {researcherCandidates.map((cand) => (
                <button
                  key={`${cand.id}-${cand.docId}`}
                  type="button"
                  onClick={() => applyResearcherCandidate(cand)}
                  className="rounded-lg border border-border bg-surface hover:border-primary px-3 py-2 text-left transition-colors duration-fast space-y-0.5"
                >
                  <div className="text-xs font-semibold text-fg truncate">
                    {cand.name}
                  </div>
                  <div className="font-mono text-[11px] text-fg-muted truncate">
                    CC {cand.docId || '—'} · {cand.campus}
                  </div>
                  <div className="text-[11px] text-primary truncate">
                    {cand.groupName || cand.faculty}
                  </div>
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2 space-y-1">
            <Label htmlFor="qc-title" required>
              Título del Manuscrito
            </Label>
            <Input
              id="qc-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Título completo del artículo científico..."
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="qc-author" required>
              Investigador(a) Principal
            </Label>
            <Input
              id="qc-author"
              value={authorName}
              onChange={(e) => setAuthorName(e.target.value)}
              placeholder="Nombres y apellidos"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="qc-doc">Documento de Identidad (Cédula)</Label>
            <Input
              id="qc-doc"
              value={docId}
              onChange={(e) => setDocId(e.target.value)}
              placeholder="Ej: 72284..."
              className="font-mono"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="qc-email">Correo Institucional</Label>
            <Input
              id="qc-email"
              type="email"
              value={authorEmail}
              onChange={(e) => setAuthorEmail(e.target.value)}
              placeholder="investigador@unisimon.edu.co"
            />
          </div>

          <div className="space-y-1">
            <Label>Sede Institucional</Label>
            <Select
              value={campus}
              onValueChange={(v) => setCampus(v as 'Barranquilla' | 'Cúcuta')}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Barranquilla">Barranquilla</SelectItem>
                <SelectItem value="Cúcuta">Cúcuta</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label>Facultad Oficial</Label>
            <Select value={faculty} onValueChange={setFaculty}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CANONICAL_FACULTIES.map((f) => (
                  <SelectItem key={f} value={f}>
                    {f}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="qc-program">Programa Académico</Label>
            <Input
              id="qc-program"
              value={program}
              onChange={(e) => setProgram(e.target.value)}
              placeholder="Ej: Medicina, Ingeniería de Sistemas..."
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="qc-group">Grupo de Investigación</Label>
            <Input
              id="qc-group"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="Nombre del grupo USB"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="qc-journal">Revista Destino</Label>
            <Input
              id="qc-journal"
              value={journalName}
              onChange={(e) => setJournalName(e.target.value)}
              placeholder="Nombre de la revista científica"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="qc-issn">ISSN</Label>
            <Input
              id="qc-issn"
              value={issn}
              onChange={(e) => setIssn(e.target.value)}
              placeholder="Ej: 1872-8286"
              className="font-mono"
            />
          </div>

          <div className="space-y-1">
            <Label>Cuartil Estimado</Label>
            <Select
              value={quartile}
              onValueChange={(v) => setQuartile(v as QuartileType)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {QUARTILE_OPTIONS.map((q) => (
                  <SelectItem key={q} value={q}>
                    {q}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label>Base de Indexación</Label>
            <Select value={indexing} onValueChange={setIndexing}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Scopus">Scopus</SelectItem>
                <SelectItem value="WoS">WoS</SelectItem>
                <SelectItem value="Scopus y WoS">Scopus y WoS</SelectItem>
                <SelectItem value="Publindex">Publindex</SelectItem>
                <SelectItem value="Otra">Otra</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label>Idioma del Manuscrito</Label>
            <Select value={language} onValueChange={setLanguage}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Inglés">Inglés</SelectItem>
                <SelectItem value="Español">Español</SelectItem>
                <SelectItem value="Portugués">Portugués</SelectItem>
                <SelectItem value="Otro">Otro</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="qc-sim">
              % Similitud Compilatio (Opcional si ya fue evaluado)
            </Label>
            <Input
              id="qc-sim"
              type="number"
              min={0}
              max={100}
              step="0.1"
              value={similarityPct}
              onChange={(e) => setSimilarityPct(e.target.value)}
              placeholder="Dejar vacío si queda pendiente de revisión"
              className="tabular-nums"
            />
          </div>

          {initialService === 'TRADUCCION' ? (
            <>
              <div className="space-y-1">
                <Label>Modalidad ENAGO</Label>
                <Select
                  value={translationServiceType}
                  onValueChange={setTranslationServiceType}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Traducción + Edición">
                      Traducción + Edición
                    </SelectItem>
                    <SelectItem value="Corrección de estilo">
                      Corrección de estilo
                    </SelectItem>
                    <SelectItem value="Edición sustantiva">
                      Edición sustantiva
                    </SelectItem>
                    <SelectItem value="Servicios varios">Servicios varios</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="qc-words">N.º de Palabras Estimadas (Opcional)</Label>
                <Input
                  id="qc-words"
                  type="number"
                  value={wordCount}
                  onChange={(e) => setWordCount(e.target.value)}
                  placeholder="Ej: 6200"
                  className="tabular-nums"
                />
              </div>
            </>
          ) : null}

          {initialService === 'APC' ? (
            <>
              <div className="space-y-1">
                <Label htmlFor="qc-publisher">Editorial / Beneficiario APC</Label>
                <Input
                  id="qc-publisher"
                  value={publisher}
                  onChange={(e) => setPublisher(e.target.value)}
                  placeholder="Ej: Elsevier, Springer Nature, MDPI..."
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="qc-inv">N.º Factura / Invoice (Opcional)</Label>
                <Input
                  id="qc-inv"
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                  placeholder="Ej: INV-2026-..."
                  className="font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label>Divisa de la Revista</Label>
                <Select value={currency} onValueChange={setCurrency}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="USD">USD</SelectItem>
                    <SelectItem value="EUR">EUR</SelectItem>
                    <SelectItem value="GBP">GBP</SelectItem>
                    <SelectItem value="CHF">CHF</SelectItem>
                    <SelectItem value="COP">COP</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="qc-acc-file">Carta de Aceptación PDF (Opcional)</Label>
                <Input
                  id="qc-acc-file"
                  type="file"
                  accept=".pdf,.doc,.docx"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      void handleQuickUpload('acceptance_letter', f, setAcceptanceFile);
                    }
                  }}
                  className="cursor-pointer file:mr-2.5 file:rounded-md file:border-0 file:bg-primary-soft file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-fg"
                />
                {acceptanceFile ? (
                  <div className="text-xs text-primary font-semibold truncate">
                    Cargado: {acceptanceFile.fileName}
                  </div>
                ) : null}
              </div>
              <div className="sm:col-span-2 space-y-1">
                <Label htmlFor="qc-inv-file">Factura / Invoice APC PDF (Opcional)</Label>
                <Input
                  id="qc-inv-file"
                  type="file"
                  accept=".pdf,.doc,.docx"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleQuickUpload('apc_invoice', f, setInvoiceFile);
                  }}
                  className="cursor-pointer file:mr-2.5 file:rounded-md file:border-0 file:bg-primary-soft file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-fg"
                />
                {invoiceFile ? (
                  <div className="text-xs text-primary font-semibold truncate">
                    Cargado: {invoiceFile.fileName}
                  </div>
                ) : null}
              </div>
            </>
          ) : (
            <div className="space-y-1">
              <Label htmlFor="qc-ms-file">
                Adjuntar Manuscrito Word / PDF (Opcional)
              </Label>
              <Input
                id="qc-ms-file"
                type="file"
                accept=".doc,.docx,.pdf"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleQuickUpload('manuscript', f, setManuscriptFile);
                }}
                className="cursor-pointer file:mr-2.5 file:rounded-md file:border-0 file:bg-primary-soft file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-fg"
              />
              {manuscriptFile ? (
                <div className="text-xs text-primary font-semibold truncate">
                  Cargado: {manuscriptFile.fileName}
                </div>
              ) : null}
            </div>
          )}

          <div className="sm:col-span-2 space-y-1">
            <Label htmlFor="qc-obs">Notas u Observaciones Iniciales</Label>
            <Textarea
              id="qc-obs"
              rows={2}
              value={observations}
              onChange={(e) => setObservations(e.target.value)}
              placeholder="Notas iniciales de recepción en ventanilla..."
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="primary"
            size="sm"
            leftIcon={<Plus aria-hidden="true" />}
            loading={submitting || Boolean(uploadingQuickFile)}
            disabled={Boolean(uploadingQuickFile)}
            onClick={() => void handleExpressSubmit()}
          >
            Crear y Abrir Expediente
          </Button>
        </div>
      </TabsContent>

      <TabsContent value="portal" className="space-y-3">
        <div className="flex justify-end">
          <Button
            type="button"
            variant="outline"
            size="sm"
            leftIcon={<RefreshCw aria-hidden="true" />}
            onClick={onReloadAll}
          >
            Sincronizar Expedientes Radicados
          </Button>
        </div>
        <ResearcherPortalWorkspace />
      </TabsContent>
    </Tabs>
  );
}

/* ─── Página Principal de Artículos y Ventanilla Editorial ───────────────── */

export default function ArticulosTraceabilityPage() {
  const router = useRouter();
  const { profile, loading: authLoading, hasAccess } = useAuth();
  const role = profile?.role || 'asistente';
  const myEmail = (profile?.email || '').toLowerCase().trim();

  const [articles, setArticles] = useState<ScientificArticle[]>([]);
  const [dossiers360, setDossiers360] = useState<ArticleLifecycleDossier[]>([]);
  const [researchersCount, setResearchersCount] = useState(334);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [exportingExcel, setExportingExcel] = useState(false);

  const [shouldRedirectVerificador] = useState<boolean>(
    () => readInitialUrlParam<string>('tab', '') === 'verificador',
  );

  // Redirección limpia de enlaces heredados (?tab=verificador -> /verificar-revista)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (shouldRedirectVerificador || params.get('tab') === 'verificador') {
      router.replace('/verificar-revista');
    }
  }, [router, shouldRedirectVerificador]);

  // Parámetros iniciales desde URL sin useEffect en cascada
  const [selectedYears, setSelectedYears] = useState<string[]>(() =>
    parseInitialVigenciaYears('year'),
  );
  const [urlQuery] = useState<string>(() => readInitialUrlParam('q', ''));
  const [userTab, setUserTab] = useState<MainTab | null>(() => {
    const initialQ = readInitialUrlParam('q', '');
    if (initialQ) return 'historico';
    const rawTab = readInitialUrlParam<string>('tab', '');
    if (rawTab && (ALLOWED_TABS as readonly string[]).includes(rawTab)) {
      return rawTab as MainTab;
    }
    return null;
  });

  const [onlyMyAssignedOverride, setOnlyMyAssignedOverride] = useState<boolean | null>(
    null,
  );
  const [facultyFilterOverride, setFacultyFilterOverride] = useState<string | null>(
    () => {
      const initialFac = readInitialUrlParam('fac', '');
      return initialFac ? initialFac : null;
    },
  );
  const [stageFilter, setStageFilter] = useState<string>(() =>
    readInitialUrlParam('stage', 'all'),
  );
  const [campusFilter, setCampusFilter] = useState('all');
  const [quartileFilter, setQuartileFilter] = useState('all');
  const [serviceFilter, setServiceFilter] = useState('all');
  const [cutoffFilter, setCutoffFilter] = useState('all');

  // Sheets y diálogos
  const [selectedArticleId, setSelectedArticleId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('ficha');
  const [showQuickCreate, setShowQuickCreate] = useState(false);

  const [rejectionTarget, setRejectionTarget] = useState<RejectionDialogState | null>(
    null,
  );
  const [rejectionReason, setRejectionReason] = useState('');

  const [busyAction, setBusyAction] = useState(false);
  const [uploadingKind, setUploadingKind] = useState<string | null>(null);

  // Permisos RBAC institucionales (100% preservados)
  const myAssignment = useMemo(
    () =>
      OFFICIAL_FACULTY_ASSIGNMENTS.find(
        (f) => f.professionalEmail.toLowerCase() === myEmail,
      ) || null,
    [myEmail],
  );

  const canSeeConsolidadoMetrik =
    role === 'admin' ||
    role === 'coord_proyectos' ||
    role === 'directora_metrik' ||
    hasAccess('mentorias') ||
    Boolean(myAssignment);
  const canSeeJournalEvaluator = true;
  const canPublicationsEdit = [
    'admin',
    'coord_proyectos',
    'gestor_mentoria',
    'editor_libros',
    'editor_revista',
    'admin_ojs',
    'asistente',
  ].includes(role);
  const canProjectsEdit = ['admin', 'coord_proyectos'].includes(role);
  const canSeeMoney = canViewProfessorFinancialInvestment(profile?.role);
  const isUnitLockedGestor = isUnitLockedOperationalRole(profile?.role);
  const unitLockedFaculty =
    isUnitLockedGestor && profile?.canonical_faculty
      ? normalizeCanonicalFaculty(profile.canonical_faculty)
      : null;
  const canDirectorApprove = role === 'admin' || role === 'director';
  const canVicerrectoriaAuth =
    role === 'admin' || role === 'vicerrector' || role === 'gestor_firmas';

  // Estado derivado limpio para evitar setState síncrono en useEffect
  const resolvedTab: MainTab = useMemo(() => {
    const candidate =
      userTab ?? (role === 'gestor_firmas' ? 'aprobaciones' : 'historico');
    if (candidate === 'metrik' && !canSeeConsolidadoMetrik) return 'historico';
    return candidate;
  }, [userTab, role, canSeeConsolidadoMetrik]);

  const onlyMyAssigned =
    onlyMyAssignedOverride !== null
      ? onlyMyAssignedOverride
      : Boolean((role === 'editor_revista' || role === 'editor_libros') && myAssignment);

  const facultyFilter = unitLockedFaculty
    ? unitLockedFaculty
    : facultyFilterOverride !== null
      ? facultyFilterOverride
      : (role === 'editor_revista' || role === 'editor_libros') &&
          profile?.canonical_faculty
        ? profile.canonical_faculty
        : 'all';

  // Sincronización con URL (?tab=...&year=...&fac=...&stage=...)
  useEffect(() => {
    if (authLoading || role === 'investigador' || shouldRedirectVerificador) return;
    if (
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('tab') === 'verificador'
    ) {
      return;
    }
    syncParamsToUrl(
      {
        tab: resolvedTab,
        year: serializeVigenciaYears(selectedYears, 'ALL'),
        fac: facultyFilter,
        stage: stageFilter,
      },
      {
        tab: 'historico',
        year: 'ALL',
        fac: 'all',
        stage: 'all',
      },
    );
  }, [
    role,
    shouldRedirectVerificador,
    resolvedTab,
    selectedYears,
    facultyFilter,
    stageFilter,
    authLoading,
  ]);

  const loadArticles = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch('/api/articles');
      const data = (await res.json()) as ArticlesApiResponse;
      if (res.ok) {
        setArticles(data.articles || []);
        setDossiers360(data.dossiers360 || []);
        if (data.researchersCount) setResearchersCount(data.researchersCount);
      } else {
        setLoadError(data.error || 'No fue posible consultar los expedientes.');
      }
    } catch {
      setLoadError('Error de red al cargar los expedientes de artículos.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (role === 'investigador') return;
    let active = true;
    fetch('/api/articles')
      .then(async (res) => {
        const data = (await res.json()) as ArticlesApiResponse;
        if (!active) return;
        if (res.ok) {
          setArticles(data.articles || []);
          setDossiers360(data.dossiers360 || []);
          if (data.researchersCount) setResearchersCount(data.researchersCount);
          setLoadError(null);
        } else {
          setLoadError(data.error || 'No fue posible consultar los expedientes.');
        }
      })
      .catch(() => {
        if (active) {
          setLoadError('Error de red al cargar los expedientes de artículos.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [role]);

  const selectedArticle = useMemo(
    () => articles.find((a) => a.id === selectedArticleId) || null,
    [articles, selectedArticleId],
  );

  const openArticleDrawer = useCallback(
    (articleId: string, initialTab: DrawerTab = 'ficha') => {
      setSelectedArticleId(articleId);
      setDrawerTab(initialTab);
    },
    [],
  );

  const scopedArticles = useMemo(
    () =>
      isUnitLockedGestor && unitLockedFaculty
        ? articles.filter(
            (a) =>
              (Boolean(a.faculty) &&
                normalizeCanonicalFaculty(a.faculty) === unitLockedFaculty) ||
              (Boolean(myEmail) &&
                a.assignedProfessionalEmail?.toLowerCase() === myEmail),
          )
        : articles,
    [articles, isUnitLockedGestor, unitLockedFaculty, myEmail],
  );

  const scopedDossiers360 = useMemo(
    () =>
      isUnitLockedGestor && unitLockedFaculty
        ? dossiers360.filter(
            (d) =>
              Boolean(d.faculty) &&
              normalizeCanonicalFaculty(d.faculty || '') === unitLockedFaculty,
          )
        : dossiers360,
    [dossiers360, isUnitLockedGestor, unitLockedFaculty],
  );

  // Chips de la barra fija multi-año VIGENCIA adaptados al universo de la pestaña activa
  const vigenciaItems = useMemo(() => {
    const counts = new Map<number, number>();
    if (resolvedTab === 'historico') {
      for (const d of scopedDossiers360) {
        const yr = Number(d.year);
        if (Number.isFinite(yr) && yr > 0) {
          counts.set(Math.trunc(yr), (counts.get(Math.trunc(yr)) ?? 0) + 1);
        }
      }
      return buildVigenciaItemsFromCounts(counts, scopedDossiers360.length, {
        alwaysIncludeYears: ALWAYS_INCLUDE_VIGENCIA_YEARS,
      });
    }

    for (const a of scopedArticles) {
      const yr = getArticleVigenciaYear(a);
      if (Number.isFinite(yr) && yr > 0) {
        counts.set(Math.trunc(yr), (counts.get(Math.trunc(yr)) ?? 0) + 1);
      }
    }
    return buildVigenciaItemsFromCounts(counts, scopedArticles.length, {
      alwaysIncludeYears: ALWAYS_INCLUDE_VIGENCIA_YEARS,
    });
  }, [resolvedTab, scopedDossiers360, scopedArticles]);

  // Universo operativo filtrado por vigencia multi-año seleccionada
  const articlesByVigencia = useMemo(
    () =>
      selectedYears.length === 0
        ? scopedArticles
        : scopedArticles.filter((a) =>
            matchesVigenciaYear(getArticleVigenciaYear(a), selectedYears),
          ),
    [scopedArticles, selectedYears],
  );

  const dossiersByVigenciaCount = useMemo(() => {
    if (selectedYears.length === 0) return scopedDossiers360.length;
    let count = 0;
    for (const d of scopedDossiers360) {
      if (matchesVigenciaYear(d.year, selectedYears)) count += 1;
    }
    return count;
  }, [scopedDossiers360, selectedYears]);

  // Cola de Firmas y Avales pendientes
  const approvalQueue = useMemo<ApprovalQueueItem[]>(() => {
    const items: ApprovalQueueItem[] = [];
    for (const a of articlesByVigencia) {
      if (a.translationService?.status === 'PENDIENTE_VOBO_DIRECCION') {
        items.push({
          id: `${a.id}-TRADUCCION_DIRECCION`,
          article: a,
          kind: 'TRADUCCION_DIRECCION',
          label: canSeeMoney
            ? `Cotización ENAGO ${a.translationService.inquiryCode || ''} (${usd(a.translationService.quotedAmountUSD || 0)})`
            : `Cotización ENAGO ${a.translationService.inquiryCode || ''}`.trim(),
          responsible: 'Dirección de Investigación (Dra. Nataly Galán)',
        });
      }
      if (a.apcService?.status === 'EN_REVISION_PROYECTOS') {
        items.push({
          id: `${a.id}-APC_PROYECTOS`,
          article: a,
          kind: 'APC_PROYECTOS',
          label:
            canSeeMoney && a.apcService.invoiceAmountOriginal
              ? `Verificación Bancaria APC (${a.apcService.invoiceAmountOriginal} ${a.apcService.currency || ''})`
              : 'Verificación Bancaria APC',
          responsible: 'Coordinación de Proyectos (Fernando Peñaranda)',
        });
      }
      if (a.apcService?.status === 'PENDIENTE_VOBO_DIRECCION') {
        items.push({
          id: `${a.id}-APC_DIRECCION`,
          article: a,
          kind: 'APC_DIRECCION',
          label:
            canSeeMoney && a.apcService.invoiceAmountOriginal
              ? `Visto Bueno APC (${a.apcService.invoiceAmountOriginal} ${a.apcService.currency || ''})`
              : 'Visto Bueno APC',
          responsible: 'Dirección de Investigación (Dra. Nataly Galán)',
        });
      }
      if (a.apcService?.status === 'PENDIENTE_AUTORIZACION_VICERRECTORIA') {
        items.push({
          id: `${a.id}-APC_VICERRECTORIA`,
          article: a,
          kind: 'APC_VICERRECTORIA',
          label: `Autorización Final Pago APC (${a.journalName})`,
          responsible:
            'Vicerrectoría de Investigación (Dr. Luis Ortiz / Lizyany Coronado)',
        });
      }
      if (a.apcService?.status === 'EN_GESTION_PAGO_TESORERIA') {
        items.push({
          id: `${a.id}-APC_TESORERIA`,
          article: a,
          kind: 'APC_TESORERIA',
          label: 'Cargar Soporte Desembolso APC (Compras/Tesorería)',
          responsible: 'Coordinación de Proyectos (Fernando Peñaranda)',
        });
      }
    }
    return items;
  }, [articlesByVigencia, canSeeMoney]);

  // Expedientes filtrados
  const filteredExpedientes = useMemo(() => {
    const facFilterClean = normSearch(facultyFilter).replace(/^facultad de /, '');

    return articlesByVigencia.filter((a) => {
      if (
        onlyMyAssigned &&
        myEmail &&
        a.assignedProfessionalEmail.toLowerCase() !== myEmail
      ) {
        return false;
      }
      if (
        facultyFilter !== 'all' &&
        normSearch(a.faculty).replace(/^facultad de /, '') !== facFilterClean
      ) {
        return false;
      }
      if (campusFilter !== 'all' && a.campus !== campusFilter) return false;
      if (quartileFilter !== 'all' && a.quartile !== quartileFilter) return false;
      if (cutoffFilter !== 'all' && a.semesterCutoff !== cutoffFilter) return false;

      if (stageFilter !== 'all') {
        const stg = a.publicationReport?.articleStage || 'EN_PREPARACION';
        if (stageFilter === 'ACCEPTED_PLUS') {
          if (!['ACEPTADO', 'PUBLICADO', 'INDEXADO'].includes(stg)) return false;
        } else if (stg !== stageFilter) {
          return false;
        }
      }

      if (serviceFilter === 'similitud' && !a.similarityService?.active) return false;
      if (serviceFilter === 'traduccion' && !a.translationService?.active) return false;
      if (serviceFilter === 'apc' && !a.apcService?.active) return false;
      if (serviceFilter === 'reporte' && !a.publicationReport?.active) return false;
      if (
        serviceFilter === 'organico' &&
        (a.translationService?.active ||
          a.apcService?.active ||
          a.translationCostUSD > 0 ||
          a.apcCostCOP > 0)
      ) {
        return false;
      }

      return true;
    });
  }, [
    articlesByVigencia,
    onlyMyAssigned,
    myEmail,
    facultyFilter,
    campusFilter,
    quartileFilter,
    cutoffFilter,
    stageFilter,
    serviceFilter,
  ]);

  // Cálculo combinado en una sola pasada (js-combine-iterations)
  const { stats, serviceSegments, quartileRows, facultyRows } = useMemo(() => {
    let simActive = 0;
    let simApproved = 0;
    let transActive = 0;
    let apcActive = 0;
    let publishedOrIndexed = 0;
    let organicZeroCost = 0;
    let totalUSD = 0;
    let totalCOP = 0;
    let studentCoauthored = 0;
    let q1q2 = 0;

    const qCounts = new Map<QuartileType, { count: number; copSum: number }>();
    for (const q of QUARTILE_OPTIONS) qCounts.set(q, { count: 0, copSum: 0 });

    for (const a of filteredExpedientes) {
      if (a.similarityService?.active) simActive += 1;
      if (a.similarityService?.status === 'APROBADO') simApproved += 1;
      if (a.translationService?.active) transActive += 1;
      if (a.apcService?.active) apcActive += 1;
      if (
        ['ACEPTADO', 'PUBLICADO', 'INDEXADO'].includes(
          a.publicationReport?.articleStage || '',
        )
      ) {
        publishedOrIndexed += 1;
      }
      if (
        !a.translationService?.active &&
        !a.apcService?.active &&
        a.translationCostUSD === 0 &&
        a.apcCostCOP === 0
      ) {
        organicZeroCost += 1;
      }
      totalUSD += a.translationCostUSD || 0;
      totalCOP += a.apcCostCOP || 0;
      if (a.hasStudentCoauthors) studentCoauthored += 1;
      if (a.quartile === 'Q1' || a.quartile === 'Q2') q1q2 += 1;

      const qKey: QuartileType = QUARTILE_OPTIONS.includes(a.quartile)
        ? a.quartile
        : 'S/C';
      const prevQ = qCounts.get(qKey)!;
      prevQ.count += 1;
      prevQ.copSum += a.apcCostCOP || 0;
    }

    const total = filteredExpedientes.length;

    // Distribución por facultad sobre universo base (para cross-filter vivo)
    const facMap = new Map<
      string,
      { count: number; q1q2Count: number; publishedCount: number }
    >();
    for (const f of CANONICAL_FACULTIES) {
      facMap.set(f, { count: 0, q1q2Count: 0, publishedCount: 0 });
    }
    for (const a of articlesByVigencia) {
      const canon = normalizeCanonicalFaculty(a.faculty);
      const entry = facMap.get(canon) ?? {
        count: 0,
        q1q2Count: 0,
        publishedCount: 0,
      };
      entry.count += 1;
      if (a.quartile === 'Q1' || a.quartile === 'Q2') entry.q1q2Count += 1;
      if (
        ['ACEPTADO', 'PUBLICADO', 'INDEXADO'].includes(
          a.publicationReport?.articleStage || '',
        )
      ) {
        entry.publishedCount += 1;
      }
      facMap.set(canon, entry);
    }

    const totalAll = Math.max(1, articlesByVigencia.length);
    const builtFacultyRows: MetrikCrossFilterRow[] = Array.from(facMap.entries())
      .filter(([, v]) => v.count > 0 || CANONICAL_FACULTIES.length <= 6)
      .sort((a, b) => b[1].count - a[1].count)
      .map(([facName, v]) => ({
        id: facName,
        label: facName,
        primaryMetric: `${v.count}`,
        secondaryLeft: `${v.q1q2Count} en Q1/Q2`,
        secondaryRight: `${v.publishedCount} acept./index.`,
        sharePct: (v.count / totalAll) * 100,
        tone: 'primary',
      }));

    const denomFiltered = Math.max(1, total);
    const builtQuartileRows: MetrikCrossFilterRow[] = QUARTILE_OPTIONS.map((q) => {
      const item = qCounts.get(q)!;
      return {
        id: q,
        label: q === 'S/C' ? 'Sin cuartil (S/C)' : `Cuartil ${q}`,
        primaryMetric: `${item.count}`,
        secondaryLeft: `${((item.count / denomFiltered) * 100).toFixed(0)}% del corte`,
        secondaryRight: canSeeMoney
          ? item.copSum > 0
            ? cop(item.copSum)
            : '$0 APC'
          : `${item.count} art.`,
        sharePct: (item.count / denomFiltered) * 100,
        tone:
          q === 'Q1'
            ? 'success'
            : q === 'Q2'
              ? 'info'
              : q === 'Q3'
                ? 'warning'
                : 'neutral',
      };
    });

    const builtSegments: MetrikSegmentItem[] = [
      {
        id: 'sim',
        label: 'Con Similitud',
        value: simActive,
        tone: 'info',
        detail: `${simActive}`,
      },
      {
        id: 'trad',
        label: 'Con Traducción ENAGO',
        value: transActive,
        tone: 'primary',
        detail: `${transActive}`,
      },
      {
        id: 'apc',
        label: 'Con Apoyo APC',
        value: apcActive,
        tone: 'success',
        detail: `${apcActive}`,
      },
      {
        id: 'org',
        label: canSeeMoney ? 'Orgánicos ($0 inversión)' : 'Sin apoyo ENAGO / APC',
        value: organicZeroCost,
        tone: 'neutral',
        detail: `${organicZeroCost}`,
      },
    ];

    return {
      stats: {
        total,
        simActive,
        simApproved,
        transActive,
        apcActive,
        publishedOrIndexed,
        organicZeroCost,
        totalUSD,
        totalCOP,
        studentCoauthored,
        q1q2,
      },
      serviceSegments: builtSegments,
      quartileRows: builtQuartileRows,
      facultyRows: builtFacultyRows,
    };
  }, [filteredExpedientes, articlesByVigencia, canSeeMoney]);

  // Consolidado Metri-K por Facultad y Sede Oficial
  const consolidadoFacultyRows = useMemo<FacultyConsolidadoRow[]>(() => {
    const facFilterClean = normSearch(facultyFilter).replace(/^facultad de /, '');

    return OFFICIAL_FACULTY_ASSIGNMENTS.filter((fa) => {
      if (campusFilter !== 'all' && fa.campus !== campusFilter) return false;
      if (facultyFilter !== 'all') {
        if (fa.key === 'cucuta') return campusFilter === 'Cúcuta';
        return (
          normSearch(fa.canonicalFaculty).replace(/^facultad de /, '') ===
          facFilterClean
        );
      }
      return true;
    }).map((fa) => {
      const subset = articlesByVigencia.filter((a) => {
        if (cutoffFilter !== 'all' && a.semesterCutoff !== cutoffFilter) return false;
        return fa.key === 'cucuta'
          ? a.campus === 'Cúcuta'
          : a.campus === 'Barranquilla' &&
              normSearch(a.faculty).replace(/^facultad de /, '') ===
                normSearch(fa.canonicalFaculty).replace(/^facultad de /, '');
      });

      let postulados = 0;
      let pubIdx = 0;
      let est = 0;
      let sumUsd = 0;
      let sumCop = 0;

      for (const a of subset) {
        const stg = a.publicationReport?.articleStage || '';
        if (stg === 'POSTULADO') postulados += 1;
        if (['ACEPTADO', 'PUBLICADO', 'INDEXADO'].includes(stg)) pubIdx += 1;
        if (a.hasStudentCoauthors) est += 1;
        sumUsd += a.translationCostUSD || 0;
        sumCop += a.apcCostCOP || 0;
      }

      return {
        key: fa.key,
        canonicalFaculty: fa.canonicalFaculty,
        campus: fa.campus,
        professionalName: fa.professionalName,
        professionalEmail: fa.professionalEmail,
        totalArticulos: subset.length,
        postulados,
        aceptadosIndexados: pubIdx,
        coautoriaEstudiantes: est,
        traduccionUsd: sumUsd,
        apcCop: sumCop,
      };
    });
  }, [articlesByVigencia, campusFilter, facultyFilter, cutoffFilter]);

  const handleResetFilters = useCallback(() => {
    setSelectedYears([]);
    setFacultyFilterOverride(isUnitLockedGestor ? null : 'all');
    setCampusFilter('all');
    setStageFilter('all');
    setServiceFilter('all');
    setQuartileFilter('all');
    setCutoffFilter('all');
    setOnlyMyAssignedOverride(false);
  }, [isUnitLockedGestor]);

  const hasActiveFilters =
    selectedYears.length > 0 ||
    (!isUnitLockedGestor && facultyFilter !== 'all') ||
    campusFilter !== 'all' ||
    stageFilter !== 'all' ||
    serviceFilter !== 'all' ||
    quartileFilter !== 'all' ||
    cutoffFilter !== 'all' ||
    (!isUnitLockedGestor && onlyMyAssigned);

  // Exportación bajo demanda de Excel 40 columnas (bundle-conditional)
  const handleExportMetrikExcel = useCallback(async () => {
    setExportingExcel(true);
    try {
      const { exportMetrikArticlesExcel } = await import('@/lib/metrikExcelExporter');
      exportMetrikArticlesExcel({
        articles: filteredExpedientes,
        facultyFilter: facultyFilter === 'all' ? 'Todas' : facultyFilter,
        campusFilter: campusFilter === 'all' ? 'Todas' : campusFilter,
        includeFinancials: canSeeMoney,
        cutoffFilter:
          cutoffFilter === 'all'
            ? selectedYears.length > 0
              ? `Vigencia ${formatVigenciaSelectionLabel(selectedYears)}`
              : 'Todos'
            : cutoffFilter,
      });
      toast.success('Matriz oficial Metri-K (40 columnas) descargada.');
    } catch {
      toast.error('No fue posible generar el archivo Excel Metri-K.');
    } finally {
      setExportingExcel(false);
    }
  }, [filteredExpedientes, facultyFilter, campusFilter, cutoffFilter, selectedYears, canSeeMoney]);

  const uploadInternalSupport = useCallback(
    async (
      articleCode: string,
      kind: string,
      file: File,
      setter: (v: { url: string; fileName: string }) => void,
    ) => {
      setUploadingKind(kind);
      try {
        const fd = new FormData();
        fd.append('article_code', articleCode);
        fd.append('kind', kind);
        fd.append('file', file);
        const res = await fetch('/api/articles', { method: 'POST', body: fd });
        const data = (await res.json()) as ArticlesApiResponse;
        if (!res.ok || !data.url || !data.fileName) {
          toast.error(data.error || 'Error subiendo soporte al expediente.');
          return;
        }
        setter({ url: data.url, fileName: data.fileName });
        toast.success(`Soporte cargado: ${data.fileName}`);
      } catch {
        toast.error('Error de conexión al cargar el soporte.');
      } finally {
        setUploadingKind(null);
      }
    },
    [],
  );

  const runArticleAction = useCallback(
    async (payload: Record<string, unknown>, successMessage: string) => {
      setBusyAction(true);
      try {
        const res = await fetch('/api/articles', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as ArticlesApiResponse;
        if (!res.ok || !data.article) {
          toast.error(data.error || 'No se pudo ejecutar la acción.');
          return false;
        }
        const updatedArticle = data.article;
        setArticles((prev) =>
          prev.map((a) => (a.id === updatedArticle.id ? updatedArticle : a)),
        );
        toast.success(successMessage);
        return true;
      } catch {
        toast.error('Error de red al procesar la acción sobre el expediente.');
        return false;
      } finally {
        setBusyAction(false);
      }
    },
    [],
  );

  const handleConfirmRejection = async (disposition: 'DEVOLVER' | 'RECHAZAR') => {
    if (!rejectionTarget) return;
    const reason = rejectionReason.trim();
    if (reason.length < 4) {
      toast.warning(
        'Ingrese la observación técnica o motivo de la decisión (mínimo 4 caracteres).',
      );
      return;
    }

    let ok = false;
    if (rejectionTarget.kind === 'TRADUCCION_DIRECCION') {
      ok = await runArticleAction(
        {
          articleId: rejectionTarget.articleId,
          action: 'director_translation_vobo',
          approved: false,
          disposition,
          comments: reason,
        },
        disposition === 'DEVOLVER'
          ? 'Solicitud de traducción ENAGO devuelta para subsanación'
          : 'Cotización ENAGO rechazada definitivamente en Dirección',
      );
    } else if (rejectionTarget.kind === 'APC_PROYECTOS') {
      ok = await runArticleAction(
        {
          articleId: rejectionTarget.articleId,
          action: 'apc_projects_review',
          bankVerified: false,
          disposition,
          comments: reason,
        },
        disposition === 'DEVOLVER'
          ? 'Solicitud APC devuelta por observación en factura / banco'
          : 'Solicitud APC rechazada en revisión de Proyectos',
      );
    } else if (rejectionTarget.kind === 'APC_DIRECCION') {
      ok = await runArticleAction(
        {
          articleId: rejectionTarget.articleId,
          action: 'director_apc_vobo',
          approved: false,
          disposition,
          comments: reason,
        },
        disposition === 'DEVOLVER'
          ? 'Solicitud APC devuelta para subsanación en Dirección'
          : 'Solicitud APC rechazada definitivamente en Dirección',
      );
    } else if (rejectionTarget.kind === 'APC_VICERRECTORIA') {
      ok = await runArticleAction(
        {
          articleId: rejectionTarget.articleId,
          action: 'vicerrectoria_apc_authorize',
          authorized: false,
          disposition,
          comments: reason,
        },
        disposition === 'DEVOLVER'
          ? 'Solicitud APC devuelta para subsanación en Vicerrectoría'
          : 'Pago APC rechazado definitivamente en Vicerrectoría',
      );
    }

    if (ok) {
      setRejectionTarget(null);
      setRejectionReason('');
    }
  };

  // KPIs Operativos interactivos (5 columnas)
  const operationalKpiItems = useMemo<MetrikKpiItem[]>(() => {
    const isFilteredOperational =
      filteredExpedientes.length !== scopedArticles.length || selectedYears.length > 0;
    return [
      {
        id: 'ventanilla',
        label: isFilteredOperational ? 'Expedientes Filtrados' : 'Ventanilla en Curso',
        value: stats.total.toLocaleString('es-CO'),
        hint: isFilteredOperational
          ? `de ${scopedArticles.length} en ventanilla${selectedYears.length > 0 ? ` · ${formatVigenciaSelectionLabel(selectedYears)}` : ''} · ${stats.q1q2} Q1/Q2`
          : `${approvalQueue.length} avales pendientes · ${stats.q1q2} Q1/Q2`,
        icon: <Layers aria-hidden="true" />,
        active: serviceFilter === 'all' && stageFilter === 'all',
        onClick: () => {
          setServiceFilter('all');
          setStageFilter('all');
        },
      },
      {
        id: 'similitud',
        label: 'Paso 1 · Similitud',
        value: stats.simActive.toLocaleString('es-CO'),
        hint: `${stats.simApproved} aprobados en Compilatio`,
        icon: <FileSearch aria-hidden="true" />,
        active: serviceFilter === 'similitud',
        onClick: () => {
          setServiceFilter((prev) => (prev === 'similitud' ? 'all' : 'similitud'));
          if (resolvedTab !== 'expedientes') setUserTab('expedientes');
        },
      },
      {
        id: 'traduccion',
        label: 'Paso 2 · Traducción ENAGO',
        value: stats.transActive.toLocaleString('es-CO'),
        hint: canSeeMoney
          ? `${usd(stats.totalUSD)} USD estimados/ejecutados`
          : 'Solicitudes activas en edición ENAGO',
        icon: <Languages aria-hidden="true" />,
        active: serviceFilter === 'traduccion',
        onClick: () => {
          setServiceFilter((prev) => (prev === 'traduccion' ? 'all' : 'traduccion'));
          if (resolvedTab !== 'expedientes') setUserTab('expedientes');
        },
      },
      {
        id: 'apc',
        label: 'Paso 3 · Pagos APC',
        value: stats.apcActive.toLocaleString('es-CO'),
        hint: canSeeMoney
          ? `${cop(stats.totalCOP)} en gestión/desembolso`
          : 'Solicitudes de apoyo APC en trámite',
        icon: <Receipt aria-hidden="true" />,
        active: serviceFilter === 'apc',
        onClick: () => {
          setServiceFilter((prev) => (prev === 'apc' ? 'all' : 'apc'));
          if (resolvedTab !== 'expedientes') setUserTab('expedientes');
        },
      },
      {
        id: 'indexados',
        label: 'Paso 4 · Acept./Indexados',
        value: stats.publishedOrIndexed.toLocaleString('es-CO'),
        hint: `${stats.studentCoauthored} con coautoría estudiantil`,
        icon: <Award aria-hidden="true" />,
        active: stageFilter === 'ACCEPTED_PLUS',
        onClick: () => {
          setStageFilter((prev) =>
            prev === 'ACCEPTED_PLUS' ? 'all' : 'ACCEPTED_PLUS',
          );
          if (resolvedTab !== 'expedientes') setUserTab('expedientes');
        },
      },
    ];
  }, [
    filteredExpedientes.length,
    scopedArticles.length,
    selectedYears,
    stats,
    approvalQueue.length,
    serviceFilter,
    stageFilter,
    resolvedTab,
    canSeeMoney,
  ]);

  // Buscador multicolumna diferido para MetrikDataTable de Expedientes
  const expedienteSearchFn = useCallback(
    (row: ScientificArticle, normalizedQuery: string) => {
      const tokens = normSearch(normalizedQuery).split(' ').filter(Boolean);
      if (tokens.length === 0) return true;
      const hay = normSearch(
        [
          row.articleCode,
          row.title,
          row.authorName,
          row.docId,
          row.authorEmail,
          row.journalName,
          row.issn,
          row.groupName,
          row.faculty,
          row.campus,
          row.assignedProfessionalName,
          row.translationService?.inquiryCode,
          row.translationService?.unisilCode,
          row.publicationReport?.doi,
          row.publicationReport?.eidScopus,
        ]
          .filter(Boolean)
          .join(' '),
      );
      return tokens.every((t) => hay.includes(t));
    },
    [],
  );

  // Columnas oficiales de Ventanilla Operativa en Curso
  const expedienteColumns = useMemo<ColumnDef<ScientificArticle>[]>(
    () => [
      {
        id: 'expediente',
        header: 'Expediente / Fecha',
        accessorFn: (row) => row.articleCode,
        cell: ({ row }) => {
          const a = row.original;
          const shortManager = a.assignedProfessionalName
            .split(' ')
            .slice(0, 2)
            .join(' ');
          return (
            <div className="space-y-0.5 min-w-0">
              <div className="font-mono text-xs font-bold text-fg sm:whitespace-nowrap">
                {a.articleCode}
              </div>
              <div className="font-mono text-[11px] text-fg-subtle tabular-nums">
                {a.createdAt.slice(0, 10)}
              </div>
              <div className="text-[11px] font-medium text-primary truncate">
                Gestor: {shortManager}
              </div>
            </div>
          );
        },
      },
      {
        id: 'investigador_facultad',
        header: 'Investigador / Facultad',
        accessorFn: (row) => row.authorName,
        cell: ({ row }) => {
          const a = row.original;
          return (
            <div className="space-y-0.5 min-w-0">
              <div className="font-semibold text-fg text-xs sm:text-sm">
                {a.authorName}
              </div>
              <div className="font-mono text-[11px] text-fg-muted tabular-nums">
                CC {a.docId || '—'} · {a.campus}
              </div>
              <div className="text-xs text-fg-muted">
                {normalizeCanonicalFaculty(a.faculty)}
              </div>
            </div>
          );
        },
      },
      {
        id: 'articulo_revista',
        header: 'Artículo y Revista',
        accessorFn: (row) => row.title,
        cell: ({ row }) => {
          const a = row.original;
          return (
            <div className="space-y-1 min-w-0 sm:max-w-sm">
              <div className="font-medium text-fg text-xs sm:text-sm line-clamp-2">
                {a.title}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-fg-muted">
                <span className="truncate">{a.journalName}</span>
                <Badge size="sm" tone={getQuartileBadgeTone(a.quartile)}>
                  {a.quartile}
                </Badge>
                <span className="text-[11px]">({a.indexing})</span>
              </div>
              {a.predatoryCheck?.completed ? (
                <div>
                  <Badge
                    size="sm"
                    dot
                    tone={
                      a.predatoryCheck.verdict === 'IDONEA'
                        ? 'success'
                        : a.predatoryCheck.verdict === 'SEGUNDA_VERIFICACION'
                          ? 'warning'
                          : 'danger'
                    }
                  >
                    {a.predatoryCheck.verdict === 'IDONEA'
                      ? 'Revista Idónea'
                      : a.predatoryCheck.verdict === 'SEGUNDA_VERIFICACION'
                        ? '2ª Verificación'
                        : 'Revista No Idónea'}
                  </Badge>
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'trazabilidad',
        header: 'Trazabilidad de Servicios',
        accessorFn: (row) => row.publicationReport?.articleStage || 'EN_PREPARACION',
        cell: ({ row }) => {
          const a = row.original;
          return (
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <Badge
                size="sm"
                tone={
                  a.similarityService.active
                    ? (SIMILARITY_STATUS_META[a.similarityService.status]?.tone ?? 'info')
                    : 'neutral'
                }
              >
                Sim:{' '}
                {a.similarityService.active
                  ? a.similarityService.status === 'DEVUELTO_FORMAL' ||
                    a.similarityService.status === 'RECHAZADO_PUBLICACIONES'
                    ? SIMILARITY_STATUS_META[a.similarityService.status].shortLabel
                    : `${a.similarityService.latestPercentage ?? '...'}% (${a.similarityService.currentAttempt}/3)`
                  : '—'}
              </Badge>
              <Badge
                size="sm"
                tone={
                  a.translationService.active
                    ? (TRANSLATION_STATUS_META[a.translationService.status]?.tone ??
                      'info')
                    : 'neutral'
                }
              >
                Trad:{' '}
                {a.translationService.active
                  ? a.translationService.status === 'DEVUELTA_CORRECCION' ||
                    a.translationService.status === 'RECHAZADA_PUBLICACIONES' ||
                    a.translationService.status === 'RECHAZADA_DIRECCION'
                    ? TRANSLATION_STATUS_META[a.translationService.status].shortLabel
                    : a.translationService.unisilCode ||
                      a.translationService.inquiryCode ||
                      (TRANSLATION_STATUS_META[a.translationService.status]?.shortLabel ??
                        formatStatusCode(a.translationService.status))
                  : '—'}
              </Badge>
              <Badge
                size="sm"
                tone={
                  a.apcService.active
                    ? (APC_STATUS_META[a.apcService.status]?.tone ?? 'warning')
                    : 'neutral'
                }
              >
                APC:{' '}
                {a.apcService.active
                  ? (APC_STATUS_META[a.apcService.status]?.shortLabel ??
                    formatStatusCode(a.apcService.status))
                  : '—'}
              </Badge>
              <Badge
                size="sm"
                tone={a.publicationReport.active ? 'primary' : 'neutral'}
              >
                {a.publicationReport.active
                  ? STAGE_LABELS[a.publicationReport.articleStage] ||
                    a.publicationReport.articleStage
                  : 'Sin reporte'}
              </Badge>
            </div>
          );
        },
      },
      ...(canSeeMoney
        ? ([
            {
              id: 'costo_acumulado',
              header: 'Costo Acumulado',
              accessorFn: (row) =>
                (row.apcCostCOP || 0) + (row.translationCostUSD || 0) * 4000,
              cell: ({ row }) => {
                const a = row.original;
                if (a.apcCostCOP === 0 && a.translationCostUSD === 0) {
                  return (
                    <div className="text-right font-mono text-xs text-fg-subtle tabular-nums">
                      $0
                    </div>
                  );
                }
                return (
                  <div className="text-right font-mono text-xs font-semibold tabular-nums space-y-0.5 sm:whitespace-nowrap">
                    {a.translationCostUSD > 0 ? (
                      <div className="text-info">{usd(a.translationCostUSD)}</div>
                    ) : null}
                    {a.apcCostCOP > 0 ? (
                      <div className="text-primary">{cop(a.apcCostCOP)}</div>
                    ) : null}
                  </div>
                );
              },
            },
          ] as ColumnDef<ScientificArticle>[])
        : []),
      {
        id: 'accion',
        header: 'Acción',
        enableSorting: false,
        cell: ({ row }) => (
          <div
            data-stack-full="true"
            className="w-full flex flex-wrap items-center justify-end gap-2"
          >
            <Button
              type="button"
              variant="outline"
              size="sm"
              rightIcon={<ArrowUpRight aria-hidden="true" />}
              onClick={() => openArticleDrawer(row.original.id, 'ficha')}
            >
              Gestionar
            </Button>
          </div>
        ),
      },
    ],
    [openArticleDrawer, canSeeMoney],
  );

  // Columnas oficiales de Consolidado Metri-K por Facultad y Sede
  const consolidadoColumns = useMemo<ColumnDef<FacultyConsolidadoRow>[]>(
    () => [
      {
        id: 'facultad_sede',
        header: 'Facultad / Sede',
        accessorFn: (row) => row.canonicalFaculty,
        cell: ({ row }) => (
          <div className="space-y-0.5 min-w-0">
            <div className="font-semibold text-fg text-xs sm:text-sm">
              {row.original.canonicalFaculty}
            </div>
            <div className="text-[11px] text-fg-subtle">{row.original.campus}</div>
          </div>
        ),
      },
      {
        id: 'profesional',
        header: 'Profesional Asignado',
        accessorFn: (row) => row.professionalName,
        cell: ({ row }) => (
          <div className="space-y-0.5 min-w-0">
            <div className="text-xs sm:text-sm font-medium text-fg">
              {row.original.professionalName}
            </div>
            <div className="font-mono text-[11px] text-fg-muted break-all">
              {row.original.professionalEmail}
            </div>
          </div>
        ),
      },
      {
        id: 'total_articulos',
        header: 'Total Artículos',
        accessorFn: (row) => row.totalArticulos,
        cell: ({ row }) => (
          <div className="text-right font-mono font-bold text-fg tabular-nums">
            {row.original.totalArticulos.toLocaleString('es-CO')}
          </div>
        ),
      },
      {
        id: 'postulados',
        header: 'Postulados (S1)',
        accessorFn: (row) => row.postulados,
        cell: ({ row }) => (
          <div className="text-right font-mono text-fg-muted tabular-nums">
            {row.original.postulados.toLocaleString('es-CO')}
          </div>
        ),
      },
      {
        id: 'aceptados_indexados',
        header: 'Aceptados / Publicados / Indexados',
        accessorFn: (row) => row.aceptadosIndexados,
        cell: ({ row }) => (
          <div className="text-right font-mono font-semibold text-primary tabular-nums">
            {row.original.aceptadosIndexados.toLocaleString('es-CO')}
          </div>
        ),
      },
      {
        id: 'coautoria_est',
        header: 'Coautoría Estudiantes',
        accessorFn: (row) => row.coautoriaEstudiantes,
        cell: ({ row }) => (
          <div className="text-right font-mono text-fg tabular-nums">
            {row.original.coautoriaEstudiantes.toLocaleString('es-CO')}
          </div>
        ),
      },
      ...(canSeeMoney
        ? ([
            {
              id: 'traduccion_usd',
              header: 'Inversión Traducción (USD)',
              accessorFn: (row) => row.traduccionUsd,
              cell: ({ row }) => (
                <div className="text-right font-mono font-semibold text-info tabular-nums sm:whitespace-nowrap">
                  {usd(row.original.traduccionUsd)}
                </div>
              ),
            },
            {
              id: 'apc_cop',
              header: 'Inversión APC (COP)',
              accessorFn: (row) => row.apcCop,
              cell: ({ row }) => (
                <div className="text-right font-mono font-semibold text-primary tabular-nums sm:whitespace-nowrap">
                  {cop(row.original.apcCop)}
                </div>
              ),
            },
          ] as ColumnDef<FacultyConsolidadoRow>[])
        : []),
    ],
    [canSeeMoney],
  );

  // Vista exclusiva para sesión autenticada de Investigador(a) (Decisión A1)
  if (role === 'investigador') {
    return (
      <MetrikPageShell>
        <MetrikPageHeader
          eyebrow="PORTAL DOCENTE · PRODUCCIÓN CIENTÍFICA"
          badgeText="Sesión Investigador"
          badgeTone="primary"
          title="Mis Artículos Científicos y Solicitudes Editoriales"
          description="Sesión autenticada de investigador(a). Gestione revisión de similitud, traducción ENAGO, pago APC, evaluación de revistas y reporte de publicaciones sin duplicar información."
          actions={
            <Button
              asChild
              variant="secondary"
              size="sm"
              leftIcon={<ShieldCheck aria-hidden="true" />}
            >
              <Link href="/verificar-revista">Verificador de Revistas</Link>
            </Button>
          }
        />
        <ResearcherPortalWorkspace
          embeddedDocId={profile?.doc_id || ''}
          embeddedEmail={profile?.email || ''}
          embeddedName={profile?.full_name || ''}
        />
      </MetrikPageShell>
    );
  }

  const pendingCount = approvalQueue.length;
  const serializedYears = serializeVigenciaYears(selectedYears, 'ALL');
  const resetKeyExpedientes = `${serializedYears}::${facultyFilter}::${campusFilter}::${stageFilter}::${serviceFilter}::${quartileFilter}::${cutoffFilter}::${onlyMyAssigned ? 'mine' : 'all'}`;

  return (
    <MetrikPageShell>
      {/* Cabecera Institucional Metri-K */}
      <MetrikPageHeader
        eyebrow="PRODUCCIÓN CIENTÍFICA · EXPEDIENTE ÚNICO 360°"
        badgeText="Trazabilidad Integrada"
        badgeTone="primary"
        title="Artículos Científicos y Ventanilla Editorial"
        description={
          <div className="space-y-1">
            <p>
              Gestión integral desde radicación, similitud Compilatio, traducción ENAGO
              y apoyo APC hasta indexación en Scopus ({researchersCount.toLocaleString('es-CO')}{' '}
              investigadores conectados).
            </p>
            {myAssignment ? (
              <p className="text-xs font-semibold text-primary">
                Asignación oficial (Lineamiento 2026): {myAssignment.canonicalFaculty}
              </p>
            ) : null}
          </div>
        }
        actions={
          <>
            <Button
              asChild
              variant="secondary"
              size="sm"
              leftIcon={<ShieldCheck aria-hidden="true" />}
            >
              <Link href="/verificar-revista">Verificador de Revistas</Link>
            </Button>
            {hasAccess('solicitar') ? (
              <Button
                asChild
                variant="ghost"
                size="sm"
                rightIcon={<ExternalLink aria-hidden="true" />}
              >
                <Link href="/solicitar">Ventanilla Docente</Link>
              </Button>
            ) : null}
            <MetrikShareViewButton title="Expedientes de Artículos Científicos — Unisimón" />
            <Button
              type="button"
              variant="outline"
              size="sm"
              leftIcon={<RefreshCw aria-hidden="true" />}
              loading={loading}
              onClick={() => void loadArticles()}
            >
              Actualizar
            </Button>
            {canSeeConsolidadoMetrik ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                leftIcon={<Download aria-hidden="true" />}
                loading={exportingExcel}
                onClick={() => void handleExportMetrikExcel()}
              >
                Exportar Matriz Metri-K (40 cols)
              </Button>
            ) : null}
            {canPublicationsEdit ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                leftIcon={<Plus aria-hidden="true" />}
                onClick={() => setShowQuickCreate(true)}
              >
                Radicar Expediente
              </Button>
            ) : null}
          </>
        }
      />

      {/* Barra fija multi-año VIGENCIA (global para todas las pestañas) */}
      <MetrikVigenciaBar
        items={vigenciaItems}
        selectedYears={selectedYears}
        onToggleYear={(val) =>
          setSelectedYears((prev) => toggleVigenciaYear(prev, val))
        }
        onClear={() => setSelectedYears([])}
      />

      {loadError ? (
        <MetrikErrorState message={loadError} onRetry={() => void loadArticles()} />
      ) : null}

      {/* Navegación Principal de 4 Pestañas con swipe móvil */}
      <Tabs
        value={resolvedTab}
        onValueChange={(next) => setUserTab(next as MainTab)}
        className="w-full min-w-0 space-y-4 sm:space-y-6"
      >
        <MetrikScrollableTabsList>
          <TabsTrigger value="historico" className="gap-2">
            <Clock className="size-4" aria-hidden="true" />
            <span>Histórico 360° Integrado</span>
            <Badge size="sm" tone="neutral" className="tabular-nums">
              {dossiersByVigenciaCount}
            </Badge>
          </TabsTrigger>

          <TabsTrigger value="expedientes" className="gap-2">
            <FileSearch className="size-4" aria-hidden="true" />
            <span>Ventanilla Operativa en Curso</span>
            <Badge size="sm" tone="info" className="tabular-nums">
              {articlesByVigencia.length}
            </Badge>
          </TabsTrigger>

          <TabsTrigger value="aprobaciones" className="gap-2">
            <CheckCircle2 className="size-4" aria-hidden="true" />
            <span>Firmas y Avales APC / ENAGO</span>
            <Badge
              size="sm"
              tone={pendingCount > 0 ? 'warning' : 'neutral'}
              className="tabular-nums"
            >
              {pendingCount}
            </Badge>
          </TabsTrigger>

          {canSeeConsolidadoMetrik ? (
            <TabsTrigger value="metrik" className="gap-2">
              <Award className="size-4" aria-hidden="true" />
              <span>Consolidado Metri-K 40 Cols</span>
            </TabsTrigger>
          ) : null}
        </MetrikScrollableTabsList>

        {/* Tira interactiva de KPIs operativos (visible en pestañas operativas) */}
        {resolvedTab !== 'historico' ? (
          <MetrikKpiStrip columns={5} items={operationalKpiItems} />
        ) : null}

        {/* ==================== PESTAÑA 1: HISTÓRICO 360° INTEGRADO ==================== */}
        <TabsContent value="historico" className="mt-0">
          <UnifiedArticleLifecycleExplorer
            dossiers={scopedDossiers360}
            initialQuery={urlQuery}
            activeOperationalCount={articlesByVigencia.length}
            onOpenOperationalDrawer={(artId) => openArticleDrawer(artId, 'ficha')}
            externalSelectedYears={selectedYears}
            onToggleExternalYear={(val) =>
              setSelectedYears((prev) => toggleVigenciaYear(prev, val))
            }
            hideInternalYearBar={true}
            hideFacultyDistribution={isUnitLockedGestor}
          />
        </TabsContent>

        {/* ==================== PESTAÑA 2: VENTANILLA OPERATIVA EN CURSO ==================== */}
        <TabsContent value="expedientes" className="mt-0 space-y-4 sm:space-y-5">
          {/* Tarjetas interactivas de Cross-Filtering (ocultas en perfiles acotados a una unidad académica) */}
          {!isUnitLockedGestor && !loading && scopedArticles.length > 0 ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <MetrikCrossFilterCard
                eyebrow="FILTRO INTERACTIVO · LINEAMIENTO 2026"
                title="Distribución por Facultad Oficial"
                icon={<Building2 aria-hidden="true" />}
                rows={facultyRows}
                selectedId={facultyFilter === 'all' ? null : facultyFilter}
                onSelect={(facId) =>
                  setFacultyFilterOverride(facultyFilter === facId ? 'all' : facId)
                }
              />
              <MetrikCrossFilterCard
                eyebrow="IMPACTO CIENTÍFICO · REVISTA DESTINO"
                title="Concentración por Cuartil Scopus / WoS"
                icon={<Award aria-hidden="true" />}
                rows={quartileRows}
                selectedId={quartileFilter === 'all' ? null : quartileFilter}
                onSelect={(qId) =>
                  setQuartileFilter((prev) => (prev === qId ? 'all' : qId))
                }
                footer={
                  <MetrikSegmentedBar
                    segments={serviceSegments}
                    ariaLabel="Cobertura por tipo de apoyo institucional"
                  />
                }
              />
            </div>
          ) : null}

          <MetrikSectionCard
            eyebrow="GESTIÓN DE VENTANILLA"
            title="Expedientes de Artículos en Curso"
            description={
              isUnitLockedGestor
                ? 'Filtre por sede, etapa o servicio institucional y abra cualquier expediente de su departamento para gestionarlo.'
                : 'Filtre por facultad, sede, etapa o servicio institucional y abra cualquier expediente para gestionar sus 7 módulos.'
            }
            actions={
              myAssignment && !isUnitLockedGestor ? (
                <div className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface-muted/50 px-3 py-1.5">
                  <Switch
                    id="only-my-assigned-switch"
                    checked={onlyMyAssigned}
                    onCheckedChange={(checked) => setOnlyMyAssignedOverride(checked)}
                  />
                  <Label
                    htmlFor="only-my-assigned-switch"
                    className="text-xs font-medium cursor-pointer"
                  >
                    Solo mis asignados
                  </Label>
                </div>
              ) : undefined
            }
          >
            <div className="space-y-4">
              {/* Controles de filtro limpios */}
              <div
                className={cn(
                  'grid grid-cols-1 sm:grid-cols-2 gap-3',
                  isUnitLockedGestor ? 'lg:grid-cols-4' : 'lg:grid-cols-5',
                )}
              >
                {!isUnitLockedGestor ? (
                  <div className="space-y-1 min-w-0">
                    <Label className="text-xs text-fg-muted">Facultad</Label>
                    <Select
                      value={facultyFilter}
                      onValueChange={(v) => setFacultyFilterOverride(v)}
                    >
                      <SelectTrigger aria-label="Filtrar por facultad">
                        <SelectValue placeholder="Todas las Facultades" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Todas las Facultades</SelectItem>
                        {CANONICAL_FACULTIES.map((f) => (
                          <SelectItem key={f} value={f}>
                            {f}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ) : null}

                <div className="space-y-1 min-w-0">
                  <Label className="text-xs text-fg-muted">Sede</Label>
                  <Select value={campusFilter} onValueChange={setCampusFilter}>
                    <SelectTrigger aria-label="Filtrar por sede">
                      <SelectValue placeholder="Todas las Sedes" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todas las Sedes</SelectItem>
                      <SelectItem value="Barranquilla">Barranquilla</SelectItem>
                      <SelectItem value="Cúcuta">Cúcuta</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1 min-w-0">
                  <Label className="text-xs text-fg-muted">Etapa Editorial</Label>
                  <Select value={stageFilter} onValueChange={setStageFilter}>
                    <SelectTrigger aria-label="Filtrar por etapa">
                      <SelectValue placeholder="Todas las Etapas" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todas las Etapas</SelectItem>
                      <SelectItem value="EN_PREPARACION">En preparación</SelectItem>
                      <SelectItem value="POSTULADO">Postulado (S1)</SelectItem>
                      <SelectItem value="ACEPTADO">Aceptado</SelectItem>
                      <SelectItem value="PUBLICADO">Publicado</SelectItem>
                      <SelectItem value="INDEXADO">Indexado en Scopus / WoS</SelectItem>
                      <SelectItem value="ACCEPTED_PLUS">
                        Aceptados + Publicados + Indexados
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1 min-w-0">
                  <Label className="text-xs text-fg-muted">Servicio Activo</Label>
                  <Select value={serviceFilter} onValueChange={setServiceFilter}>
                    <SelectTrigger aria-label="Filtrar por servicio">
                      <SelectValue placeholder="Todos los Servicios" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todos los Servicios</SelectItem>
                      <SelectItem value="similitud">Con Similitud Compilatio</SelectItem>
                      <SelectItem value="traduccion">Con Traducción ENAGO</SelectItem>
                      <SelectItem value="apc">Con Pago APC</SelectItem>
                      <SelectItem value="reporte">Con Reporte Publicación</SelectItem>
                      <SelectItem value="organico">
                        {canSeeMoney
                          ? 'Orgánicos ($0 inversión)'
                          : 'Sin apoyo ENAGO / APC'}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1 min-w-0">
                  <Label className="text-xs text-fg-muted">Cuartil</Label>
                  <Select value={quartileFilter} onValueChange={setQuartileFilter}>
                    <SelectTrigger aria-label="Filtrar por cuartil">
                      <SelectValue placeholder="Todos los Cuartiles" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Cuartil: Todos</SelectItem>
                      {QUARTILE_OPTIONS.map((q) => (
                        <SelectItem key={q} value={q}>
                          {q}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <MetrikActiveFilterBar
                visible={hasActiveFilters}
                onReset={handleResetFilters}
                summary={
                  <span>
                    Mostrando{' '}
                    <strong className="font-mono">
                      {filteredExpedientes.length.toLocaleString('es-CO')}
                    </strong>{' '}
                    de{' '}
                    <strong className="font-mono">
                      {scopedArticles.length.toLocaleString('es-CO')}
                    </strong>{' '}
                    expedientes en ventanilla
                    {selectedYears.length > 0
                      ? ` · Vigencia: ${formatVigenciaSelectionLabel(selectedYears)}`
                      : ''}
                    {!isUnitLockedGestor && facultyFilter !== 'all' ? ` · ${facultyFilter}` : ''}
                    {campusFilter !== 'all' ? ` · ${campusFilter}` : ''}
                    {stageFilter !== 'all'
                      ? ` · Etapa: ${stageFilter === 'ACCEPTED_PLUS' ? 'Acept./Index.' : STAGE_LABELS[stageFilter as ArticleStage] || stageFilter}`
                      : ''}
                    {serviceFilter !== 'all' ? ` · Servicio: ${serviceFilter}` : ''}
                    {quartileFilter !== 'all' ? ` · ${quartileFilter}` : ''}
                    {!isUnitLockedGestor && onlyMyAssigned ? ' · Solo mis asignados' : ''}
                  </span>
                }
              />

              {loading ? (
                <MetrikLoadingState kpiCount={0} rows={6} />
              ) : (
                <MetrikDataTable
                  stackOnMobile
                  pageSize={20}
                  resetKey={resetKeyExpedientes}
                  columns={expedienteColumns}
                  data={filteredExpedientes}
                  searchFn={expedienteSearchFn}
                  searchPlaceholder="Buscar por código ART, docente, cédula, título, revista, INQ, UNISIL o DOI..."
                  searchAriaLabel="Buscar expedientes de artículos"
                  onClearFilters={hasActiveFilters ? handleResetFilters : undefined}
                  emptyTitle="No hay expedientes registrados con los filtros seleccionados"
                  emptyDescription="Los investigadores pueden radicar desde /solicitar o puede crear un expediente con Radicar Expediente."
                />
              )}
            </div>
          </MetrikSectionCard>
        </TabsContent>

        {/* ==================== PESTAÑA 3: FIRMAS Y AVALES APC / ENAGO ==================== */}
        <TabsContent value="aprobaciones" className="mt-0">
          <MetrikSectionCard
            eyebrow="FLUJO DIRECTIVO · VOBO Y AUTORIZACIONES"
            title="Bandeja de Decisiones Ejecutivas (Dirección · Vicerrectoría · Proyectos)"
            description="Cotizaciones ENAGO (INQ) y solicitudes de Pago APC que requieren Visto Bueno, Verificación Bancaria o Autorización Final de Desembolso."
          >
            <div className="space-y-4">
              <MetrikActiveFilterBar
                visible={selectedYears.length > 0}
                onReset={() => setSelectedYears([])}
                summary={
                  <span>
                    Mostrando{' '}
                    <strong className="font-mono">
                      {approvalQueue.length.toLocaleString('es-CO')}
                    </strong>{' '}
                    avales pendientes · Vigencia:{' '}
                    {formatVigenciaSelectionLabel(selectedYears)}
                  </span>
                }
              />

            {approvalQueue.length === 0 ? (
              <EmptyState
                icon={<CheckCircle2 aria-hidden="true" />}
                title="Bandeja al día"
                description="No hay aprobaciones ni autorizaciones pendientes en este momento."
              />
            ) : (
              <div className="space-y-3">
                {approvalQueue.map((item) => {
                  const hasPolicyAlerts =
                    Boolean(item.article.apcService?.policyAlerts?.length) &&
                    item.kind.startsWith('APC');

                  return (
                    <Card
                      key={item.id}
                      className="rounded-xl border border-border bg-surface shadow-xs"
                    >
                      <CardContent className="p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge tone="solid" size="sm" className="font-mono">
                              {item.article.articleCode}
                            </Badge>
                            <Badge tone="warning" size="sm">
                              {item.responsible}
                            </Badge>
                            <Badge tone="info" size="sm" className="tabular-nums">
                              {item.label}
                            </Badge>
                          </div>

                          <div className="font-display text-sm sm:text-base font-semibold text-fg">
                            {item.article.title}
                          </div>

                          <div className="text-xs sm:text-sm text-fg-muted">
                            Autor: <strong className="text-fg">{item.article.authorName}</strong>{' '}
                            ({normalizeCanonicalFaculty(item.article.faculty)}) · Revista:{' '}
                            <strong className="text-fg">{item.article.journalName}</strong>{' '}
                            <Badge size="sm" tone={getQuartileBadgeTone(item.article.quartile)}>
                              {item.article.quartile}
                            </Badge>
                          </div>

                          {hasPolicyAlerts ? (
                            <Alert tone="warning" className="py-2 px-3">
                              <AlertDescription className="text-xs">
                                <strong>Alertas de política:</strong>{' '}
                                {item.article.apcService.policyAlerts.join(' | ')}
                              </AlertDescription>
                            </Alert>
                          ) : null}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {item.kind === 'TRADUCCION_DIRECCION' && canDirectorApprove ? (
                            <>
                              <Button
                                type="button"
                                variant="primary"
                                size="sm"
                                leftIcon={<CheckCircle2 aria-hidden="true" />}
                                loading={busyAction}
                                onClick={() => {
                                  void runArticleAction(
                                    {
                                      articleId: item.article.id,
                                      action: 'director_translation_vobo',
                                      approved: true,
                                      comments:
                                        'Cotización ENAGO aprobada en bandeja ejecutiva.',
                                    },
                                    `Cotización ${item.article.translationService.inquiryCode || 'INQ'} aprobada`,
                                  );
                                }}
                              >
                                Aprobar / Dar VoBo
                              </Button>
                              <Button
                                type="button"
                                variant="danger"
                                size="sm"
                                leftIcon={<XCircle aria-hidden="true" />}
                                disabled={busyAction}
                                onClick={() => {
                                  setRejectionReason('');
                                  setRejectionTarget({
                                    articleId: item.article.id,
                                    articleCode: item.article.articleCode,
                                    title: item.article.title,
                                    kind: 'TRADUCCION_DIRECCION',
                                  });
                                }}
                              >
                                Devolver con Observación
                              </Button>
                            </>
                          ) : null}

                          {item.kind === 'APC_DIRECCION' && canDirectorApprove ? (
                            <>
                              <Button
                                type="button"
                                variant="primary"
                                size="sm"
                                leftIcon={<CheckCircle2 aria-hidden="true" />}
                                loading={busyAction}
                                onClick={() => {
                                  void runArticleAction(
                                    {
                                      articleId: item.article.id,
                                      action: 'director_apc_vobo',
                                      approved: true,
                                      comments:
                                        'Visto bueno otorgado por Dirección de Investigación.',
                                    },
                                    `VoBo APC otorgado para ${item.article.articleCode}`,
                                  );
                                }}
                              >
                                Aprobar / Dar VoBo
                              </Button>
                              <Button
                                type="button"
                                variant="danger"
                                size="sm"
                                leftIcon={<XCircle aria-hidden="true" />}
                                disabled={busyAction}
                                onClick={() => {
                                  setRejectionReason('');
                                  setRejectionTarget({
                                    articleId: item.article.id,
                                    articleCode: item.article.articleCode,
                                    title: item.article.title,
                                    kind: 'APC_DIRECCION',
                                  });
                                }}
                              >
                                Devolver con Observación
                              </Button>
                            </>
                          ) : null}

                          {item.kind === 'APC_VICERRECTORIA' && canVicerrectoriaAuth ? (
                            <>
                              <Button
                                type="button"
                                variant="primary"
                                size="sm"
                                leftIcon={<CheckCircle2 aria-hidden="true" />}
                                loading={busyAction}
                                onClick={() => {
                                  void runArticleAction(
                                    {
                                      articleId: item.article.id,
                                      action: 'vicerrectoria_apc_authorize',
                                      authorized: true,
                                      comments:
                                        'Desembolso APC autorizado por Vicerrectoría.',
                                    },
                                    `Pago APC autorizado por Vicerrectoría (${item.article.articleCode})`,
                                  );
                                }}
                              >
                                Autorizar Pago APC
                              </Button>
                              <Button
                                type="button"
                                variant="danger"
                                size="sm"
                                leftIcon={<XCircle aria-hidden="true" />}
                                disabled={busyAction}
                                onClick={() => {
                                  setRejectionReason('');
                                  setRejectionTarget({
                                    articleId: item.article.id,
                                    articleCode: item.article.articleCode,
                                    title: item.article.title,
                                    kind: 'APC_VICERRECTORIA',
                                  });
                                }}
                              >
                                Devolver / No Autorizar
                              </Button>
                            </>
                          ) : null}

                          {item.kind === 'APC_PROYECTOS' && canProjectsEdit ? (
                            <>
                              <Button
                                type="button"
                                variant="primary"
                                size="sm"
                                leftIcon={<CheckCircle2 aria-hidden="true" />}
                                loading={busyAction}
                                onClick={() => {
                                  void runArticleAction(
                                    {
                                      articleId: item.article.id,
                                      action: 'apc_projects_review',
                                      bankVerified: true,
                                      comments:
                                        'Datos bancarios e invoice verificados en bandeja.',
                                    },
                                    `Revisión bancaria APC confirmada (${item.article.articleCode})`,
                                  );
                                }}
                              >
                                Confirmar Banco
                              </Button>
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                leftIcon={<RotateCcw aria-hidden="true" />}
                                disabled={busyAction}
                                onClick={() => {
                                  setRejectionReason('');
                                  setRejectionTarget({
                                    articleId: item.article.id,
                                    articleCode: item.article.articleCode,
                                    title: item.article.title,
                                    kind: 'APC_PROYECTOS',
                                  });
                                }}
                              >
                                Devolver / Observar Factura
                              </Button>
                            </>
                          ) : null}

                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            rightIcon={<ArrowUpRight aria-hidden="true" />}
                            onClick={() =>
                              openArticleDrawer(
                                item.article.id,
                                item.kind.startsWith('TRADUCCION') ? 'traduccion' : 'apc',
                              )
                            }
                          >
                            Ver Soportes / Expediente
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
            </div>
          </MetrikSectionCard>
        </TabsContent>

        {/* ==================== PESTAÑA 4: CONSOLIDADO METRI-K 40 COLS ==================== */}
        {canSeeConsolidadoMetrik ? (
          <TabsContent value="metrik" className="mt-0 space-y-4">
            <MetrikSectionCard
              eyebrow="REPORTE SEMESTRAL OFICIAL · 40 COLUMNAS"
              title="Consolidador Semestral de Producción Científica para Metri-K"
              description={
                canSeeMoney
                  ? 'Cruza artículos con servicios financiados (Similitud, Traducción ENAGO, APC) y artículos orgánicos con inversión $0 para metas docentes (Cortes Mayo y Noviembre).'
                  : 'Cruza artículos con servicios de apoyo editorial (Similitud, Traducción ENAGO, APC) y artículos sin apoyo adicional para metas docentes (Cortes Mayo y Noviembre).'
              }
              actions={
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  leftIcon={<Download aria-hidden="true" />}
                  loading={exportingExcel}
                  onClick={() => void handleExportMetrikExcel()}
                >
                  Descargar Excel Oficial Metri-K (40 Columnas)
                </Button>
              }
            >
              <div className="space-y-4">
                <div
                  className={cn(
                    'grid grid-cols-1 gap-3',
                    isUnitLockedGestor ? 'sm:grid-cols-2' : 'sm:grid-cols-3',
                  )}
                >
                  {!isUnitLockedGestor ? (
                    <div className="space-y-1 min-w-0">
                      <Label className="text-xs text-fg-muted">Facultad</Label>
                      <Select
                        value={facultyFilter}
                        onValueChange={(v) => setFacultyFilterOverride(v)}
                      >
                        <SelectTrigger aria-label="Facultad en consolidado">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">Facultad: Todas</SelectItem>
                          {CANONICAL_FACULTIES.map((f) => (
                            <SelectItem key={f} value={f}>
                              {f}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  ) : null}

                  <div className="space-y-1 min-w-0">
                    <Label className="text-xs text-fg-muted">Sede Institucional</Label>
                    <Select value={campusFilter} onValueChange={setCampusFilter}>
                      <SelectTrigger aria-label="Sede en consolidado">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Sede: Barranquilla + Cúcuta</SelectItem>
                        <SelectItem value="Barranquilla">Sede Barranquilla</SelectItem>
                        <SelectItem value="Cúcuta">Sede Cúcuta</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1 min-w-0">
                    <Label className="text-xs text-fg-muted">Corte Semestral</Label>
                    <Select value={cutoffFilter} onValueChange={setCutoffFilter}>
                      <SelectTrigger aria-label="Corte semestral">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Corte Semestral: Todos</SelectItem>
                        <SelectItem value="2026-1 (Corte Mayo)">
                          2026-1 (Corte Mayo — Postulados/Avance)
                        </SelectItem>
                        <SelectItem value="2026-2 (Corte Noviembre)">
                          2026-2 (Corte Noviembre — Aceptados/Publicados/Indexados)
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <MetrikActiveFilterBar
                  visible={
                    selectedYears.length > 0 ||
                    (!isUnitLockedGestor && facultyFilter !== 'all') ||
                    campusFilter !== 'all' ||
                    cutoffFilter !== 'all'
                  }
                  onReset={handleResetFilters}
                  summary={
                    <span>
                      Consolidado de{' '}
                      <strong className="font-mono">
                        {articlesByVigencia.length.toLocaleString('es-CO')}
                      </strong>{' '}
                      expedientes operativos
                      {selectedYears.length > 0
                        ? ` · Vigencia: ${formatVigenciaSelectionLabel(selectedYears)}`
                        : ''}
                      {facultyFilter !== 'all' ? ` · ${facultyFilter}` : ''}
                      {campusFilter !== 'all' ? ` · ${campusFilter}` : ''}
                      {cutoffFilter !== 'all' ? ` · ${cutoffFilter}` : ''}
                    </span>
                  }
                />

                <MetrikDataTable
                  stackOnMobile
                  hideToolbar
                  pageSize={10}
                  resetKey={`${serializedYears}::${facultyFilter}::${campusFilter}::${cutoffFilter}`}
                  columns={consolidadoColumns}
                  data={consolidadoFacultyRows}
                  emptyTitle="Sin facultades para el filtro actual"
                  emptyDescription="Restablezca los filtros de sede o facultad para visualizar la matriz consolidada."
                  onClearFilters={hasActiveFilters ? handleResetFilters : undefined}
                />
              </div>
            </MetrikSectionCard>
          </TabsContent>
        ) : null}
      </Tabs>

      {/* ==================== SHEET: EXPEDIENTE ÚNICO DE ARTÍCULO (7 SUB-TABS) ==================== */}
      <MetrikResponsiveSheet
        open={Boolean(selectedArticle)}
        onOpenChange={(open) => {
          if (!open) setSelectedArticleId(null);
        }}
        desktopClassName="sm:max-w-4xl"
        eyebrow={
          selectedArticle
            ? canSeeMoney
              ? `${selectedArticle.articleCode} · COSTO ACUMULADO: ${usd(selectedArticle.translationCostUSD)} + ${cop(selectedArticle.apcCostCOP)}`
              : `${selectedArticle.articleCode} · EXPEDIENTE EDITORIAL ÚNICO 360°`
            : undefined
        }
        title={selectedArticle ? selectedArticle.title : 'Expediente de Artículo'}
        description={
          selectedArticle ? (
            <span>
              <strong className="text-fg">{selectedArticle.authorName}</strong> (CC{' '}
              {selectedArticle.docId || '—'}) ·{' '}
              {normalizeCanonicalFaculty(selectedArticle.faculty)} (
              {selectedArticle.campus}) · Revista:{' '}
              <strong className="text-fg">{selectedArticle.journalName}</strong> (
              {selectedArticle.quartile})
            </span>
          ) : undefined
        }
        footer={
          selectedArticle ? (
            <div className="w-full flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
              <MetrikNativeShareButton
                title={`Expediente ${selectedArticle.articleCode} — Unisimón`}
                text={`Expediente ${selectedArticle.articleCode}: "${selectedArticle.title}" — Autor(a): ${selectedArticle.authorName} (${normalizeCanonicalFaculty(selectedArticle.faculty)}). Revista: ${selectedArticle.journalName} (${selectedArticle.quartile}). Etapa: ${STAGE_LABELS[selectedArticle.publicationReport.articleStage] || selectedArticle.publicationReport.articleStage}.`}
                url={
                  typeof window !== 'undefined'
                    ? `${window.location.origin}/articulos?q=${encodeURIComponent(selectedArticle.articleCode)}`
                    : undefined
                }
                label="Compartir expediente"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSelectedArticleId(null)}
              >
                Cerrar expediente
              </Button>
            </div>
          ) : undefined
        }
      >
        {selectedArticle ? (
          <ExpedienteDrawerContent
            key={selectedArticle.id}
            article={selectedArticle}
            allArticles={articles}
            drawerTab={drawerTab}
            onDrawerTabChange={setDrawerTab}
            role={role}
            canPublicationsEdit={canPublicationsEdit}
            canProjectsEdit={canProjectsEdit}
            canDirectorApprove={canDirectorApprove}
            canVicerrectoriaAuth={canVicerrectoriaAuth}
            canSeeJournalEvaluator={canSeeJournalEvaluator}
            canSeeMoney={canSeeMoney}
            busyAction={busyAction}
            uploadingKind={uploadingKind}
            onUploadSupport={uploadInternalSupport}
            onRunAction={runArticleAction}
          />
        ) : null}
      </MetrikResponsiveSheet>

      {/* ==================== SHEET: RADICACIÓN RÁPIDA DE EXPEDIENTE ==================== */}
      <MetrikResponsiveSheet
        open={showQuickCreate}
        onOpenChange={(open) => {
          setShowQuickCreate(open);
          if (!open) void loadArticles();
        }}
        desktopClassName="sm:max-w-4xl"
        eyebrow="VENTANILLA EDITORIAL · NUEVO REGISTRO"
        title="Radicar Expediente de Artículo Científico"
        description="Registre rápidamente un nuevo manuscrito en ventanilla interna o utilice el flujo asistido completo del portal docente."
      >
        <QuickCreateSheetContent
          defaultFaculty={facultyFilter}
          onCreated={(newArt) => {
            setArticles((prev) => [newArt, ...prev]);
            setShowQuickCreate(false);
            const initialTab: DrawerTab = newArt.apcService?.active
              ? 'apc'
              : newArt.translationService?.active
                ? 'traduccion'
                : newArt.similarityService?.active
                  ? 'similitud'
                  : 'ficha';
            openArticleDrawer(newArt.id, initialTab);
          }}
          onReloadAll={() => void loadArticles()}
        />
      </MetrikResponsiveSheet>

      {/* ==================== DIALOG: OBSERVACIÓN DE DEVOLUCIÓN / RECHAZO ==================== */}
      <Dialog
        open={Boolean(rejectionTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setRejectionTarget(null);
            setRejectionReason('');
          }
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              Devolver o Rechazar Solicitud ({rejectionTarget?.articleCode || ''})
            </DialogTitle>
            <DialogDescription>
              Registre la observación técnica o el motivo motivado para el expediente{' '}
              <strong className="text-fg">{rejectionTarget?.title || ''}</strong>. Elija
              si devuelve para subsanación del docente o rechaza definitivamente el
              servicio.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="rejection-reason-textarea" required>
              Observación o motivo obligatorio (mínimo 4 caracteres)
            </Label>
            <Textarea
              id="rejection-reason-textarea"
              rows={4}
              invalid={
                rejectionReason.trim().length > 0 && rejectionReason.trim().length < 4
              }
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder="Indique con claridad los ajustes requeridos para subsanar o el motivo del rechazo definitivo..."
            />
            <p
              className={
                rejectionReason.trim().length > 0 && rejectionReason.trim().length < 4
                  ? 'text-xs font-medium text-danger'
                  : 'text-xs text-fg-muted'
              }
            >
              {rejectionReason.trim().length < 4
                ? 'Escriba al menos 4 caracteres para habilitar la devolución o el rechazo.'
                : 'Este concepto será visible para el investigador en su Ventanilla Docente y quedará en la bitácora.'}
            </p>
          </div>
          <DialogFooter className="flex flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setRejectionTarget(null);
                setRejectionReason('');
              }}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              leftIcon={<RotateCcw aria-hidden="true" />}
              loading={busyAction}
              disabled={busyAction || rejectionReason.trim().length < 4}
              onClick={() => void handleConfirmRejection('DEVOLVER')}
            >
              Devolver para subsanar
            </Button>
            <Button
              type="button"
              variant="danger"
              size="sm"
              leftIcon={<XCircle aria-hidden="true" />}
              loading={busyAction}
              disabled={busyAction || rejectionReason.trim().length < 4}
              onClick={() => void handleConfirmRejection('RECHAZAR')}
            >
              Rechazar definitivamente
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </MetrikPageShell>
  );
}
