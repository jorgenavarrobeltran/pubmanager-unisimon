'use client';

import {
  Suspense,
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
  type FormEvent,
} from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import dynamic from 'next/dynamic';
import {
  FileSearch,
  Languages,
  Receipt,
  Megaphone,
  Handshake,
  ShieldAlert,
  Award,
  CheckCircle2,
  Sparkles,
  ExternalLink,
  RefreshCw,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  FolderKanban,
  FolderOpen,
  Plus,
  Search,
  UserCheck,
  Eye,
  FileText,
  RotateCcw,
  History,
  Ban,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import {
  canViewProfessorFinancialInvestment,
  scrubMonetaryMentions,
} from '@/lib/roleAccessMatrix';
import {
  extractArticleServiceActionRequired,
  isTerminalRejectedServiceStatus,
  type ArticleServiceDiagnosticItem,
  type PreviousManuscriptItem,
  type QuartileType,
  type ScientificArticle,
} from '@/lib/articlesTypesAndConstants';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  Checkbox,
  Input,
  Label,
  MetrikChipFilterBar,
  MetrikKpiStrip,
  MetrikLoadingState,
  MetrikNativeShareButton,
  MetrikPageHeader,
  MetrikPageShell,
  MetrikResponsiveSheet,
  MetrikScrollableTabsList,
  MetrikSectionCard,
  MetrikShareViewButton,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Separator,
  Skeleton,
  Spinner,
  Switch,
  Tabs,
  TabsContent,
  TabsTrigger,
  Textarea,
  cn,
  toast,
  type MetrikBadgeTone,
  type MetrikChipFilterItem,
  type MetrikKpiItem,
} from '@/components/ui/metrik-patterns';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';
import JournalLossShieldBanner from '@/components/JournalLossShieldBanner';
import type { JournalLossShieldVerdict } from '@/lib/journalLossShield';

/* ─── Carga diferida de subcomponentes pesados (bundle-dynamic-imports) ──── */

const ReadAndPublishAdvisor = dynamic(
  () => import('@/components/ReadAndPublishAdvisor'),
  { loading: () => <Skeleton className="h-16 w-full rounded-xl" /> },
);

/* ─── Tipos e interfaces estrictas ───────────────────────────────────────── */

const ALLOWED_SERVICES = [
  'similitud',
  'traduccion',
  'apc',
  'publicacion',
  'mentoria',
  'libro',
  'mis-tramites',
] as const;

type ServiceKey = (typeof ALLOWED_SERVICES)[number];
type ArticleOperativeServiceKey = 'similitud' | 'traduccion' | 'apc' | 'publicacion';

const ALLOWED_TRAMITE_TABS = [
  'articulos',
  'mentorias',
  'libros',
  'certificados',
] as const;

type TramiteTabKey = (typeof ALLOWED_TRAMITE_TABS)[number];

type ArticleAuditStageFilter =
  | 'TODOS'
  | 'SIMILITUD'
  | 'TRADUCCION'
  | 'APC'
  | 'REPORTE_METRIK'
  | 'EXPEDIENTE';

const ARTICLE_AUDIT_FILTER_CHIPS: MetrikChipFilterItem<ArticleAuditStageFilter>[] = [
  { value: 'TODOS', label: 'Todos' },
  { value: 'SIMILITUD', label: 'Similitud' },
  { value: 'TRADUCCION', label: 'ENAGO' },
  { value: 'APC', label: 'APC' },
  { value: 'REPORTE_METRIK', label: 'Publicación' },
  { value: 'EXPEDIENTE', label: 'Expediente' },
];

interface DocenteProfile {
  docId: string;
  name: string;
  email: string;
  campus: 'Barranquilla' | 'Cúcuta';
  faculty: string;
  program: string;
  groupName: string;
  groupCode: string;
  mincienciasCategory: string;
  orcid?: string;
  scopusAuthorId?: string;
  assignedProfessionalName: string;
  assignedProfessionalEmail: string;
}

interface MentoringSessionItem {
  id: string;
  session_date: string;
  action: string;
  contact_method?: string | null;
  mentor_name: string;
  observations?: string | null;
}

interface BookSubmissionItem {
  id: string;
  submission_code: string;
  proposed_title: string;
  submission_type: string;
  project_name?: string | null;
  status: string;
  created_at?: string | null;
}

interface CertificateObservationHistoryItem {
  at: string;
  by: string;
  kind: string;
  note: string;
  previousReviewNote?: string | null;
}

interface CertificateWorkflowHistoryItem {
  at: string;
  stage: string;
  actorName: string;
  action: string;
  detail?: string | null;
}

interface CertificateSummaryItem {
  id: string;
  consecutive_number?: string | number | null;
  certificate_type: string;
  title_reference?: string | null;
  status: string;
  issue_date?: string | null;
  created_at?: string | null;
  file_url?: string | null;
  review_notes?: string | null;
  generated_data?: {
    workflow_status?: string | null;
    observation_notes?: string | null;
    review_notes?: string | null;
    verification_code?: string | null;
    resolution_note?: string | null;
    projected_at?: string | null;
    observed_at?: string | null;
    resubmitted_at?: string | null;
    signed_at?: string | null;
    observation_history?: CertificateObservationHistoryItem[] | null;
    workflow_history?: CertificateWorkflowHistoryItem[] | null;
  } | null;
}

interface UploadedFileInfo {
  url: string;
  fileName: string;
}

interface DocenteServicesGetResponse {
  docente?: DocenteProfile | null;
  articles?: ScientificArticle[];
  previousManuscripts?: PreviousManuscriptItem[];
  mentoring?: MentoringSessionItem[];
  certificates?: CertificateSummaryItem[];
  bookSubmissions?: BookSubmissionItem[];
  error?: string;
}

interface ResearcherCandidateOption {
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
  assignedProfessionalName: string;
  assignedProfessionalEmail: string;
}

interface ResearcherLookupResponse {
  researcher?: {
    foundInDb?: boolean;
    docId?: string;
    name?: string;
    email?: string;
    campus?: 'Barranquilla' | 'Cúcuta';
    faculty?: string;
    program?: string;
    mincienciasCategory?: string;
    groupCode?: string;
    groupName?: string;
    assignedProfessionalName?: string;
    assignedProfessionalEmail?: string;
  } | null;
  candidates?: ResearcherCandidateOption[];
  articles?: ScientificArticle[];
  previousManuscripts?: PreviousManuscriptItem[];
  error?: string;
}

interface ServiceCardDef {
  key: ServiceKey;
  step: string;
  title: string;
  subtitle: string;
  badgeTone: MetrikBadgeTone;
  Icon: typeof FileSearch;
}

const SERVICE_CARDS: readonly ServiceCardDef[] = [
  {
    key: 'similitud',
    step: '01',
    title: 'Revisión de Similitud',
    subtitle: 'Compilatio Magister+ (meta ≤ 20%)',
    badgeTone: 'info',
    Icon: FileSearch,
  },
  {
    key: 'traduccion',
    step: '02',
    title: 'Traducción y Estilo',
    subtitle: 'Traducción o edición científica ENAGO',
    badgeTone: 'primary',
    Icon: Languages,
  },
  {
    key: 'apc',
    step: '03',
    title: 'Pago de APC',
    subtitle: 'Financiación de publicación Q1–Q4',
    badgeTone: 'success',
    Icon: Receipt,
  },
  {
    key: 'publicacion',
    step: '04',
    title: 'Notificar Publicación',
    subtitle: 'Reporte de DOI / Scopus para Metri-K',
    badgeTone: 'primary',
    Icon: Megaphone,
  },
  {
    key: 'mentoria',
    step: '05',
    title: 'Agendar Mentoría',
    subtitle: 'Asesoría personalizada en publicación',
    badgeTone: 'info',
    Icon: Handshake,
  },
  {
    key: 'libro',
    step: '06',
    title: 'Postular Libro / Cap.',
    subtitle: 'Sello Editorial Unisimón (Flujo OMP)',
    badgeTone: 'success',
    Icon: BookOpen,
  },
] as const;

const FILE_INPUT_CLASSES =
  'w-full max-w-full min-w-0 text-xs cursor-pointer file:mr-2.5 file:rounded-md file:border-0 file:bg-primary-soft file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-fg';

const CLEAN_STATUS_LABELS: Record<string, string> = {
  NO_SOLICITADO: 'No solicitado',
  NO_REPORTADO: 'Sin reportar',
  SOLICITADO: 'Solicitado',
  EN_REVISION: 'En revisión',
  DEVUELTO_FORMAL: 'Devuelto (ajuste formal · sin gastar intento)',
  REQUIERE_AJUSTES: 'Requiere ajustes (>20%)',
  APROBADO: 'Aprobado (≤20%)',
  RECHAZADO_MAX_INTENTOS: 'Rechazado (máx. 3 intentos)',
  RECHAZADO_PUBLICACIONES: 'Rechazado por Publicaciones',
  COTIZANDO_ENAGO: 'Cotizando en ENAGO',
  PENDIENTE_VOBO_DIRECCION: 'Pendiente VoBo Dirección',
  DEVUELTA_CORRECCION: 'Devuelta para subsanar',
  APROBADA_DIRECCION: 'Aprobada por Dirección',
  RECHAZADA_PUBLICACIONES: 'Rechazada por Publicaciones',
  RECHAZADA_DIRECCION: 'Rechazada por Dirección',
  EN_TRADUCCION_PROVEEDOR: 'En traducción (ENAGO)',
  ENTREGADA_AUTOR: 'Entregada al autor',
  REQUIERE_AJUSTE_PROVEEDOR: 'En ajuste con proveedor',
  FINALIZADA: 'Finalizada',
  EN_REVISION_PUBLICACIONES: 'En revisión Publicaciones',
  EN_REVISION_PROYECTOS: 'En revisión Proyectos',
  PENDIENTE_AUTORIZACION_VICERRECTORIA: 'Pendiente Vicerrectoría',
  EN_GESTION_PAGO_TESORERIA: 'En gestión Tesorería',
  PAGADO: 'Pagado',
  DEVUELTO_CORRECCION: 'Devuelto para subsanar',
  RECHAZADO: 'Rechazado',
  RECIBIDA: 'Recibida',
  OBSERVADA: 'Observada (por subsanar)',
  OBSERVADO: 'Con observación',
  VALIDADA: 'Validada',
  REPORTADA_METRIK: 'Reportada en Metri-K',
};

function resolveStatusTone(raw?: string | null): MetrikBadgeTone {
  const s = (raw || '').toUpperCase().trim();
  if (
    s === 'DEVUELTO_FORMAL' ||
    s === 'REQUIERE_AJUSTES' ||
    s === 'DEVUELTA_CORRECCION' ||
    s === 'DEVUELTO_CORRECCION' ||
    s === 'OBSERVADA' ||
    s === 'OBSERVADO' ||
    s === 'REQUIERE_AJUSTE_PROVEEDOR'
  ) {
    return 'warning';
  }
  if (
    s === 'RECHAZADO_PUBLICACIONES' ||
    s === 'RECHAZADA_PUBLICACIONES' ||
    s === 'RECHAZADA_DIRECCION' ||
    s === 'RECHAZADO' ||
    s === 'RECHAZADO_MAX_INTENTOS' ||
    s.includes('RECHAZ') ||
    s.includes('NO_IDONEA')
  ) {
    return 'danger';
  }
  if (
    s.includes('APROB') ||
    s.includes('PAGAD') ||
    s.includes('VALIDAD') ||
    s.includes('REPORTADA_METRIK') ||
    s.includes('FINALIZAD') ||
    s.includes('CUMPLID') ||
    s.includes('FIRMADO') ||
    s.includes('ENTREGAD') ||
    s.includes('EXPEDIDO') ||
    s.includes('PUBLICAD')
  ) {
    return 'success';
  }
  if (s.includes('NO_APLICA') || s.includes('NO_SOLICITAD') || s.includes('NO_REPORTAD')) {
    return 'neutral';
  }
  if (
    s.includes('PENDIENTE') ||
    s.includes('RADICAD') ||
    s.includes('SOLICITAD') ||
    s.includes('FIRMA') ||
    s.includes('DEVUELT')
  ) {
    return 'warning';
  }
  return 'info';
}

function formatCleanStatus(raw?: string | null): string {
  if (!raw) return 'Sin iniciar';
  const key = raw.trim().toUpperCase();
  if (CLEAN_STATUS_LABELS[key]) return CLEAN_STATUS_LABELS[key];
  return raw.replace(/_/g, ' ');
}

function formatShortDate(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('es-CO', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
  });
}

function formatDateTimeTabular(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-CO', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function classifyAuditEventBadge(
  actionText: string,
  detailText?: string | null,
): { label: string; tone: MetrikBadgeTone } {
  const combined = `${actionText} ${detailText || ''}`.toUpperCase();
  if (
    combined.includes('RECHAZ') ||
    combined.includes('NO APROBAD') ||
    combined.includes('NO_IDONEA') ||
    combined.includes('NO IDÓNEA') ||
    combined.includes('MAX_INTENTOS') ||
    combined.includes('CERRAD')
  ) {
    return { label: 'Rechazo', tone: 'danger' };
  }
  if (
    combined.includes('DEVUELT') ||
    combined.includes('OBSERVA') ||
    combined.includes('REQUIERE AJUSTE') ||
    combined.includes('REQUIERE_AJUSTE') ||
    combined.includes('AJUSTE FORMAL') ||
    combined.includes('> 20%') ||
    combined.includes('>20%')
  ) {
    return { label: 'Devolución / Observación', tone: 'warning' };
  }
  if (
    combined.includes('APROBAD') ||
    combined.includes('VALIDAD') ||
    combined.includes('PAGAD') ||
    combined.includes('FINALIZAD') ||
    combined.includes('AUTORIZAD') ||
    combined.includes('EXPEDID') ||
    combined.includes('FIRMAD') ||
    combined.includes('ENTREGAD') ||
    combined.includes('REPORTADA_METRIK') ||
    combined.includes('≤ 20%') ||
    combined.includes('<= 20%')
  ) {
    return { label: 'Aprobación', tone: 'success' };
  }
  if (
    combined.includes('SUBSANA') ||
    combined.includes('REENVI') ||
    combined.includes('CORREGID') ||
    combined.includes('REANUDA')
  ) {
    return { label: 'Subsanación', tone: 'info' };
  }
  return { label: 'Envío / Trámite', tone: 'info' };
}

interface CertificateTimelineEvent {
  id: string;
  at: string;
  sortTs: number;
  stageLabel: string;
  actorName: string;
  title: string;
  detail: string | null;
  secondaryDetail?: string | null;
  badgeLabel: string;
  badgeTone: MetrikBadgeTone;
}

function synthesizeCertificateTimeline(
  cert: CertificateSummaryItem,
): CertificateTimelineEvent[] {
  const gd = cert.generated_data;
  const wfHistory = Array.isArray(gd?.workflow_history) ? gd.workflow_history : [];
  const obsHistory = Array.isArray(gd?.observation_history)
    ? gd.observation_history
    : [];
  const events: CertificateTimelineEvent[] = [];

  wfHistory.forEach((wf, idx) => {
    const evBadge = classifyAuditEventBadge(wf.action, wf.detail);
    const parsedTs = wf.at ? Date.parse(wf.at) : NaN;
    events.push({
      id: `wf-${idx}`,
      at: wf.at || '',
      sortTs: Number.isNaN(parsedTs) ? 100 + idx : parsedTs,
      stageLabel: wf.stage || 'Trámite Editorial',
      actorName: wf.actorName || 'Equipo Editorial',
      title: wf.action || 'Actuación registrada',
      detail: wf.detail || null,
      badgeLabel: evBadge.label,
      badgeTone: evBadge.tone,
    });
  });

  obsHistory.forEach((obs, idx) => {
    const isSub = (obs.kind || '').toUpperCase() === 'SUBSANADO';
    const parsedTs = obs.at ? Date.parse(obs.at) : NaN;
    events.push({
      id: `obs-${idx}`,
      at: obs.at || '',
      sortTs: Number.isNaN(parsedTs) ? 200 + idx : parsedTs,
      stageLabel: isSub ? 'Subsanación y Reenvío' : 'Revisión de Soportes / Firma',
      actorName: obs.by || 'Revisión Institucional',
      title: isSub
        ? 'Observación subsanada y certificado reenviado'
        : 'Certificado devuelto con observación',
      detail: obs.note || null,
      secondaryDetail:
        isSub && obs.previousReviewNote
          ? `Observación atendida: ${obs.previousReviewNote}`
          : null,
      badgeLabel: isSub ? 'Subsanación' : 'Devolución / Observación',
      badgeTone: isSub ? 'info' : 'warning',
    });
  });

  if (
    cert.created_at &&
    !wfHistory.some(
      (w) =>
        w.at === cert.created_at ||
        (w.stage || '').toUpperCase().includes('RADICA') ||
        (w.stage || '').toUpperCase().includes('SOLICIT'),
    )
  ) {
    const ts = Date.parse(cert.created_at);
    events.push({
      id: 'milestone-created',
      at: cert.created_at,
      sortTs: Number.isNaN(ts) ? 1 : ts,
      stageLabel: 'Radicación Inicial',
      actorName: 'Investigador Solicitante',
      title: 'Solicitud de certificado / aval radicada en línea',
      detail: `Tipología: ${cert.certificate_type}`,
      badgeLabel: 'Envío / Trámite',
      badgeTone: 'info',
    });
  }

  if (
    gd?.projected_at &&
    !wfHistory.some(
      (w) =>
        w.at === gd.projected_at ||
        (w.stage || '').toUpperCase().includes('PROYEC'),
    )
  ) {
    const ts = Date.parse(gd.projected_at);
    events.push({
      id: 'milestone-projected',
      at: gd.projected_at,
      sortTs: Number.isNaN(ts) ? 2 : ts,
      stageLabel: 'Proyección Editorial',
      actorName: 'Departamento de Publicaciones',
      title: 'Documento proyectado y enviado a revisión / firma',
      detail: null,
      badgeLabel: 'Envío / Trámite',
      badgeTone: 'info',
    });
  }

  const activeReviewNote = (
    cert.review_notes ||
    gd?.review_notes ||
    gd?.observation_notes ||
    ''
  ).trim();
  const hasObsInHistory = obsHistory.some(
    (o) => (o.kind || '').toUpperCase() !== 'SUBSANADO',
  );
  const statusLower = (cert.status || '').toLowerCase().trim();
  const wfStatusLower = (gd?.workflow_status || '').toLowerCase().trim();
  const isRejectedCert = statusLower === 'rechazado' || wfStatusLower === 'rechazado';
  const isObservedCert = statusLower === 'observado' || wfStatusLower === 'observado';

  if (
    !hasObsInHistory &&
    (gd?.observed_at || activeReviewNote || isObservedCert || isRejectedCert)
  ) {
    const obsAt = gd?.observed_at || cert.created_at || '';
    const ts = obsAt ? Date.parse(obsAt) : NaN;
    events.push({
      id: 'milestone-observed',
      at: obsAt,
      sortTs: Number.isNaN(ts) ? 3 : ts,
      stageLabel: 'Revisión Institucional',
      actorName: 'Revisión de Soportes / Firma',
      title: isRejectedCert
        ? 'Solicitud de certificado rechazada'
        : 'Observación registrada sobre la solicitud',
      detail: activeReviewNote || null,
      badgeLabel: isRejectedCert ? 'Rechazo' : 'Devolución / Observación',
      badgeTone: isRejectedCert ? 'danger' : 'warning',
    });
  }

  const hasSubInHistory = obsHistory.some(
    (o) => (o.kind || '').toUpperCase() === 'SUBSANADO',
  );
  if (!hasSubInHistory && (gd?.resubmitted_at || gd?.resolution_note)) {
    const resubAt = gd?.resubmitted_at || '';
    const ts = resubAt ? Date.parse(resubAt) : NaN;
    events.push({
      id: 'milestone-resubmitted',
      at: resubAt,
      sortTs: Number.isNaN(ts) ? 4 : ts,
      stageLabel: 'Subsanación y Reenvío',
      actorName: 'Departamento de Publicaciones',
      title: 'Ajustes aplicados y certificado reenviado a firma',
      detail: gd?.resolution_note || null,
      badgeLabel: 'Subsanación',
      badgeTone: 'info',
    });
  }

  const isIssued =
    statusLower === 'expedido' ||
    statusLower === 'atendido' ||
    Boolean(gd?.signed_at) ||
    Boolean(cert.file_url);
  const signedIso = gd?.signed_at || (isIssued ? cert.issue_date || '' : '');
  if (
    isIssued &&
    !wfHistory.some(
      (w) =>
        (signedIso && w.at === signedIso) ||
        (w.stage || '').toUpperCase().includes('EXPED') ||
        (w.stage || '').toUpperCase().includes('FIRMA'),
    )
  ) {
    const ts = signedIso ? Date.parse(signedIso) : NaN;
    events.push({
      id: 'milestone-signed',
      at: signedIso,
      sortTs: Number.isNaN(ts) ? Number.MAX_SAFE_INTEGER - 1 : ts,
      stageLabel: 'Firma Digital y Expedición',
      actorName: 'Autoridad Firmante Unisimón',
      title: 'Certificado firmado digitalmente y expedido',
      detail: gd?.verification_code
        ? `Código QR de verificación: ${gd.verification_code}`
        : null,
      badgeLabel: 'Aprobación',
      badgeTone: 'success',
    });
  }

  if (events.length === 0) {
    events.push({
      id: 'milestone-current',
      at: cert.issue_date || cert.created_at || '',
      sortTs: 1,
      stageLabel: 'Estado Actual',
      actorName: 'Departamento de Publicaciones',
      title: `Estado del certificado: ${formatCleanStatus(cert.status)}`,
      detail: cert.certificate_type,
      badgeLabel: formatCleanStatus(cert.status),
      badgeTone: resolveStatusTone(cert.status),
    });
  }

  return events.sort((a, b) => b.sortTs - a.sortTs);
}

function formatBookSubType(raw?: string | null): string {
  if (raw === 'libro_investigacion') return 'Libro de Investigación';
  if (raw === 'libro_compilatorio') return 'Libro Compilatorio';
  if (raw === 'libro_formacion') return 'Libro de Formación';
  if (raw === 'memorias') return 'Memorias con ISBN';
  return raw || 'Obra editorial';
}

function normalizeSearchText(raw?: string | null): string {
  return (raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function pickBestPrevManuscript(
  items: PreviousManuscriptItem[],
  targetService: ServiceKey,
): PreviousManuscriptItem | null {
  if (items.length === 0) return null;
  if (targetService === 'traduccion') {
    return (
      items.find(
        (m) => m.serviceSummary.hasSimilarity && !m.serviceSummary.hasTranslation,
      ) ?? items[0]
    );
  }
  if (targetService === 'apc') {
    return (
      items.find(
        (m) =>
          (m.serviceSummary.hasTranslation || m.serviceSummary.hasSimilarity) &&
          !m.serviceSummary.hasApc,
      ) ?? items[0]
    );
  }
  if (targetService === 'publicacion') {
    return (
      items.find(
        (m) =>
          (m.serviceSummary.hasApc ||
            m.serviceSummary.hasTranslation ||
            m.serviceSummary.hasSimilarity) &&
          !m.serviceSummary.inScopus,
      ) ?? items[0]
    );
  }
  return items[0];
}

function buildSolicitarHref(nextSvc: ServiceKey, nextTab?: TramiteTabKey): string {
  const params = new URLSearchParams();
  params.set('servicio', nextSvc);
  if (nextSvc === 'mis-tramites' && nextTab && nextTab !== 'articulos') {
    params.set('tramite', nextTab);
  }
  return `/solicitar?${params.toString()}`;
}

function SolicitarServiciosContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { profile, hasAccess } = useAuth();
  const canSeeMoney = canViewProfessorFinancialInvestment(profile?.role);
  const isStaffGestor = Boolean(
    profile?.role &&
      [
        'admin',
        'directora_metrik',
        'coord_proyectos',
        'gestor_mentoria',
        'editor_revista',
        'editor_libros',
        'admin_ojs',
        'asistente',
      ].includes(profile.role),
  );

  const urlQueryKey = searchParams.toString();
  const rawSvc = searchParams.get('servicio');
  const urlService: ServiceKey =
    rawSvc && (ALLOWED_SERVICES as readonly string[]).includes(rawSvc)
      ? (rawSvc as ServiceKey)
      : 'similitud';
  const rawTramite = searchParams.get('tramite');
  const urlTramiteTab: TramiteTabKey =
    rawTramite && (ALLOWED_TRAMITE_TABS as readonly string[]).includes(rawTramite)
      ? (rawTramite as TramiteTabKey)
      : 'articulos';

  const [overrideState, setOverrideState] = useState<{
    queryKey: string;
    service?: ServiceKey;
    tramite?: TramiteTabKey;
  } | null>(null);

  const activeService: ServiceKey =
    overrideState && overrideState.queryKey === urlQueryKey && overrideState.service
      ? overrideState.service
      : urlService;

  const tramitesTab: TramiteTabKey =
    overrideState && overrideState.queryKey === urlQueryKey && overrideState.tramite
      ? overrideState.tramite
      : urlTramiteTab;

  useEffect(() => {
    if (rawSvc === 'revista') {
      router.replace('/verificar-revista');
      return;
    }
    if (!rawSvc || !(ALLOWED_SERVICES as readonly string[]).includes(rawSvc)) {
      router.replace('/solicitar?servicio=similitud', { scroll: false });
    }
  }, [rawSvc, router]);

  const [loading, setLoading] = useState(true);
  const [docente, setDocente] = useState<DocenteProfile | null>(null);
  const [articles, setArticles] = useState<ScientificArticle[]>([]);
  const [previousManuscripts, setPreviousManuscripts] = useState<PreviousManuscriptItem[]>([]);
  const [mentoringList, setMentoringList] = useState<MentoringSessionItem[]>([]);
  const [certificatesList, setCertificatesList] = useState<CertificateSummaryItem[]>([]);
  const [bookSubmissionsList, setBookSubmissionsList] = useState<BookSubmissionItem[]>([]);

  // Autocompletado manual o de respaldo por nombre / grupo / cédula / correo (/api/public/researcher-portal)
  const [lookupDocOrEmail, setLookupDocOrEmail] = useState('');
  const [lookingUpResearcher, setLookingUpResearcher] = useState(false);
  const [showIdentityLookup, setShowIdentityLookup] = useState(false);
  const [lookupCandidates, setLookupCandidates] = useState<ResearcherCandidateOption[]>([]);

  // Campos de postulación de libro / capítulo (OMP)
  const [bookSubType, setBookSubType] = useState('libro_investigacion');
  const [bookTitle, setBookTitle] = useState('');
  const [bookProject, setBookProject] = useState('');
  const [bookSynopsis, setBookSynopsis] = useState('');
  const [bookCoauthors, setBookCoauthors] = useState('');
  const [bookPages, setBookPages] = useState('160');

  // Vincular a manuscrito previo vs. crear nuevo
  const [articleMode, setArticleMode] = useState<'new' | 'existing'>('new');
  const [selectedArticleId, setSelectedArticleId] = useState<string>('');
  const [selectedPrevKey, setSelectedPrevKey] = useState<string>('');
  const [prevSearchQuery, setPrevSearchQuery] = useState<string>('');

  // Metadatos compartidos del manuscrito (modo artículo nuevo)
  const [title, setTitle] = useState('');
  const [journalName, setJournalName] = useState('');
  const [issn, setIssn] = useState('');
  const [journalUrl, setJournalUrl] = useState('');
  const [publisher, setPublisher] = useState('');
  const [quartile, setQuartile] = useState<QuartileType>('Q1');
  const [language, setLanguage] = useState('Inglés');
  const [hasStudents, setHasStudents] = useState(false);
  const [studentNames, setStudentNames] = useState('');
  const [shieldVerdict, setShieldVerdict] = useState<JournalLossShieldVerdict | null>(null);
  const [translationRiskAccepted, setTranslationRiskAccepted] = useState(false);

  // Campos específicos por servicio de artículo
  const [transType, setTransType] = useState('Traducción + Edición');
  const [currency, setCurrency] = useState('USD');
  const [invoiceAmount, setInvoiceAmount] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [correspondingIsUSB, setCorrespondingIsUSB] = useState(true);
  const [pubStage, setPubStage] = useState('PUBLICADO');
  const [pubYear, setPubYear] = useState(String(new Date().getFullYear()));
  const [doi, setDoi] = useState('');
  const [eidScopus, setEidScopus] = useState('');
  const [publicUrl, setPublicUrl] = useState('');
  const [notes, setNotes] = useState('');

  // Campos de mentoría
  const [mentoringTopic, setMentoringTopic] = useState(
    'Estrategia de publicación en revista Q1 / Q2 Scopus',
  );
  const [mentoringMethod, setMentoringMethod] = useState('Teams');
  const [mentoringDate, setMentoringDate] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [mentoringNotes, setMentoringNotes] = useState('');

  // Carga de soportes adjuntos
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [uploadedFiles, setUploadedFiles] = useState<Record<string, UploadedFileInfo>>({});

  // Estado de radicación y feedback
  const [submitting, setSubmitting] = useState(false);
  const [lookingUpJournal, setLookingUpJournal] = useState(false);
  const [journalDiscontinuedWarning, setJournalDiscontinuedWarning] = useState<string | null>(
    null,
  );
  const [lookingUpDoi, setLookingUpDoi] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [lastRadicadoCode, setLastRadicadoCode] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Sheet de detalle para expedientes de artículos en Mis Trámites
  const effectivePreviousManuscripts = useMemo<PreviousManuscriptItem[]>(() => {
    const existingOpIds = new Set<string>();
    for (const pm of previousManuscripts) {
      if (pm.operationalArticleId) existingOpIds.add(pm.operationalArticleId);
    }
    const missingOps: PreviousManuscriptItem[] = [];
    for (const a of articles) {
      if (existingOpIds.has(a.id)) continue;
      missingOps.push({
        key: `op:${a.id}`,
        sourceKind: 'operativo',
        operationalArticleId: a.id,
        sourceRecordId: a.id,
        code: a.articleCode,
        title: a.title,
        originalTitle: a.originalTitle || null,
        journalName: a.journalName || null,
        publisher: a.publisher || null,
        issn: a.issn || null,
        quartile: a.quartile || null,
        language: a.language || 'Inglés',
        year: a.year,
        serviceSummary: {
          hasSimilarity: Boolean(a.similarityService?.active),
          similarityPct: a.similarityService?.latestPercentage ?? null,
          similarityStatus: a.similarityService?.status || null,
          hasTranslation: Boolean(a.translationService?.active),
          unisilCode: a.translationService?.unisilCode || null,
          translationStatus: a.translationService?.status || null,
          translationFeeUsd: null,
          translationWordCount: a.translationService?.wordCount ?? null,
          hasApc: Boolean(a.apcService?.active),
          apcStatus: a.apcService?.status || null,
          inScopus: Boolean(a.publicationReport?.eidScopus),
          publicationStatus: a.publicationReport?.status || null,
          doi: a.publicationReport?.doi || null,
        },
        linkRefs: {
          simId: a.simId || null,
          transId: a.transId || null,
          historicoDossierId: a.historicoDossierId || null,
        },
      });
    }
    return missingOps.length > 0
      ? [...missingOps, ...previousManuscripts]
      : previousManuscripts;
  }, [articles, previousManuscripts]);

  const articleDiagnosticsMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof extractArticleServiceActionRequired>>();
    for (const a of articles) {
      map.set(a.id, extractArticleServiceActionRequired(a));
    }
    return map;
  }, [articles]);

  const articlesWithSubsanacion = useMemo(
    () =>
      articles.filter(
        (a) => articleDiagnosticsMap.get(a.id)?.hasSubsanacionPending === true,
      ),
    [articleDiagnosticsMap, articles],
  );

  const applyPrevManuscriptFields = useCallback(
    (
      item: PreviousManuscriptItem,
      targetService: ServiceKey,
      sourceArticles?: ScientificArticle[],
    ) => {
      setJournalDiscontinuedWarning(null);
      setShieldVerdict(null);
      setTranslationRiskAccepted(false);
      setSelectedPrevKey(item.key);
      setSelectedArticleId(item.operationalArticleId || '');
      setTitle(item.title || '');
      setJournalName(
        item.journalName &&
          item.journalName !== 'Por definir' &&
          item.journalName !== 'Por definir / En selección'
          ? item.journalName
          : '',
      );
      setPublisher(item.publisher || '');
      setIssn(item.issn || '');
      const itemWithOptionalUrl = item as PreviousManuscriptItem & {
        journalUrl?: string | null;
      };
      const matchedOpArticle = item.operationalArticleId
        ? (sourceArticles ?? articles).find((a) => a.id === item.operationalArticleId)
        : undefined;
      setJournalUrl(
        (itemWithOptionalUrl.journalUrl || matchedOpArticle?.journalUrl || '').trim(),
      );
      setQuartile(item.quartile || 'Q1');
      setLanguage(
        (targetService === 'apc' || targetService === 'publicacion') &&
          item.serviceSummary.hasTranslation
          ? 'Inglés'
          : item.language || 'Inglés',
      );
      if (item.serviceSummary.doi) {
        setDoi((prev) => (prev ? prev : item.serviceSummary.doi || ''));
      }
      if (matchedOpArticle) {
        setCorrespondingIsUSB(matchedOpArticle.correspondingAuthorIsUSB ?? true);
        setHasStudents(Boolean(matchedOpArticle.hasStudentCoauthors));
        setStudentNames(matchedOpArticle.studentNames || '');
        if (matchedOpArticle.translationService?.serviceType) {
          setTransType(matchedOpArticle.translationService.serviceType);
        }
        if (matchedOpArticle.apcService?.invoiceNumber) {
          setInvoiceNumber(matchedOpArticle.apcService.invoiceNumber);
        }
        if (matchedOpArticle.apcService?.currency) {
          setCurrency(matchedOpArticle.apcService.currency);
        }
        if (canSeeMoney && matchedOpArticle.apcService?.invoiceAmountOriginal != null) {
          setInvoiceAmount(String(matchedOpArticle.apcService.invoiceAmountOriginal));
        }
        if (matchedOpArticle.publicationReport?.doi) {
          setDoi(matchedOpArticle.publicationReport.doi);
        }
        if (matchedOpArticle.publicationReport?.eidScopus) {
          setEidScopus(matchedOpArticle.publicationReport.eidScopus);
        }
        if (matchedOpArticle.publicationReport?.publicUrl) {
          setPublicUrl(matchedOpArticle.publicationReport.publicUrl);
        }
        if (matchedOpArticle.publicationReport?.publicationYear) {
          setPubYear(String(matchedOpArticle.publicationReport.publicationYear));
        }
        if (
          matchedOpArticle.publicationReport?.articleStage &&
          matchedOpArticle.publicationReport.articleStage !== 'EN_PREPARACION'
        ) {
          setPubStage(matchedOpArticle.publicationReport.articleStage);
        }
      }
    },
    [articles, canSeeMoney],
  );

  const syncServiceDefaultsWithManuscripts = useCallback(
    (
      nextPrevList: PreviousManuscriptItem[],
      targetService: ServiceKey,
      sourceArticles?: ScientificArticle[],
    ) => {
      if (
        (targetService === 'traduccion' ||
          targetService === 'apc' ||
          targetService === 'publicacion') &&
        nextPrevList.length > 0
      ) {
        setArticleMode('existing');
        const candidate = pickBestPrevManuscript(nextPrevList, targetService);
        if (candidate) {
          applyPrevManuscriptFields(candidate, targetService, sourceArticles);
        }
      } else if (targetService === 'similitud') {
        setArticleMode('new');
      } else if (nextPrevList.length === 0) {
        setArticleMode('new');
        setSelectedPrevKey('');
        setSelectedArticleId('');
      }
    },
    [applyPrevManuscriptFields],
  );

  const loadWorkspace = useCallback(
    async (options?: {
      targetService?: ServiceKey;
      preferredArticleId?: string;
      fallbackIdentity?: { docId?: string; email?: string };
    }) => {
      setLoading(true);
      try {
        const fbDoc = options?.fallbackIdentity?.docId?.trim() || '';
        const fbEmail = options?.fallbackIdentity?.email?.trim() || '';
        const staffParams = new URLSearchParams();
        if (fbDoc) staffParams.set('docId', fbDoc);
        if (fbEmail) staffParams.set('email', fbEmail);
        const dsUrl =
          staffParams.toString().length > 0
            ? `/api/docente-services?${staffParams.toString()}`
            : '/api/docente-services';

        const res = await fetch(dsUrl, { cache: 'no-store' });
        if (res.ok) {
          const data = (await res.json()) as DocenteServicesGetResponse;
          const nextArticles = data.articles || [];
          const nextPrev = data.previousManuscripts || [];
          setDocente(data.docente || null);
          setArticles(nextArticles);
          setPreviousManuscripts(nextPrev);
          setMentoringList(data.mentoring || []);
          setCertificatesList(data.certificates || []);
          setBookSubmissionsList(data.bookSubmissions || []);
          if (!data.docente?.docId && !fbDoc && !fbEmail) {
            setShowIdentityLookup(true);
          }

          if (options?.preferredArticleId) {
            const preferred = nextPrev.find(
              (m) => m.operationalArticleId === options.preferredArticleId,
            );
            if (preferred) {
              setSelectedPrevKey(preferred.key);
              setSelectedArticleId(preferred.operationalArticleId || '');
            }
          } else if (options?.targetService) {
            syncServiceDefaultsWithManuscripts(nextPrev, options.targetService, nextArticles);
          } else if (nextArticles.length > 0) {
            setSelectedArticleId((prev) => prev || nextArticles[0].id);
          }
          return;
        }

        // Respaldo cuando el investigador consultó por cédula/correo sin sesión iniciada
        if (fbDoc || fbEmail) {
          const query = fbDoc
            ? `doc_id=${encodeURIComponent(fbDoc)}`
            : `email=${encodeURIComponent(fbEmail)}`;
          const portalRes = await fetch(`/api/public/researcher-portal?${query}`, {
            cache: 'no-store',
          });
          if (portalRes.ok) {
            const portalData = (await portalRes.json()) as ResearcherLookupResponse;
            const nextArticles = portalData.articles || [];
            const nextPrev = portalData.previousManuscripts || [];
            setArticles(nextArticles);
            setPreviousManuscripts(nextPrev);

            if (options?.preferredArticleId) {
              const preferred = nextPrev.find(
                (m) => m.operationalArticleId === options.preferredArticleId,
              );
              if (preferred) {
                setSelectedPrevKey(preferred.key);
                setSelectedArticleId(preferred.operationalArticleId || '');
              }
            } else if (options?.targetService) {
              syncServiceDefaultsWithManuscripts(nextPrev, options.targetService, nextArticles);
            }
          }
        }
      } finally {
        setLoading(false);
      }
    },
    [syncServiceDefaultsWithManuscripts],
  );

  // Carga inicial diferida asíncronamente (cumple react-hooks/set-state-in-effect)
  const initialServiceRef = useRef<ServiceKey>(urlService);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadWorkspace({ targetService: initialServiceRef.current });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadWorkspace]);

  // Sheets de detalle para expedientes de artículos y certificados en Mis Trámites
  const [detailArticle, setDetailArticle] = useState<ScientificArticle | null>(null);
  const [auditStageFilter, setAuditStageFilter] =
    useState<ArticleAuditStageFilter>('TODOS');
  const [detailCertificate, setDetailCertificate] =
    useState<CertificateSummaryItem | null>(null);

  const selectService = useCallback(
    (next: ServiceKey, nextTab?: TramiteTabKey) => {
      const resolvedTab = nextTab ?? tramitesTab;
      setOverrideState({
        queryKey: urlQueryKey,
        service: next,
        tramite: next === 'mis-tramites' ? resolvedTab : undefined,
      });
      router.replace(buildSolicitarHref(next, resolvedTab), { scroll: false });
      setSuccessMsg(null);
      setLastRadicadoCode(null);
      setErrorMsg(null);
      setJournalDiscontinuedWarning(null);
      setShieldVerdict(null);
      setTranslationRiskAccepted(false);

      if (
        (next === 'traduccion' || next === 'apc' || next === 'publicacion') &&
        effectivePreviousManuscripts.length > 0
      ) {
        setArticleMode('existing');
        const subsanarOp = effectivePreviousManuscripts.find(
          (m) =>
            m.operationalArticleId !== null &&
            articleDiagnosticsMap
              .get(m.operationalArticleId)
              ?.items.some((it) => it.kind === 'SUBSANAR' && it.serviceKey === next),
        );
        const candidate =
          subsanarOp ?? pickBestPrevManuscript(effectivePreviousManuscripts, next);
        if (candidate) {
          applyPrevManuscriptFields(candidate, next);
        }
      } else if (next === 'similitud') {
        setArticleMode('new');
        if (articleMode === 'existing' || selectedPrevKey !== '') {
          setSelectedPrevKey('');
          setSelectedArticleId('');
          setTitle('');
          setJournalName('');
          setPublisher('');
          setIssn('');
          setJournalUrl('');
          setQuartile('Q1');
          setLanguage('Inglés');
        }
      }
    },
    [
      applyPrevManuscriptFields,
      articleDiagnosticsMap,
      articleMode,
      effectivePreviousManuscripts,
      router,
      selectedPrevKey,
      tramitesTab,
      urlQueryKey,
    ],
  );

  const selectTramitesTab = useCallback(
    (nextTab: TramiteTabKey) => {
      setOverrideState({
        queryKey: urlQueryKey,
        service: 'mis-tramites',
        tramite: nextTab,
      });
      router.replace(buildSolicitarHref('mis-tramites', nextTab), { scroll: false });
    },
    [router, urlQueryKey],
  );

  const handleArticleModeChange = useCallback(
    (nextMode: 'existing' | 'new') => {
      setArticleMode(nextMode);
      setJournalDiscontinuedWarning(null);
      setShieldVerdict(null);
      setTranslationRiskAccepted(false);
      if (nextMode === 'existing') {
        const subsanarOp = effectivePreviousManuscripts.find(
          (m) =>
            m.operationalArticleId !== null &&
            articleDiagnosticsMap
              .get(m.operationalArticleId)
              ?.items.some((it) => it.kind === 'SUBSANAR' && it.serviceKey === activeService),
        );
        const candidate =
          effectivePreviousManuscripts.find((m) => m.key === selectedPrevKey) ??
          subsanarOp ??
          pickBestPrevManuscript(effectivePreviousManuscripts, activeService);
        if (candidate) {
          applyPrevManuscriptFields(candidate, activeService);
        }
      } else {
        setSelectedPrevKey('');
        setSelectedArticleId('');
        setTitle('');
        setJournalName('');
        setPublisher('');
        setIssn('');
        setJournalUrl('');
        setQuartile('Q1');
        setLanguage('Inglés');
      }
    },
    [
      activeService,
      applyPrevManuscriptFields,
      articleDiagnosticsMap,
      effectivePreviousManuscripts,
      selectedPrevKey,
    ],
  );

  const activateServiceForOperativeArticle = useCallback(
    (art: ScientificArticle, explicitServiceKey?: ArticleOperativeServiceKey) => {
      const actionReq =
        articleDiagnosticsMap.get(art.id) ?? extractArticleServiceActionRequired(art);
      const nextSvc: ArticleOperativeServiceKey =
        explicitServiceKey ??
        actionReq.primarySubsanarServiceKey ??
        (!art.similarityService.active
          ? 'similitud'
          : !art.translationService.active
            ? 'traduccion'
            : !art.apcService.active
              ? 'apc'
              : 'publicacion');

      setOverrideState({ queryKey: urlQueryKey, service: nextSvc });
      router.replace(buildSolicitarHref(nextSvc), { scroll: false });
      setSuccessMsg(null);
      setLastRadicadoCode(null);
      setErrorMsg(null);
      setJournalDiscontinuedWarning(null);
      setShieldVerdict(null);
      setTranslationRiskAccepted(false);
      setPrevSearchQuery('');
      setUploadedFiles({});
      setArticleMode('existing');

      const matchingPrev = effectivePreviousManuscripts.find(
        (m) => m.operationalArticleId === art.id || m.key === `op:${art.id}`,
      );
      if (matchingPrev) {
        applyPrevManuscriptFields(matchingPrev, nextSvc);
      }
      setSelectedPrevKey(matchingPrev ? matchingPrev.key : `op:${art.id}`);
      setSelectedArticleId(art.id);
      setTitle(art.title || '');
      setJournalName(
        art.journalName &&
          art.journalName !== 'Por definir' &&
          art.journalName !== 'Por definir / En selección'
          ? art.journalName
          : '',
      );
      setPublisher(art.publisher || art.apcService?.beneficiaryPublisher || '');
      setIssn(art.issn || '');
      setJournalUrl(art.journalUrl || '');
      setQuartile(art.quartile || 'Q1');
      setLanguage(art.language || 'Inglés');
      setCorrespondingIsUSB(art.correspondingAuthorIsUSB ?? true);
      setHasStudents(Boolean(art.hasStudentCoauthors));
      setStudentNames(art.studentNames || '');
      if (art.translationService?.serviceType) {
        setTransType(art.translationService.serviceType);
      }
      if (art.apcService?.invoiceNumber) {
        setInvoiceNumber(art.apcService.invoiceNumber);
      }
      if (art.apcService?.currency) {
        setCurrency(art.apcService.currency);
      }
      if (canSeeMoney && art.apcService?.invoiceAmountOriginal != null) {
        setInvoiceAmount(String(art.apcService.invoiceAmountOriginal));
      }
      if (art.publicationReport?.doi) {
        setDoi(art.publicationReport.doi);
      }
      if (art.publicationReport?.eidScopus) {
        setEidScopus(art.publicationReport.eidScopus);
      }
      if (art.publicationReport?.publicUrl) {
        setPublicUrl(art.publicationReport.publicUrl);
      }
      if (art.publicationReport?.publicationYear) {
        setPubYear(String(art.publicationReport.publicationYear));
      }
      if (
        art.publicationReport?.articleStage &&
        art.publicationReport.articleStage !== 'EN_PREPARACION'
      ) {
        setPubStage(art.publicationReport.articleStage);
      }
    },
    [
      applyPrevManuscriptFields,
      articleDiagnosticsMap,
      canSeeMoney,
      effectivePreviousManuscripts,
      router,
      urlQueryKey,
    ],
  );

  const handleSelectLookupCandidate = async (cand: ResearcherCandidateOption) => {
    setLookupCandidates([]);
    setShowIdentityLookup(false);
    setLookupDocOrEmail('');
    await loadWorkspace({
      targetService: activeService,
      fallbackIdentity: { docId: cand.docId, email: cand.email },
    });
    toast.success(`Investigador seleccionado: ${cand.name}`);
  };

  const handleLookupResearcherIdentity = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    const raw = lookupDocOrEmail.trim();
    if (!raw) return;
    setLookingUpResearcher(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/public/researcher-portal?search=${encodeURIComponent(raw)}`,
      );
      const data = (await res.json()) as ResearcherLookupResponse;
      if (Array.isArray(data.candidates) && data.candidates.length > 1 && !data.researcher) {
        setLookupCandidates(data.candidates);
        return;
      }
      if (!res.ok || !data.researcher) {
        setLookupCandidates([]);
        setErrorMsg(data.error || 'No fue posible consultar el perfil del investigador.');
        return;
      }
      setLookupCandidates([]);
      const r = data.researcher;
      if (isStaffGestor && (r.docId || r.email)) {
        setShowIdentityLookup(false);
        await loadWorkspace({
          targetService: activeService,
          fallbackIdentity: { docId: r.docId, email: r.email },
        });
        toast.success(`Perfil institucional cargado: ${r.name}`);
        return;
      }
      setDocente((prev) => ({
        docId: r.docId || prev?.docId || '',
        name: r.name || prev?.name || 'Investigador Unisimón',
        email: r.email || prev?.email || '',
        campus: r.campus || prev?.campus || 'Barranquilla',
        faculty: r.faculty || prev?.faculty || 'Ciencias de la Salud',
        program: r.program || prev?.program || '',
        groupName: r.groupName || prev?.groupName || '',
        groupCode: r.groupCode || prev?.groupCode || '',
        mincienciasCategory: r.mincienciasCategory || prev?.mincienciasCategory || '',
        orcid: prev?.orcid || '',
        scopusAuthorId: prev?.scopusAuthorId || '',
        assignedProfessionalName:
          r.assignedProfessionalName || prev?.assignedProfessionalName || 'Equipo Editorial',
        assignedProfessionalEmail:
          r.assignedProfessionalEmail || prev?.assignedProfessionalEmail || '',
      }));
      const nextArticles = data.articles || [];
      const nextPrev = data.previousManuscripts || [];
      setArticles(nextArticles);
      setPreviousManuscripts(nextPrev);
      if (nextArticles.length > 0) {
        setSelectedArticleId((prev) => prev || nextArticles[0].id);
      }
      syncServiceDefaultsWithManuscripts(nextPrev, activeService, nextArticles);
      setShowIdentityLookup(false);
      toast.success(
        r.foundInDb
          ? `Perfil institucional verificado: ${r.name}`
          : 'Datos de contacto actualizados para esta solicitud.',
      );
    } catch {
      setErrorMsg('Error de red al consultar la base institucional de investigadores.');
    } finally {
      setLookingUpResearcher(false);
    }
  };

  const handleUploadFile = async (key: string, file: File) => {
    setUploadingKey(key);
    setErrorMsg(null);
    try {
      const fd = new FormData();
      fd.append('article_code', 'solicitud');
      fd.append('kind', key);
      fd.append('file', file);
      const res = await fetch('/api/public/researcher-portal', { method: 'POST', body: fd });
      const data = (await res.json()) as { url?: string; fileName?: string; error?: string };
      if (!res.ok || !data.url || !data.fileName) {
        setErrorMsg(data.error || 'No se pudo cargar el archivo.');
        return;
      }
      setUploadedFiles((prev) => ({
        ...prev,
        [key]: { url: data.url!, fileName: data.fileName! },
      }));
      toast.success(`Soporte adjunto cargado: ${data.fileName}`);
    } finally {
      setUploadingKey(null);
    }
  };

  const handleLookupJournalMeta = async () => {
    const q = (issn || journalName).trim();
    if (!q) return;
    setLookingUpJournal(true);
    try {
      const res = await fetch(
        `/api/live-sync?action=lookup-journal&query=${encodeURIComponent(q)}`,
      );
      const j = (await res.json()) as {
        found?: boolean;
        title?: string;
        publisher?: string;
        issnOnline?: string;
        issnPrint?: string;
        quartile?: string;
        inScopus?: boolean;
        scopusActive?: boolean;
        scopusDiscontinuedWarning?: string | null;
      };
      if (res.ok && j?.found) {
        if (j.title) setJournalName(j.title);
        if (j.publisher) setPublisher(j.publisher);
        if (j.issnOnline || j.issnPrint) setIssn(j.issnOnline || j.issnPrint || '');
        if (j.quartile && ['Q1', 'Q2', 'Q3', 'Q4', 'S/C'].includes(j.quartile)) {
          setQuartile(j.quartile as QuartileType);
        }
        if (
          j.scopusDiscontinuedWarning ||
          (j.inScopus === true && j.scopusActive === false)
        ) {
          setJournalDiscontinuedWarning(
            j.scopusDiscontinuedWarning ||
              'Esta revista figura descontinuada o sin cobertura activa en Elsevier Scopus.',
          );
          toast.error('Alerta: Esta revista figura descontinuada en Scopus.');
        } else {
          setJournalDiscontinuedWarning(null);
          toast.success('Metadatos de revista sincronizados desde SCImago / Scopus.');
        }
      } else {
        setJournalDiscontinuedWarning(null);
        toast.info('No se encontraron coincidencias automáticas para ese ISSN o título.');
      }
    } finally {
      setLookingUpJournal(false);
    }
  };

  const handleLookupArticleByDoi = async () => {
    const q = (doi || eidScopus).trim();
    if (!q) return;
    setLookingUpDoi(true);
    try {
      const res = await fetch(
        `/api/live-sync?action=lookup-article&query=${encodeURIComponent(q)}`,
      );
      const meta = (await res.json()) as {
        found?: boolean;
        title?: string;
        journalName?: string;
        publisher?: string;
        issn?: string;
        year?: string | number;
        doi?: string;
        eid?: string;
      };
      if (res.ok && meta?.found) {
        if (meta.title) setTitle(meta.title);
        if (meta.journalName || meta.issn) {
          setJournalDiscontinuedWarning(null);
        }
        if (meta.journalName) setJournalName(meta.journalName);
        if (meta.publisher) setPublisher(meta.publisher);
        if (meta.issn) setIssn(meta.issn);
        if (meta.year) setPubYear(String(meta.year));
        if (meta.doi) setDoi(meta.doi);
        if (meta.eid) setEidScopus(meta.eid);
        toast.success('Metadatos del artículo autocompletados desde DOI / Scopus.');
      } else {
        toast.info('No se encontraron metadatos indexados para ese DOI o EID.');
      }
    } finally {
      setLookingUpDoi(false);
    }
  };

  const selectedPrevItem = useMemo<PreviousManuscriptItem | null>(
    () =>
      effectivePreviousManuscripts.find((item) => item.key === selectedPrevKey) ??
      (selectedArticleId
        ? effectivePreviousManuscripts.find(
            (item) => item.operationalArticleId === selectedArticleId,
          )
        : undefined) ??
      (effectivePreviousManuscripts.length > 0 ? effectivePreviousManuscripts[0] : null),
    [effectivePreviousManuscripts, selectedArticleId, selectedPrevKey],
  );

  const selectedOperativeArticle = useMemo<ScientificArticle | null>(() => {
    if (articleMode !== 'existing') return null;
    const opId =
      selectedPrevItem?.operationalArticleId ||
      (selectedPrevKey.startsWith('op:') ? selectedPrevKey.slice(3) : '') ||
      selectedArticleId;
    if (!opId) return null;
    return articles.find((a) => a.id === opId) ?? null;
  }, [articleMode, articles, selectedArticleId, selectedPrevItem, selectedPrevKey]);

  const activeServiceDiagnostic = useMemo<ArticleServiceDiagnosticItem | null>(() => {
    if (!selectedOperativeArticle) return null;
    if (
      activeService !== 'similitud' &&
      activeService !== 'traduccion' &&
      activeService !== 'apc' &&
      activeService !== 'publicacion'
    ) {
      return null;
    }
    const diag =
      articleDiagnosticsMap.get(selectedOperativeArticle.id) ??
      extractArticleServiceActionRequired(selectedOperativeArticle);
    return diag.items.find((it) => it.serviceKey === activeService) ?? null;
  }, [activeService, articleDiagnosticsMap, selectedOperativeArticle]);

  const isActiveServiceTerminallyRejected = useMemo<boolean>(() => {
    if (!selectedOperativeArticle) return false;
    if (activeService === 'similitud') {
      return isTerminalRejectedServiceStatus(
        'SIMILITUD',
        selectedOperativeArticle.similarityService?.status,
      );
    }
    if (activeService === 'traduccion') {
      return isTerminalRejectedServiceStatus(
        'TRADUCCION',
        selectedOperativeArticle.translationService?.status,
      );
    }
    if (activeService === 'apc') {
      return isTerminalRejectedServiceStatus(
        'APC',
        selectedOperativeArticle.apcService?.status,
      );
    }
    return false;
  }, [activeService, selectedOperativeArticle]);

  const filteredPrevManuscripts = useMemo(() => {
    const q = normalizeSearchText(prevSearchQuery);
    if (!q) return effectivePreviousManuscripts;
    return effectivePreviousManuscripts.filter(
      (item) =>
        normalizeSearchText(item.title).includes(q) ||
        normalizeSearchText(item.originalTitle).includes(q) ||
        normalizeSearchText(item.code).includes(q) ||
        normalizeSearchText(item.journalName).includes(q) ||
        normalizeSearchText(item.serviceSummary.unisilCode).includes(q),
    );
  }, [effectivePreviousManuscripts, prevSearchQuery]);

  const handleSubmitArticleService = async (e: FormEvent) => {
    e.preventDefault();
    if (!docente) {
      setErrorMsg(
        'Identifica primero tu perfil docente con tu número de cédula o correo @unisimon.edu.co.',
      );
      setShowIdentityLookup(true);
      return;
    }
    if (!title.trim()) {
      setErrorMsg('Ingresa el título del artículo o manuscrito.');
      return;
    }
    if (
      isActiveServiceTerminallyRejected ||
      activeServiceDiagnostic?.kind === 'RECHAZADO'
    ) {
      setErrorMsg(
        `Esta solicitud fue cerrada definitivamente sobre el expediente ${selectedOperativeArticle?.articleCode || ''}. Contacta a tu profesional asignado(a) para recibir orientación.`,
      );
      return;
    }
    if (
      activeService === 'apc' &&
      (journalDiscontinuedWarning || shieldVerdict?.shieldTier === 'ROJO_BLOQUEO')
    ) {
      setErrorMsg(
        `No es posible radicar solicitud de Pago APC: ${
          shieldVerdict?.shieldReason ||
          journalDiscontinuedWarning ||
          'la revista destino presenta bloqueo preventivo en el Escudo Anti-Pérdida.'
        } Evalúa una revista con cobertura vigente en /verificar-revista.`,
      );
      return;
    }
    if (
      activeService === 'traduccion' &&
      shieldVerdict?.shieldTier === 'ROJO_BLOQUEO' &&
      !translationRiskAccepted
    ) {
      setErrorMsg(
        'Para continuar con la solicitud de Traducción hacia una fuente con bloqueo preventivo en Scopus, debes marcar la confirmación expresa de responsabilidad.',
      );
      return;
    }
    setErrorMsg(null);
    setSuccessMsg(null);
    setLastRadicadoCode(null);
    setSubmitting(true);

    const svcEnum =
      activeService === 'similitud'
        ? 'SIMILITUD'
        : activeService === 'traduccion'
          ? 'TRADUCCION'
          : activeService === 'apc'
            ? 'APC'
            : 'REPORTE_METRIK';

    try {
      // Caso A: Antecedente con expediente operativo existente -> activate_or_update_service
      const resolvedOperationalArticleId =
        articleMode === 'existing'
          ? selectedPrevItem?.operationalArticleId || selectedOperativeArticle?.id || null
          : null;
      if (articleMode === 'existing' && resolvedOperationalArticleId !== null) {
        const body: Record<string, unknown> = {
          action: 'activate_or_update_service',
          articleId: resolvedOperationalArticleId,
          service: svcEnum,
          title: title.trim(),
          language,
          journalName: journalName.trim(),
          publisher: publisher.trim(),
          issn: issn.trim(),
          journalUrl: journalUrl.trim(),
          quartile,
          authorNotes: notes,
          observations: notes,
        };
        if (svcEnum === 'SIMILITUD') {
          body.manuscriptUrl = uploadedFiles.manuscript?.url;
          body.manuscriptName = uploadedFiles.manuscript?.fileName;
        } else if (svcEnum === 'TRADUCCION') {
          body.serviceType = transType;
          body.manuscriptUrl = uploadedFiles.manuscript?.url;
          body.manuscriptName = uploadedFiles.manuscript?.fileName;
          body.translationRiskAccepted =
            shieldVerdict?.shieldTier === 'ROJO_BLOQUEO' ? translationRiskAccepted : undefined;
        } else if (svcEnum === 'APC') {
          body.beneficiaryPublisher = publisher.trim() || journalName.trim();
          body.invoiceNumber = invoiceNumber.trim();
          body.currency = currency;
          body.invoiceAmountOriginal = invoiceAmount;
          body.acceptanceLetterUrl = uploadedFiles.acceptance_letter?.url;
          body.acceptanceLetterName = uploadedFiles.acceptance_letter?.fileName;
          body.invoiceFileUrl = uploadedFiles.apc_invoice?.url;
          body.invoiceFileName = uploadedFiles.apc_invoice?.fileName;
          body.pg01TransferFileUrl = uploadedFiles.pg01_transfer?.url;
          body.pg01TransferFileName = uploadedFiles.pg01_transfer?.fileName;
        } else if (svcEnum === 'REPORTE_METRIK') {
          body.articleStage = pubStage;
          body.publicationYear = pubYear;
          body.doi = doi.trim();
          body.eidScopus = eidScopus.trim();
          body.publicUrl = publicUrl.trim();
          body.publishedPdfUrl = uploadedFiles.published_pdf?.url;
          body.publishedPdfName = uploadedFiles.published_pdf?.fileName;
        }

        const res = await fetch('/api/public/researcher-portal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        const data = (await res.json()) as {
          article?: {
            id?: string;
            articleCode: string;
            assignedProfessionalName: string;
          };
          error?: string;
        };
        if (!res.ok || !data.article) {
          setErrorMsg(
            data.error || 'No se pudo radicar el servicio sobre el artículo seleccionado.',
          );
          return;
        }
        setLastRadicadoCode(data.article.articleCode);
        setSuccessMsg(
          `Solicitud de ${svcEnum} registrada exitosamente sobre el expediente ${data.article.articleCode}. Atiende: ${data.article.assignedProfessionalName}.`,
        );
        setNotes('');
        setUploadedFiles({});
        setJournalDiscontinuedWarning(null);
        setTranslationRiskAccepted(false);
        void loadWorkspace({
          preferredArticleId: data.article.id || resolvedOperationalArticleId,
          fallbackIdentity: { docId: docente.docId, email: docente.email },
        });
      } else {
        // Caso B (antecedente de Compilatio, UNISIL-* o histórico con operationalArticleId === null)
        // o Modo 'new' (manuscrito sin trámite previo)
        const isMaterializingPrevious =
          articleMode === 'existing' &&
          selectedPrevItem !== null &&
          selectedPrevItem.operationalArticleId === null;

        const payload: Record<string, unknown> = {
          action: 'create_article',
          docId: docente.docId,
          authorName: docente.name,
          authorEmail: docente.email || `${docente.docId || 'docente'}@unisimon.edu.co`,
          scopusAuthorId: docente.scopusAuthorId || '',
          orcid: docente.orcid || '',
          campus: docente.campus || 'Barranquilla',
          faculty: docente.faculty || 'Ciencias de la Salud',
          program: docente.program || '',
          groupCode: docente.groupCode || '',
          groupName: docente.groupName || '',
          mincienciasCategory: docente.mincienciasCategory || '',
          correspondingAuthorName: docente.name,
          correspondingAuthorIsUSB: correspondingIsUSB,
          hasStudentCoauthors: hasStudents,
          studentNames,
          title: title.trim(),
          language,
          journalName: journalName.trim() || 'Por definir / En selección',
          publisher: publisher.trim(),
          issn: issn.trim(),
          journalUrl: journalUrl.trim(),
          indexing: 'Scopus',
          quartile,
          isOpenAccess: true,
          initialService: svcEnum,
          translationServiceType: transType,
          translationRiskAccepted:
            svcEnum === 'TRADUCCION' && shieldVerdict?.shieldTier === 'ROJO_BLOQUEO'
              ? translationRiskAccepted
              : undefined,
          articleStage: pubStage,
          publicationYear: pubYear,
          doi: doi.trim(),
          eidScopus: eidScopus.trim(),
          publicUrl: publicUrl.trim(),
          invoiceNumber: invoiceNumber.trim(),
          currency,
          invoiceAmountOriginal: invoiceAmount,
          serviceNotes: notes,
          manuscriptUrl: uploadedFiles.manuscript?.url,
          manuscriptName: uploadedFiles.manuscript?.fileName,
          acceptanceLetterUrl: uploadedFiles.acceptance_letter?.url,
          acceptanceLetterName: uploadedFiles.acceptance_letter?.fileName,
          invoiceFileUrl: uploadedFiles.apc_invoice?.url,
          invoiceFileName: uploadedFiles.apc_invoice?.fileName,
          pg01TransferFileUrl: uploadedFiles.pg01_transfer?.url,
          pg01TransferFileName: uploadedFiles.pg01_transfer?.fileName,
          publishedPdfUrl: uploadedFiles.published_pdf?.url,
          publishedPdfName: uploadedFiles.published_pdf?.fileName,
        };

        if (isMaterializingPrevious && selectedPrevItem) {
          payload.linkedPrevious = {
            sourceKind: selectedPrevItem.sourceKind,
            sourceRecordId: selectedPrevItem.sourceRecordId,
            code: selectedPrevItem.code,
            originalTitle: selectedPrevItem.originalTitle || selectedPrevItem.title,
            simId: selectedPrevItem.linkRefs.simId || null,
            transId: selectedPrevItem.linkRefs.transId || null,
            historicoDossierId: selectedPrevItem.linkRefs.historicoDossierId || null,
            similarityPct: selectedPrevItem.serviceSummary.similarityPct,
            similarityStatus: selectedPrevItem.serviceSummary.similarityStatus,
            unisilCode: selectedPrevItem.serviceSummary.unisilCode,
            translationStatus: selectedPrevItem.serviceSummary.translationStatus,
            translationFeeUsd: selectedPrevItem.serviceSummary.translationFeeUsd,
            translationWordCount: selectedPrevItem.serviceSummary.translationWordCount,
          };
        }

        const res = await fetch('/api/public/researcher-portal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as {
          article?: {
            id?: string;
            articleCode: string;
            assignedProfessionalName: string;
            assignedArea: string;
          };
          error?: string;
        };
        if (!res.ok || !data.article) {
          setErrorMsg(data.error || 'No se pudo radicar la solicitud.');
          if (res.status === 400 && !docente.docId) {
            setShowIdentityLookup(true);
          }
          return;
        }
        setLastRadicadoCode(data.article.articleCode);
        setSuccessMsg(
          isMaterializingPrevious && selectedPrevItem
            ? `Expediente maestro ${data.article.articleCode} generado y vinculado al antecedente ${selectedPrevItem.code}. Enrutado a ${data.article.assignedProfessionalName} (${data.article.assignedArea}).`
            : `Solicitud radicada con código ${data.article.articleCode}. Enrutada automáticamente a ${data.article.assignedProfessionalName} (${data.article.assignedArea}).`,
        );
        if (!isMaterializingPrevious) {
          setTitle('');
        }
        setNotes('');
        setUploadedFiles({});
        setJournalDiscontinuedWarning(null);
        setTranslationRiskAccepted(false);
        void loadWorkspace({
          preferredArticleId: data.article.id,
          fallbackIdentity: { docId: docente.docId, email: docente.email },
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitMentoring = async (e: FormEvent) => {
    e.preventDefault();
    if (!docente) {
      setErrorMsg(
        'Identifica primero tu perfil docente o inicia sesión institucional para agendar mentoría.',
      );
      setShowIdentityLookup(true);
      return;
    }
    setErrorMsg(null);
    setSuccessMsg(null);
    setLastRadicadoCode(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/docente-services', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'request_mentoring',
          docId: docente.docId,
          researcherName: docente.name,
          researcherEmail: docente.email,
          faculty: docente.faculty,
          campus: docente.campus,
          program: docente.program,
          groupName: docente.groupName,
          groupCode: docente.groupCode,
          mincienciasCategory: docente.mincienciasCategory,
          preferredDate: mentoringDate,
          contactMethod: mentoringMethod,
          topic: mentoringTopic,
          notes: mentoringNotes,
        }),
      });
      const data = (await res.json()) as {
        assignedMentor?: string;
        assignedEmail?: string;
        session?: { id?: string };
        error?: string;
      };
      if (!res.ok) {
        setErrorMsg(data.error || 'No se pudo agendar la mentoría.');
        return;
      }
      const sessionCode = data.session?.id
        ? `MEN-${String(data.session.id).slice(0, 8).toUpperCase()}`
        : null;
      setLastRadicadoCode(sessionCode);
      setSuccessMsg(
        `Mentoría agendada exitosamente para el ${mentoringDate} vía ${mentoringMethod}. Profesional asignado(a): ${data.assignedMentor || 'Equipo Editorial'} (${data.assignedEmail || ''}).`,
      );
      setMentoringNotes('');
      await loadWorkspace();
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitBookProposal = async (e: FormEvent) => {
    e.preventDefault();
    if (!docente || !bookTitle.trim()) {
      if (!docente) {
        setErrorMsg('Identifica tu perfil docente o inicia sesión institucional.');
        setShowIdentityLookup(true);
      }
      return;
    }
    setErrorMsg(null);
    setSuccessMsg(null);
    setLastRadicadoCode(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/docente-services', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'submit_book_proposal',
          docId: docente.docId,
          researcherName: docente.name,
          researcherEmail: docente.email,
          faculty: docente.faculty,
          researchGroup: docente.groupName || docente.groupCode,
          projectName: bookProject,
          submissionType: bookSubType,
          proposedTitle: bookTitle,
          synopsis: bookSynopsis,
          coauthors: bookCoauthors,
          estimatedPages: bookPages,
          manuscriptUrl: uploadedFiles.book_manuscript?.url || null,
        }),
      });
      const data = (await res.json()) as {
        submission?: { submission_code: string };
        error?: string;
      };
      if (!res.ok || !data.submission) {
        setErrorMsg(data.error || 'No se pudo radicar la postulación editorial.');
        return;
      }
      setLastRadicadoCode(data.submission.submission_code);
      setSuccessMsg(
        `Obra postulada exitosamente con código ${data.submission.submission_code}. Recibida en la Bandeja OMP de Ediciones Universidad Simón Bolívar (Yessica Muñoz Reyes).`,
      );
      setBookTitle('');
      setBookSynopsis('');
      setBookCoauthors('');
      await loadWorkspace();
    } finally {
      setSubmitting(false);
    }
  };

  const totalTramites =
    articles.length +
    mentoringList.length +
    certificatesList.length +
    bookSubmissionsList.length;

  const kpiItems = useMemo<MetrikKpiItem[]>(
    () => [
      {
        id: 'kpi-articulos',
        label: 'Artículos en curso',
        value: articles.length,
        hint: 'Similitud, ENAGO, APC y Metri-K',
        icon: <FileText aria-hidden="true" />,
        active: activeService === 'mis-tramites' && tramitesTab === 'articulos',
        onClick: () => {
          selectService('mis-tramites', 'articulos');
        },
      },
      {
        id: 'kpi-mentorias',
        label: 'Sesiones mentoría',
        value: mentoringList.length,
        hint: 'Acompañamiento editorial',
        icon: <Handshake aria-hidden="true" />,
        active: activeService === 'mis-tramites' && tramitesTab === 'mentorias',
        onClick: () => {
          selectService('mis-tramites', 'mentorias');
        },
      },
      {
        id: 'kpi-libros',
        label: 'Obras Sello OMP',
        value: bookSubmissionsList.length,
        hint: 'Libros y capítulos postulados',
        icon: <BookOpen aria-hidden="true" />,
        active: activeService === 'mis-tramites' && tramitesTab === 'libros',
        onClick: () => {
          selectService('mis-tramites', 'libros');
        },
      },
      {
        id: 'kpi-certificados',
        label: 'Certificados y avales',
        value: certificatesList.length,
        hint: 'Soportes modelo Minciencias',
        icon: <Award aria-hidden="true" />,
        active: activeService === 'mis-tramites' && tramitesTab === 'certificados',
        onClick: () => {
          selectService('mis-tramites', 'certificados');
        },
      },
    ],
    [
      activeService,
      tramitesTab,
      articles.length,
      mentoringList.length,
      bookSubmissionsList.length,
      certificatesList.length,
      selectService,
    ],
  );

  const articleModeChips = useMemo<MetrikChipFilterItem<'existing' | 'new'>[]>(
    () => [
      {
        value: 'existing',
        label: `Vincular a manuscrito previo (${effectivePreviousManuscripts.length})`,
        icon: <FolderOpen aria-hidden="true" />,
      },
      {
        value: 'new',
        label: 'Manuscrito nuevo (sin trámite previo)',
        icon: <Plus aria-hidden="true" />,
      },
    ],
    [effectivePreviousManuscripts.length],
  );

  /* ─── ColumnDefs para MetrikDataTable en Mis Trámites ──────────────────── */

  const articleColumns = useMemo<ColumnDef<ScientificArticle>[]>(
    () => [
      {
        id: 'radicado',
        header: 'Radicado',
        accessorFn: (row) => row.articleCode,
        cell: ({ row }) => (
          <div className="space-y-0.5 min-w-0">
            <span className="font-mono text-xs font-semibold text-primary">
              {row.original.articleCode}
            </span>
            <div className="text-[11px] text-fg-muted truncate">
              {row.original.quartile || 'Sin cuartil'}
            </div>
          </div>
        ),
      },
      {
        id: 'articulo',
        header: 'Artículo y revista',
        accessorFn: (row) => row.title,
        cell: ({ row }) => (
          <div className="space-y-0.5 min-w-0 max-w-md">
            <div className="font-medium text-fg text-xs sm:text-sm line-clamp-2">
              {row.original.title}
            </div>
            <div className="text-xs text-fg-muted truncate">
              {row.original.journalName || 'Revista en selección'}
            </div>
          </div>
        ),
      },
      {
        id: 'estados',
        header: 'Trazabilidad servicios',
        accessorFn: (row) =>
          `${row.similarityService.status} ${row.translationService.status} ${row.apcService.status} ${row.publicationReport.status}`,
        cell: ({ row }) => {
          const a = row.original;
          const actionReq =
            articleDiagnosticsMap.get(a.id) ?? extractArticleServiceActionRequired(a);
          return (
            <div className="space-y-2 min-w-0 max-w-lg">
              <div className="flex flex-wrap gap-1.5 min-w-0">
                <Badge tone={resolveStatusTone(a.similarityService.status)} size="sm">
                  Sim: {formatCleanStatus(a.similarityService.status)}
                </Badge>
                <Badge tone={resolveStatusTone(a.translationService.status)} size="sm">
                  ENAGO: {formatCleanStatus(a.translationService.status)}
                </Badge>
                <Badge tone={resolveStatusTone(a.apcService.status)} size="sm">
                  APC: {formatCleanStatus(a.apcService.status)}
                </Badge>
                <Badge tone={resolveStatusTone(a.publicationReport.status)} size="sm">
                  Metri-K: {formatCleanStatus(a.publicationReport.status)}
                </Badge>
              </div>
              {actionReq.items.length > 0 ? (
                <div className="space-y-1.5 min-w-0">
                  {actionReq.items.map((item) => {
                    const cleanReason = canSeeMoney
                      ? item.reason
                      : scrubMonetaryMentions(item.reason);
                    return (
                      <div
                        key={`${item.service}-${item.status}`}
                        className={cn(
                          'rounded-lg border px-2.5 py-1.5 text-xs text-left space-y-1 min-w-0',
                          item.kind === 'RECHAZADO'
                            ? 'border-danger/40 bg-danger-soft/35 text-fg'
                            : 'border-warning/45 bg-warning-soft/50 text-fg',
                        )}
                      >
                        <div className="break-words leading-snug">
                          <strong className="font-semibold text-fg">
                            {item.stageLabel}
                            {item.attemptInfo ? ` (${item.attemptInfo})` : ''}:
                          </strong>{' '}
                          <span>{cleanReason}</span>
                        </div>
                        {item.reportPdfUrl ? (
                          <a
                            href={item.reportPdfUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-info hover:underline"
                          >
                            <span>Ver reporte Compilatio (PDF)</span>
                            <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                          </a>
                        ) : null}
                      </div>
                    );
                  })}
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
          const a = row.original;
          const actionReq =
            articleDiagnosticsMap.get(a.id) ?? extractArticleServiceActionRequired(a);
          const primarySubsanarKey = actionReq.primarySubsanarServiceKey;
          return (
            <div
              data-stack-full="true"
              className="w-full flex flex-wrap items-center gap-2"
            >
              <Button
                type="button"
                variant="outline"
                size="sm"
                leftIcon={<Eye aria-hidden="true" />}
                onClick={() => {
                  setAuditStageFilter('TODOS');
                  setDetailArticle(a);
                }}
              >
                Ficha
              </Button>
              {primarySubsanarKey !== null ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  leftIcon={<RotateCcw aria-hidden="true" />}
                  onClick={() => {
                    activateServiceForOperativeArticle(a, primarySubsanarKey);
                  }}
                >
                  Subsanar y reenviar
                </Button>
              ) : null}
              {hasAccess('articulos') ? (
                <Button
                  asChild
                  variant="ghost"
                  size="sm"
                  rightIcon={<ArrowUpRight aria-hidden="true" />}
                >
                  <Link href={`/articulos?q=${encodeURIComponent(a.articleCode)}`}>
                    Abrir módulo
                  </Link>
                </Button>
              ) : primarySubsanarKey === null ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    activateServiceForOperativeArticle(a);
                  }}
                >
                  Radicar servicio
                </Button>
              ) : null}
              <MetrikNativeShareButton
                title={`Expediente ${a.articleCode} — Unisimón`}
                text={`Expediente editorial ${a.articleCode}: "${a.title}" (${a.journalName || 'Revista en selección'}).\nSimilitud: ${formatCleanStatus(a.similarityService.status)} | ENAGO: ${formatCleanStatus(a.translationService.status)} | APC: ${formatCleanStatus(a.apcService.status)}`}
                label="Compartir"
              />
            </div>
          );
        },
      },
    ],
    [activateServiceForOperativeArticle, articleDiagnosticsMap, canSeeMoney, hasAccess],
  );

  const mentoringColumns = useMemo<ColumnDef<MentoringSessionItem>[]>(
    () => [
      {
        id: 'fecha',
        header: 'Fecha sesión',
        accessorFn: (row) => row.session_date,
        cell: ({ row }) => (
          <span className="font-mono text-xs tabular-nums text-fg">
            {row.original.session_date}
          </span>
        ),
      },
      {
        id: 'mentor',
        header: 'Profesional y canal',
        accessorFn: (row) => row.mentor_name,
        cell: ({ row }) => (
          <div className="space-y-0.5 min-w-0">
            <div className="font-medium text-xs sm:text-sm text-fg">
              {row.original.mentor_name}
            </div>
            <div className="text-xs text-fg-muted">
              Canal: {row.original.contact_method || 'Teams'}
            </div>
          </div>
        ),
      },
      {
        id: 'detalle',
        header: 'Tema u observaciones',
        accessorFn: (row) => row.observations || '',
        cell: ({ row }) => (
          <div className="text-xs text-fg-muted max-w-md line-clamp-2">
            {row.original.observations || 'Sesión de acompañamiento editorial'}
          </div>
        ),
      },
      {
        id: 'estado',
        header: 'Estado',
        accessorFn: (row) => row.action,
        cell: ({ row }) => (
          <Badge tone="info" size="sm">
            {row.original.action}
          </Badge>
        ),
      },
      {
        id: 'compartir',
        header: 'Acciones',
        cell: ({ row }) => (
          <div data-stack-full="true" className="w-full flex flex-wrap items-center gap-2">
            <MetrikNativeShareButton
              title={`Mentoría Editorial (${row.original.session_date}) — Unisimón`}
              text={`Mentoría editorial agendada el ${row.original.session_date} con ${row.original.mentor_name} (${row.original.contact_method || 'Teams'}).\n${row.original.observations || ''}`}
              label="Compartir"
            />
          </div>
        ),
      },
    ],
    [],
  );

  const bookColumns = useMemo<ColumnDef<BookSubmissionItem>[]>(
    () => [
      {
        id: 'radicado',
        header: 'Radicado OMP',
        accessorFn: (row) => row.submission_code,
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold text-primary">
            {row.original.submission_code}
          </span>
        ),
      },
      {
        id: 'obra',
        header: 'Título propuesto',
        accessorFn: (row) => row.proposed_title,
        cell: ({ row }) => (
          <div className="space-y-0.5 min-w-0 max-w-md">
            <div className="font-medium text-xs sm:text-sm text-fg line-clamp-2">
              {row.original.proposed_title}
            </div>
            <div className="text-xs text-fg-muted">
              {formatBookSubType(row.original.submission_type)}
              {row.original.project_name ? ` · Proyecto: ${row.original.project_name}` : ''}
            </div>
          </div>
        ),
      },
      {
        id: 'estado',
        header: 'Estado editorial',
        accessorFn: (row) => row.status,
        cell: ({ row }) => (
          <Badge tone={resolveStatusTone(row.original.status)} size="sm">
            {formatCleanStatus(row.original.status)}
          </Badge>
        ),
      },
      {
        id: 'acciones',
        header: 'Acciones',
        cell: ({ row }) => (
          <div data-stack-full="true" className="w-full flex flex-wrap items-center gap-2">
            <MetrikNativeShareButton
              title={`Postulación Editorial ${row.original.submission_code} — Unisimón`}
              text={`Obra postulada al Sello Ediciones Unisimón (${row.original.submission_code}): "${row.original.proposed_title}". Estado: ${formatCleanStatus(row.original.status)}.`}
              label="Compartir radicado"
            />
          </div>
        ),
      },
    ],
    [],
  );

  const certificateColumns = useMemo<ColumnDef<CertificateSummaryItem>[]>(
    () => [
      {
        id: 'consecutivo',
        header: 'Consecutivo',
        accessorFn: (row) => row.consecutive_number || 'En trámite',
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold text-fg">
            {row.original.consecutive_number || 'En trámite'}
          </span>
        ),
      },
      {
        id: 'obra',
        header: 'Publicación / soporte',
        accessorFn: (row) => row.title_reference || row.certificate_type,
        cell: ({ row }) => (
          <div className="space-y-0.5 min-w-0 max-w-md">
            <div className="font-medium text-xs sm:text-sm text-fg line-clamp-2">
              {row.original.title_reference || row.original.certificate_type}
            </div>
            <div className="text-xs text-fg-muted">{row.original.certificate_type}</div>
          </div>
        ),
      },
      {
        id: 'estado',
        header: 'Estado',
        accessorFn: (row) => row.status,
        cell: ({ row }) => {
          const c = row.original;
          const statusLower = (c.status || '').toLowerCase().trim();
          const workflowLower = (c.generated_data?.workflow_status || '')
            .toLowerCase()
            .trim();
          const isObservado =
            statusLower === 'observado' ||
            workflowLower === 'observado';
          const noteText = (
            c.review_notes ||
            c.generated_data?.review_notes ||
            c.generated_data?.observation_notes ||
            ''
          ).trim();

          return (
            <div className="space-y-1.5 min-w-0 max-w-md">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone={resolveStatusTone(c.status)} size="sm">
                  {formatCleanStatus(c.status)}
                </Badge>
                {isObservado ? (
                  <Badge tone="warning" size="sm">
                    Con observación
                  </Badge>
                ) : null}
              </div>
              {noteText ? (
                <div className="rounded-lg border border-warning/45 bg-warning-soft/50 px-2.5 py-1.5 text-xs text-fg text-left break-words">
                  {noteText}
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'acciones',
        header: 'Acciones',
        cell: ({ row }) => (
          <div data-stack-full="true" className="w-full flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              leftIcon={<History aria-hidden="true" />}
              onClick={() => setDetailCertificate(row.original)}
            >
              Bitácora
            </Button>
            {row.original.file_url ? (
              <Button
                asChild
                variant="outline"
                size="sm"
                rightIcon={<ExternalLink aria-hidden="true" />}
              >
                <a href={row.original.file_url} target="_blank" rel="noreferrer">
                  Descargar PDF
                </a>
              </Button>
            ) : null}
            <MetrikNativeShareButton
              title={`Certificado ${row.original.consecutive_number || 'en trámite'} — Unisimón`}
              text={`Certificado / Aval Minciencias: "${row.original.title_reference || row.original.certificate_type}". Consecutivo: ${row.original.consecutive_number || 'En trámite'} · Estado: ${formatCleanStatus(row.original.status)}.`}
              url={row.original.file_url || undefined}
              label="Compartir"
            />
          </div>
        ),
      },
    ],
    [],
  );

  if (loading && !docente) {
    return (
      <MetrikPageShell>
        <MetrikLoadingState kpiCount={4} rows={5} />
      </MetrikPageShell>
    );
  }

  const isMisTramitesView = activeService === 'mis-tramites';

  return (
    <MetrikPageShell>
      {/* 1. Cabecera institucional Metri-K diferenciada (Ventanilla vs Mis Solicitudes) */}
      <MetrikPageHeader
        eyebrow={
          isMisTramitesView
            ? 'SEGUIMIENTO DE TRÁMITES EDITORIALES · UNISIMÓN'
            : 'VENTANILLA ÚNICA DEL INVESTIGADOR · UNISIMÓN'
        }
        badgeText={
          isMisTramitesView
            ? `${totalTramites} Solicitud${totalTramites === 1 ? '' : 'es'}`
            : '6 Servicios en Línea'
        }
        badgeTone="primary"
        title={
          isMisTramitesView
            ? 'Mis Solicitudes y Trámites en Curso'
            : 'Ventanilla de Servicios Editoriales y Científicos'
        }
        description={
          isMisTramitesView
            ? 'Consulta en tiempo real el estado de tus expedientes de artículos (Similitud, ENAGO, APC y Metri-K), sesiones de mentoría, libros postulados al Sello OMP y certificados Minciencias.'
            : 'Autogestión en línea con tus datos institucionales precargados: revisión de similitud Compilatio, traducción ENAGO, pago APC, notificación de publicación, mentoría y postulación de libros OMP.'
        }
        actions={
          <>
            {isMisTramitesView ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                leftIcon={<Plus aria-hidden="true" />}
                onClick={() => selectService('similitud')}
              >
                Nueva solicitud
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                leftIcon={<FolderKanban aria-hidden="true" />}
                onClick={() => selectService('mis-tramites')}
              >
                <span>Mis solicitudes</span>
                <span className="font-mono text-[11px] tabular-nums ml-1">
                  ({totalTramites})
                </span>
              </Button>
            )}
            <MetrikShareViewButton
              title={
                isMisTramitesView
                  ? 'Mis Solicitudes en Curso — SIGED Unisimón'
                  : 'Ventanilla de Servicios Editoriales — SIGED Unisimón'
              }
              summaryText="Portal de autogestión docente del Departamento de Publicaciones — Universidad Simón Bolívar."
            />
          </>
        }
      />

      {/* 2. Tira ejecutiva de conteos exclusivamente en la vista Mis Solicitudes en Curso */}
      {isMisTramitesView ? (
        <MetrikKpiStrip items={kpiItems} columns={4} />
      ) : null}

      {/* 3. Franja de identidad verificada del investigador + autocompletado por cédula/correo */}
      <Card className="w-full max-w-full min-w-0 rounded-xl border border-border bg-surface">
        <CardContent className="px-4 py-3.5 sm:px-5 sm:py-4 space-y-3">
          {docente && (docente.docId || !isStaffGestor) ? (
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="success" size="sm" dot>
                    {isStaffGestor ? 'Investigador seleccionado' : 'Perfil docente activo'}
                  </Badge>
                  <span className="font-display text-sm sm:text-base font-semibold text-fg">
                    {docente.name}
                  </span>
                  <span className="font-mono text-xs text-fg-muted tabular-nums">
                    CC {docente.docId || '—'}
                  </span>
                  <Badge tone="neutral" size="sm">
                    {docente.faculty}
                  </Badge>
                  {docente.groupName ? (
                    <Badge tone="info" size="sm">
                      {docente.groupName}
                    </Badge>
                  ) : null}
                </div>
                <p className="text-xs text-fg-muted">
                  Datos institucionales precargados automáticamente ({docente.campus}). Atiende{' '}
                  {isStaffGestor ? 'esta facultad' : 'tu facultad'}:{' '}
                  <strong className="text-fg font-semibold">
                    {docente.assignedProfessionalName}
                  </strong>{' '}
                  {docente.assignedProfessionalEmail
                    ? `(${docente.assignedProfessionalEmail})`
                    : ''}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button
                  type="button"
                  variant={isStaffGestor ? 'secondary' : 'ghost'}
                  size="sm"
                  leftIcon={<Search aria-hidden="true" />}
                  onClick={() => setShowIdentityLookup((prev) => !prev)}
                >
                  {showIdentityLookup
                    ? 'Ocultar búsqueda'
                    : isStaffGestor
                      ? 'Cambiar investigador'
                      : 'Validar otra cédula'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  leftIcon={<RefreshCw aria-hidden="true" />}
                  onClick={() => {
                    void loadWorkspace({
                      targetService: activeService,
                      fallbackIdentity: { docId: docente.docId, email: docente.email },
                    });
                  }}
                >
                  Actualizar
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="space-y-0.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-fg">
                  <UserCheck className="size-4 text-primary shrink-0" aria-hidden="true" />
                  <span>
                    {isStaffGestor
                      ? 'Modo Gestor Editorial: selecciona al investigador titular'
                      : 'Identificación rápida del investigador'}
                  </span>
                  {isStaffGestor ? (
                    <Badge tone="info" size="sm">
                      Radicación asistida a grupos e investigadores
                    </Badge>
                  ) : null}
                </div>
                <p className="text-xs text-fg-muted">
                  {isStaffGestor
                    ? 'Busca por nombre del profesor, grupo de investigación, número de cédula o correo @unisimon.edu.co para radicar similitud, traducción ENAGO, pago APC o mentoría en su nombre.'
                    : 'Ingresa tu número de cédula o correo @unisimon.edu.co para autocompletar tu facultad, grupo de investigación y profesional asignado.'}
                </p>
              </div>
            </div>
          )}

          {(!docente || (isStaffGestor && !docente.docId) || showIdentityLookup) ? (
            <div className="space-y-2.5 pt-1">
              <form
                onSubmit={(e) => {
                  void handleLookupResearcherIdentity(e);
                }}
                className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
              >
                <Input
                  value={lookupDocOrEmail}
                  onChange={(e) => setLookupDocOrEmail(e.target.value)}
                  placeholder={
                    isStaffGestor
                      ? 'Nombre del investigador, grupo de investigación, cédula o correo @unisimon.edu.co'
                      : 'Número de cédula (sin puntos) o correo @unisimon.edu.co'
                  }
                  aria-label="Buscar investigador institucional"
                  className={cn('flex-1 min-w-0', !isStaffGestor && 'font-mono')}
                />
                <Button
                  type="submit"
                  variant="secondary"
                  size="sm"
                  loading={lookingUpResearcher}
                  leftIcon={<Sparkles aria-hidden="true" />}
                  className="shrink-0"
                >
                  {isStaffGestor ? 'Buscar investigador' : 'Autocompletar perfil'}
                </Button>
              </form>

              {lookupCandidates.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-1 max-h-56 overflow-y-auto">
                  {lookupCandidates.map((cand) => (
                    <button
                      key={`${cand.id}-${cand.docId}`}
                      type="button"
                      onClick={() => void handleSelectLookupCandidate(cand)}
                      className="rounded-lg border border-border bg-surface-muted/40 hover:border-primary hover:bg-surface px-3 py-2 text-left transition-colors duration-fast space-y-0.5"
                    >
                      <div className="text-xs font-semibold text-fg truncate">
                        {cand.name}
                      </div>
                      <div className="font-mono text-[11px] text-fg-muted truncate tabular-nums">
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
          ) : null}
        </CardContent>
      </Card>

      {/* 4. Selector compacto táctil de los 6 trámites radicables en Ventanilla */}
      {!isMisTramitesView ? (
        <section aria-label="Catálogo de servicios editoriales" className="space-y-2">
          <div className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle px-0.5">
            Selecciona el servicio requerido
          </div>
          <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {SERVICE_CARDS.map((card) => {
              const Icon = card.Icon;
              const selected = activeService === card.key;
              return (
                <button
                  key={card.key}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => selectService(card.key)}
                  className={cn(
                    'w-full min-w-0 rounded-xl border p-3 text-left transition-colors duration-fast flex items-start gap-3',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    selected
                      ? 'border-primary bg-primary-soft/35'
                      : 'border-border bg-surface hover:bg-surface-muted/60',
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      'size-9 rounded-lg flex items-center justify-center shrink-0 border',
                      selected
                        ? 'bg-primary text-white border-primary'
                        : 'bg-surface-muted text-fg-muted border-border',
                    )}
                  >
                    <Icon className="size-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle tabular-nums">
                        Servicio {card.step}
                      </span>
                    </div>
                    <div className="font-display text-xs sm:text-sm font-semibold text-fg leading-snug">
                      {card.title}
                    </div>
                    <div className="text-[11px] text-fg-muted leading-snug line-clamp-2">
                      {card.subtitle}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* 5. Alertas de confirmación (con botón de compartir radicado) y error */}
      {successMsg ? (
        <Alert tone="success" className="items-start">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 w-full">
            <div className="space-y-1 min-w-0">
              <AlertTitle>Solicitud radicada exitosamente</AlertTitle>
              <AlertDescription>{successMsg}</AlertDescription>
            </div>
            {lastRadicadoCode ? (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <MetrikNativeShareButton
                  title={`Radicado ${lastRadicadoCode} — SIGED Unisimón`}
                  text={`${successMsg}\nCódigo de radicado: ${lastRadicadoCode}`}
                  label="Compartir radicado"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => selectService('mis-tramites')}
                >
                  Ver mis trámites
                </Button>
              </div>
            ) : null}
          </div>
        </Alert>
      ) : null}

      {errorMsg ? (
        <Alert tone="danger">
          <AlertTitle>Atención</AlertTitle>
          <AlertDescription>{errorMsg}</AlertDescription>
        </Alert>
      ) : null}

      {/* ==================================================================== */}
      {/* SERVICIOS 1–4: ARTÍCULOS CIENTÍFICOS                                 */}
      {/* ==================================================================== */}
      {['similitud', 'traduccion', 'apc', 'publicacion'].includes(activeService) ? (
        <MetrikSectionCard
          eyebrow={
            activeService === 'similitud'
              ? 'SERVICIO 01 · INTEGRIDAD CIENTÍFICA'
              : activeService === 'traduccion'
                ? 'SERVICIO 02 · PAQUETE INSTITUCIONAL ENAGO'
                : activeService === 'apc'
                  ? 'SERVICIO 03 · FINANCIACIÓN REVISTAS INDEXADAS'
                  : 'SERVICIO 04 · CUMPLIMIENTO METRI-K'
          }
          title={
            activeService === 'similitud'
              ? 'Solicitar Revisión de Similitud e Integridad Científica (meta ≤ 20%)'
              : activeService === 'traduccion'
                ? 'Solicitar Traducción o Corrección de Estilo en Inglés (ENAGO)'
                : activeService === 'apc'
                  ? 'Solicitar Financiación de Pago APC (Revistas Q1–Q4)'
                  : 'Notificar Publicación de Artículo Indexado (DOI / Scopus)'
          }
          description={
            activeService === 'similitud'
              ? 'Adjunta tu manuscrito en Word o PDF. El gestor de tu facultad procesará el reporte en Compilatio Magister+ / iThenticate (máximo 3 intentos hasta lograr ≤ 20%).'
              : activeService === 'traduccion'
                ? 'Solicita traducción académica completa, corrección de estilo o edición sustantiva con cargo al paquete institucional prepagado de ENAGO.'
                : activeService === 'apc'
                  ? 'Radica la carta de aceptación y la factura (Invoice) de la editorial para revisión de elegibilidad Q1–Q4 y trámite de giro internacional.'
                  : 'Registra tu artículo aceptado o publicado (incluso si no solicitaste traducción ni APC) ingresando su DOI o código EID de Scopus.'
          }
        >
          <div className="space-y-4">
            {effectivePreviousManuscripts.length > 0 ? (
              <div className="rounded-xl border border-border bg-surface-muted/40 p-3 space-y-2 min-w-0">
                <span className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle block">
                  Modalidad de radicación
                </span>
                <MetrikChipFilterBar
                  items={articleModeChips}
                  value={articleMode}
                  onChange={handleArticleModeChange}
                  ariaLabel="Vincular a manuscrito previo o iniciar manuscrito nuevo"
                />
              </div>
            ) : null}

            {selectedOperativeArticle && activeServiceDiagnostic?.kind === 'SUBSANAR' ? (
              <Alert tone="warning">
                <div className="space-y-1.5 min-w-0">
                  <AlertTitle>
                    Subsanación requerida en {selectedOperativeArticle.articleCode} (
                    {activeServiceDiagnostic.stageLabel}
                    {activeServiceDiagnostic.attemptInfo
                      ? ` · ${activeServiceDiagnostic.attemptInfo}`
                      : ''}
                    )
                  </AlertTitle>
                  <AlertDescription className="space-y-1.5 text-xs leading-relaxed">
                    <p className="font-medium text-fg break-words">
                      {canSeeMoney
                        ? activeServiceDiagnostic.reason
                        : scrubMonetaryMentions(activeServiceDiagnostic.reason)}
                    </p>
                    <p className="text-fg-muted">
                      Adjunta el archivo corregido o ajusta los campos solicitados y describe
                      brevemente la corrección en <strong>Observaciones o comentarios adicionales</strong>{' '}
                      para reanudar el trámite con{' '}
                      <strong>{selectedOperativeArticle.assignedProfessionalName}</strong>.
                    </p>
                    {activeServiceDiagnostic.reportPdfUrl ? (
                      <a
                        href={activeServiceDiagnostic.reportPdfUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-info hover:underline"
                      >
                        <span>Consultar reporte Compilatio (PDF)</span>
                        <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
                      </a>
                    ) : null}
                  </AlertDescription>
                </div>
              </Alert>
            ) : null}

            {selectedOperativeArticle &&
            (isActiveServiceTerminallyRejected ||
              activeServiceDiagnostic?.kind === 'RECHAZADO') ? (
              <Alert
                tone="danger"
                icon={<Ban className="size-5 text-danger" aria-hidden="true" />}
              >
                <div className="space-y-1.5 min-w-0">
                  <AlertTitle>
                    Solicitud cerrada / No aprobada en {selectedOperativeArticle.articleCode}
                    {activeServiceDiagnostic?.stageLabel
                      ? ` (${activeServiceDiagnostic.stageLabel})`
                      : ''}
                  </AlertTitle>
                  <AlertDescription className="space-y-1.5 text-xs leading-relaxed">
                    <p className="font-medium text-fg break-words">
                      {activeServiceDiagnostic?.reason
                        ? canSeeMoney
                          ? activeServiceDiagnostic.reason
                          : scrubMonetaryMentions(activeServiceDiagnostic.reason)
                        : 'Este servicio registra decisión definitiva de cierre / no aprobación.'}
                    </p>
                    <p className="text-fg-muted">
                      El reenvío sobre este mismo servicio y expediente se encuentra deshabilitado.
                      Si requieres orientación académica o editorial, contacta a tu profesional
                      asignado(a):{' '}
                      <strong className="text-fg">
                        {selectedOperativeArticle.assignedProfessionalName}
                      </strong>
                      {selectedOperativeArticle.assignedProfessionalEmail
                        ? ` (${selectedOperativeArticle.assignedProfessionalEmail})`
                        : ''}
                      .
                    </p>
                    {activeServiceDiagnostic?.reportPdfUrl ? (
                      <a
                        href={activeServiceDiagnostic.reportPdfUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-info hover:underline"
                      >
                        <span>Consultar último reporte Compilatio (PDF)</span>
                        <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
                      </a>
                    ) : null}
                  </AlertDescription>
                </div>
              </Alert>
            ) : null}

            <form
              onSubmit={(e) => {
                void handleSubmitArticleService(e);
              }}
              className="space-y-4"
            >
              {articleMode === 'existing' && effectivePreviousManuscripts.length > 0 ? (
                <div className="rounded-xl border border-border bg-surface-muted/30 p-3.5 sm:p-4 space-y-3 min-w-0">
                  <Label
                    htmlFor="prev-manuscript-search"
                    className="text-xs sm:text-sm font-semibold text-fg"
                  >
                    1. Busca y selecciona tu manuscrito previo (Similitud Compilatio, Traducción ENAGO o Expediente)
                  </Label>

                  <div className="relative flex items-center min-w-0">
                    <Search
                      aria-hidden="true"
                      className="absolute left-3 size-4 text-fg-subtle pointer-events-none"
                    />
                    <Input
                      id="prev-manuscript-search"
                      type="search"
                      value={prevSearchQuery}
                      onChange={(e) => setPrevSearchQuery(e.target.value)}
                      placeholder="Buscar por título ES/EN, código UNISIL / ART o revista..."
                      className="pl-9 min-w-0"
                    />
                  </div>

                  {filteredPrevManuscripts.length > 0 ? (
                    <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
                      {filteredPrevManuscripts.map((item) => {
                        const isSelected = selectedPrevItem?.key === item.key;
                        const {
                          hasSimilarity,
                          similarityPct,
                          hasTranslation,
                          unisilCode,
                          hasApc,
                          apcStatus,
                          inScopus,
                        } = item.serviceSummary;

                        const itemOpDiag = item.operationalArticleId
                          ? articleDiagnosticsMap.get(item.operationalArticleId)
                          : undefined;

                        return (
                          <button
                            key={item.key}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => applyPrevManuscriptFields(item, activeService)}
                            className={cn(
                              'w-full min-w-0 text-left rounded-lg border p-3 transition-colors duration-fast',
                              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                              isSelected
                                ? 'border-primary bg-primary-soft/40'
                                : 'border-border bg-surface hover:bg-surface-muted/60',
                            )}
                          >
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                              <span className="font-mono text-xs font-semibold text-primary">
                                {item.code}
                              </span>
                              <span className="font-mono text-[11px] text-fg-muted tabular-nums">
                                · {item.year}
                              </span>
                              {itemOpDiag?.hasSubsanacionPending ? (
                                <Badge size="sm" tone="warning">
                                  Subsanación pendiente
                                </Badge>
                              ) : null}
                              {hasSimilarity ? (
                                <Badge
                                  size="sm"
                                  tone={(similarityPct ?? 100) <= 20 ? 'success' : 'warning'}
                                >
                                  Similitud{' '}
                                  {similarityPct != null ? `${similarityPct}%` : 'Evaluada'}
                                </Badge>
                              ) : null}
                              {hasTranslation ? (
                                <Badge size="sm" tone="primary">
                                  {unisilCode ? `ENAGO ${unisilCode}` : 'Traducción'}
                                </Badge>
                              ) : null}
                              {hasApc ? (
                                <Badge size="sm" tone="info">
                                  APC {apcStatus ? formatCleanStatus(apcStatus) : 'Registrado'}
                                </Badge>
                              ) : null}
                              {inScopus ? (
                                <Badge size="sm" tone="success">
                                  En Scopus
                                </Badge>
                              ) : null}
                            </div>

                            <div className="mt-1.5 space-y-0.5 min-w-0">
                              <div className="font-medium text-xs sm:text-sm text-fg line-clamp-2">
                                {item.title}
                              </div>
                              {item.originalTitle && item.originalTitle !== item.title ? (
                                <div className="text-[11px] text-fg-subtle truncate">
                                  Título antecedente: {item.originalTitle}
                                </div>
                              ) : null}
                              <div className="text-xs text-fg-muted truncate">
                                {item.journalName && item.journalName !== 'Por definir'
                                  ? item.journalName
                                  : 'Revista por confirmar'}
                                {item.quartile ? ` · ${item.quartile}` : ''}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="rounded-lg border border-dashed border-border bg-surface px-3 py-4 text-center text-xs text-fg-muted">
                      No se encontraron manuscritos previos para «{prevSearchQuery}».
                    </div>
                  )}
                </div>
              ) : null}

              <div className="rounded-xl border border-border bg-surface-muted/30 p-3.5 sm:p-4 space-y-3.5 min-w-0">
                {articleMode === 'existing' && effectivePreviousManuscripts.length > 0 ? (
                  <div className="text-xs sm:text-sm font-semibold text-fg">
                    2. Confirma o actualiza el título actual (ej. traducido al inglés o ajustado por pares) y la revista definitiva
                  </div>
                ) : null}

                {activeService === 'publicacion' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2.5 items-end">
                    <div className="space-y-1.5 min-w-0">
                      <Label htmlFor="article-doi-lookup">
                        DOI o EID de Scopus (autocompleta título, revista, ISSN y año)
                      </Label>
                      <Input
                        id="article-doi-lookup"
                        value={doi}
                        onChange={(e) => setDoi(e.target.value)}
                        placeholder="Ej: 10.1016/j.heliyon.2025... o 2-s2.0-851..."
                        className="font-mono min-w-0"
                      />
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      loading={lookingUpDoi}
                      leftIcon={<Sparkles aria-hidden="true" />}
                      onClick={() => {
                        void handleLookupArticleByDoi();
                      }}
                      className="w-full sm:w-auto"
                    >
                      Autocompletar con DOI
                    </Button>
                  </div>
                ) : null}

                <div className="space-y-1.5 min-w-0">
                  <Label htmlFor="article-title" required>
                    Título del Manuscrito / Artículo
                  </Label>
                  <Input
                    id="article-title"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Título completo del artículo científico"
                  />
                  {articleMode === 'existing' &&
                  selectedPrevItem &&
                  title.trim().length > 0 &&
                  title.trim() !== selectedPrevItem.title ? (
                    <p className="text-xs text-info-fg bg-info-soft/50 border border-border rounded-md px-2.5 py-1.5">
                      Se actualizará el título del expediente conservando en el historial su título antecedente («{selectedPrevItem.title}») bajo el mismo registro.
                    </p>
                  ) : null}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 items-end">
                  <div className="space-y-1.5 min-w-0">
                    <Label
                      htmlFor="article-journal"
                      required={activeService === 'apc' || activeService === 'publicacion'}
                    >
                      Revista Destino{' '}
                      {activeService === 'apc' || activeService === 'publicacion'
                        ? ''
                        : '(opcional en borrador)'}
                    </Label>
                    <Input
                      id="article-journal"
                      required={activeService === 'apc' || activeService === 'publicacion'}
                      value={journalName}
                      onChange={(e) => {
                        setJournalName(e.target.value);
                        setTranslationRiskAccepted(false);
                        if (journalDiscontinuedWarning) {
                          setJournalDiscontinuedWarning(null);
                        }
                      }}
                      placeholder="Nombre de la revista"
                    />
                  </div>

                  <div className="space-y-1.5 min-w-0">
                    <Label htmlFor="article-issn">ISSN (autocompleta cuartil)</Label>
                    <div className="flex items-center gap-2 min-w-0">
                      <Input
                        id="article-issn"
                        value={issn}
                        onChange={(e) => {
                          setIssn(e.target.value);
                          setTranslationRiskAccepted(false);
                          if (journalDiscontinuedWarning) {
                            setJournalDiscontinuedWarning(null);
                          }
                        }}
                        placeholder="Ej: 2405-8440"
                        className="font-mono min-w-0 flex-1"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        loading={lookingUpJournal}
                        onClick={() => {
                          void handleLookupJournalMeta();
                        }}
                        className="shrink-0"
                      >
                        Validar
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-1.5 min-w-0">
                    <Label htmlFor="article-publisher">Editorial</Label>
                    <Input
                      id="article-publisher"
                      value={publisher}
                      onChange={(e) => setPublisher(e.target.value)}
                      placeholder="Ej: Elsevier, Springer Nature, MDPI..."
                    />
                  </div>
                </div>

                {activeService === 'apc' || activeService === 'traduccion' ? (
                  <div className="space-y-3 min-w-0">
                    <div className="space-y-1.5 min-w-0">
                      <Label htmlFor="article-journal-url">
                        URL oficial de envío de la revista — validación anti-clonación
                      </Label>
                      <Input
                        id="article-journal-url"
                        type="url"
                        value={journalUrl}
                        onChange={(e) => {
                          setJournalUrl(e.target.value);
                          setTranslationRiskAccepted(false);
                        }}
                        placeholder="https://..."
                        className="min-w-0"
                      />
                    </div>

                    <JournalLossShieldBanner
                      mode="form_live"
                      issn={issn}
                      journalName={journalName}
                      journalUrl={journalUrl}
                      faculty={docente?.faculty || null}
                      service={activeService}
                      onVerdictChange={setShieldVerdict}
                    />
                  </div>
                ) : null}

                {journalDiscontinuedWarning &&
                !(
                  (activeService === 'apc' || activeService === 'traduccion') &&
                  shieldVerdict?.shieldTier === 'ROJO_BLOQUEO'
                ) ? (
                  <Alert
                    tone="danger"
                    icon={<ShieldAlert className="size-5 text-danger" aria-hidden="true" />}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 min-w-0">
                      <div className="space-y-1 min-w-0">
                        <AlertTitle className="font-display text-xs sm:text-sm font-bold text-fg">
                          Alerta Preventiva: Revista Descontinuada en Scopus
                        </AlertTitle>
                        <AlertDescription className="text-xs leading-relaxed space-y-1 text-fg">
                          <p className="font-semibold text-danger break-words">
                            {journalDiscontinuedWarning}
                          </p>
                          <p>
                            Conforme al Lineamiento Institucional de Publicación,{' '}
                            <strong>
                              no se autorizan apoyos de Pago APC sobre revistas descontinuadas en
                              Scopus
                            </strong>
                            . Evalúa una revista con cobertura activa antes de postular.
                          </p>
                        </AlertDescription>
                      </div>
                      <Button
                        asChild
                        variant="outline"
                        size="sm"
                        rightIcon={<ArrowUpRight aria-hidden="true" />}
                        className="shrink-0 bg-surface self-start sm:self-center"
                      >
                        <Link href="/verificar-revista">Verificar revista</Link>
                      </Button>
                    </div>
                  </Alert>
                ) : null}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 items-end pt-1">
                  <div className="space-y-1.5 min-w-0">
                    <Label htmlFor="article-language">Idioma del manuscrito</Label>
                    <Select value={language} onValueChange={setLanguage}>
                      <SelectTrigger id="article-language">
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

                  <div className="space-y-1.5 min-w-0">
                    <Label htmlFor="article-quartile">Cuartil Scopus / SCImago</Label>
                    <Select
                      value={quartile}
                      onValueChange={(v) => setQuartile(v as QuartileType)}
                    >
                      <SelectTrigger id="article-quartile">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Q1">Q1</SelectItem>
                        <SelectItem value="Q2">Q2</SelectItem>
                        <SelectItem value="Q3">Q3</SelectItem>
                        <SelectItem value="Q4">Q4</SelectItem>
                        <SelectItem value="S/C">Sin cuartil / En evaluación</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex flex-col justify-end gap-2 min-w-0">
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2">
                      <Label htmlFor="switch-corr-usb" className="text-xs cursor-pointer">
                        Autor de correspondencia con filiación Unisimón
                      </Label>
                      <Switch
                        id="switch-corr-usb"
                        checked={correspondingIsUSB}
                        onCheckedChange={setCorrespondingIsUSB}
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2">
                    <Label htmlFor="switch-students" className="text-xs cursor-pointer">
                      Incluye estudiantes de pregrado / posgrado como coautores
                    </Label>
                    <Switch
                      id="switch-students"
                      checked={hasStudents}
                      onCheckedChange={setHasStudents}
                    />
                  </div>
                  {hasStudents ? (
                    <div className="space-y-1">
                      <Label htmlFor="article-students">
                        Nombres de estudiantes coautores (semillero / posgrado)
                      </Label>
                      <Input
                        id="article-students"
                        value={studentNames}
                        onChange={(e) => setStudentNames(e.target.value)}
                        placeholder="Nombres completos separados por coma"
                      />
                    </div>
                  ) : null}
                </div>
              </div>

              {/* Controles específicos por servicio */}
              {activeService === 'similitud' ? (
                <div className="rounded-xl border border-border bg-info-soft/35 p-3.5 sm:p-4 space-y-2 min-w-0">
                  <Label htmlFor="file-similitud" required>
                    Adjuntar Manuscrito Completo (.docx o .pdf)
                  </Label>
                  <Input
                    id="file-similitud"
                    type="file"
                    accept=".doc,.docx,.pdf"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleUploadFile('manuscript', f);
                    }}
                    className={FILE_INPUT_CLASSES}
                  />
                  {uploadingKey === 'manuscript' ? (
                    <div className="inline-flex items-center gap-2 text-xs text-info">
                      <Spinner size="sm" />
                      <span>Subiendo documento...</span>
                    </div>
                  ) : null}
                  {uploadedFiles.manuscript ? (
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary max-w-full">
                      <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">
                        Cargado: {uploadedFiles.manuscript.fileName}
                      </span>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {activeService === 'traduccion' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-border bg-primary-soft/25 p-3.5 sm:p-4 min-w-0">
                  <div className="space-y-1.5 min-w-0">
                    <Label htmlFor="select-enago-type" required>
                      Modalidad requerida con ENAGO
                    </Label>
                    <Select value={transType} onValueChange={setTransType}>
                      <SelectTrigger id="select-enago-type">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Traducción + Edición">
                          Traducción Español → Inglés + Edición académica
                        </SelectItem>
                        <SelectItem value="Corrección de estilo">
                          Corrección de estilo en Inglés (Copyediting)
                        </SelectItem>
                        <SelectItem value="Edición sustantiva">
                          Edición sustantiva de alto impacto (Q1/Q2)
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5 min-w-0">
                    <Label htmlFor="file-traduccion" required>
                      Adjuntar Manuscrito en Word (.docx)
                    </Label>
                    <Input
                      id="file-traduccion"
                      type="file"
                      accept=".doc,.docx,.pdf"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleUploadFile('manuscript', f);
                      }}
                      className={FILE_INPUT_CLASSES}
                    />
                    {uploadingKey === 'manuscript' ? (
                      <div className="inline-flex items-center gap-2 text-xs text-info">
                        <Spinner size="sm" />
                        <span>Subiendo manuscrito...</span>
                      </div>
                    ) : null}
                    {uploadedFiles.manuscript ? (
                      <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary max-w-full">
                        <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{uploadedFiles.manuscript.fileName}</span>
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {activeService === 'apc' ? (
                <div className="rounded-xl border border-border bg-success-soft/30 p-3.5 sm:p-4 space-y-4 min-w-0">
                  <ReadAndPublishAdvisor
                    mode="inline_alert"
                    journalQuery={issn || journalName}
                    publisherQuery={publisher}
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="space-y-1.5 min-w-0">
                      <Label htmlFor="apc-publisher" required>
                        Editorial / Beneficiario Factura
                      </Label>
                      <Input
                        id="apc-publisher"
                        required
                        value={publisher}
                        onChange={(e) => setPublisher(e.target.value)}
                        placeholder="Ej: MDPI, Springer Nature, Elsevier..."
                      />
                    </div>

                    <div className="space-y-1.5 min-w-0">
                      <Label htmlFor="apc-invoice-num" required={!isStaffGestor}>
                        N.º de Factura / Invoice
                      </Label>
                      <Input
                        id="apc-invoice-num"
                        required={!isStaffGestor}
                        value={invoiceNumber}
                        onChange={(e) => setInvoiceNumber(e.target.value)}
                        placeholder={isStaffGestor ? 'Código Invoice (opcional)' : 'Código de Invoice'}
                        className="font-mono"
                      />
                    </div>

                    <div className="space-y-1.5 min-w-0">
                      <Label htmlFor="apc-currency" required>
                        Moneda
                      </Label>
                      <Select value={currency} onValueChange={setCurrency}>
                        <SelectTrigger id="apc-currency">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="USD">USD (Dólares)</SelectItem>
                          <SelectItem value="EUR">EUR (Euros)</SelectItem>
                          <SelectItem value="CHF">CHF (Francos Suizos)</SelectItem>
                          <SelectItem value="GBP">GBP (Libras Esterlinas)</SelectItem>
                          <SelectItem value="COP">COP (Pesos)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5 min-w-0">
                      <Label htmlFor="apc-amount" required={!isStaffGestor}>
                        Valor Total Factura
                      </Label>
                      <Input
                        id="apc-amount"
                        type="number"
                        step="0.01"
                        required={!isStaffGestor}
                        value={invoiceAmount}
                        onChange={(e) => setInvoiceAmount(e.target.value)}
                        placeholder={isStaffGestor ? 'Opcional si aún no llega invoice' : 'Ej: 2200'}
                        className="tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1.5 min-w-0">
                      <Label htmlFor="file-apc-acceptance">
                        1. Carta de Aceptación Editorial (PDF)
                      </Label>
                      <Input
                        id="file-apc-acceptance"
                        type="file"
                        accept=".pdf,.doc,.docx"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleUploadFile('acceptance_letter', f);
                        }}
                        className={FILE_INPUT_CLASSES}
                      />
                      {uploadedFiles.acceptance_letter ? (
                        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary max-w-full">
                          <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">
                            {uploadedFiles.acceptance_letter.fileName}
                          </span>
                        </div>
                      ) : null}
                    </div>

                    <div className="space-y-1.5 min-w-0">
                      <Label htmlFor="file-apc-invoice">
                        2. Factura / Invoice Oficial (PDF)
                      </Label>
                      <Input
                        id="file-apc-invoice"
                        type="file"
                        accept=".pdf"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleUploadFile('apc_invoice', f);
                        }}
                        className={FILE_INPUT_CLASSES}
                      />
                      {uploadedFiles.apc_invoice ? (
                        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary max-w-full">
                          <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">{uploadedFiles.apc_invoice.fileName}</span>
                        </div>
                      ) : null}
                    </div>

                    <div className="space-y-1.5 min-w-0">
                      <Label htmlFor="file-apc-pg01">
                        3. Formato Solicitud / Cesión (opcional)
                      </Label>
                      <Input
                        id="file-apc-pg01"
                        type="file"
                        accept=".pdf,.doc,.docx"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleUploadFile('pg01_transfer', f);
                        }}
                        className={FILE_INPUT_CLASSES}
                      />
                      {uploadedFiles.pg01_transfer ? (
                        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary max-w-full">
                          <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">{uploadedFiles.pg01_transfer.fileName}</span>
                        </div>
                      ) : null}
                    </div>
                  </div>
                </div>
              ) : null}

              {activeService === 'publicacion' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-border bg-primary-soft/25 p-3.5 sm:p-4 min-w-0">
                  <div className="space-y-1.5 min-w-0">
                    <Label htmlFor="pub-stage" required>
                      Estado del Artículo
                    </Label>
                    <Select value={pubStage} onValueChange={setPubStage}>
                      <SelectTrigger id="pub-stage">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="PUBLICADO">Publicado (con DOI / Vol.)</SelectItem>
                        <SelectItem value="EN_PRENSA">
                          En prensa (In Press / Online First)
                        </SelectItem>
                        <SelectItem value="ACEPTADO">Aceptado con carta oficial</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5 min-w-0">
                    <Label htmlFor="pub-year" required>
                      Año de Publicación
                    </Label>
                    <Input
                      id="pub-year"
                      value={pubYear}
                      onChange={(e) => setPubYear(e.target.value)}
                      className="font-mono tabular-nums"
                    />
                  </div>

                  <div className="space-y-1.5 min-w-0">
                    <Label htmlFor="pub-url">Enlace URL del Artículo</Label>
                    <Input
                      id="pub-url"
                      value={publicUrl}
                      onChange={(e) => setPublicUrl(e.target.value)}
                      placeholder="https://..."
                    />
                  </div>

                  <div className="space-y-1.5 min-w-0">
                    <Label htmlFor="file-pub-pdf">PDF Publicado</Label>
                    <Input
                      id="file-pub-pdf"
                      type="file"
                      accept=".pdf"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleUploadFile('published_pdf', f);
                      }}
                      className={FILE_INPUT_CLASSES}
                    />
                    {uploadedFiles.published_pdf ? (
                      <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary max-w-full">
                        <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{uploadedFiles.published_pdf.fileName}</span>
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : null}

              <div className="space-y-1.5">
                <Label htmlFor="article-notes">
                  Observaciones o comentarios adicionales para tu gestor(a) editorial
                </Label>
                <Textarea
                  id="article-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Indica fechas límite de la revista, coautores Unisimón u observaciones relevantes..."
                />
              </div>

              {activeService === 'traduccion' &&
              shieldVerdict?.shieldTier === 'ROJO_BLOQUEO' ? (
                <div className="rounded-xl border border-danger/40 bg-danger-soft/40 p-3.5 flex items-start gap-3 min-w-0">
                  <Checkbox
                    id="chk-translation-risk-responsibility"
                    checked={translationRiskAccepted}
                    onCheckedChange={(checked) =>
                      setTranslationRiskAccepted(checked === true)
                    }
                    className="mt-0.5 shrink-0"
                  />
                  <Label
                    htmlFor="chk-translation-risk-responsibility"
                    className="text-xs leading-relaxed text-fg font-medium cursor-pointer"
                  >
                    Confirmo que esta traducción se destina a una revista no indexada en Scopus / OJS institucional bajo mi responsabilidad
                  </Label>
                </div>
              ) : null}

              <div className="flex justify-end pt-1">
                <Button
                  type="submit"
                  variant="primary"
                  loading={submitting}
                  disabled={
                    Boolean(uploadingKey) ||
                    isActiveServiceTerminallyRejected ||
                    activeServiceDiagnostic?.kind === 'RECHAZADO' ||
                    (activeService === 'apc' &&
                      (Boolean(journalDiscontinuedWarning) ||
                        shieldVerdict?.shieldTier === 'ROJO_BLOQUEO')) ||
                    (activeService === 'traduccion' &&
                      shieldVerdict?.shieldTier === 'ROJO_BLOQUEO' &&
                      !translationRiskAccepted)
                  }
                  rightIcon={
                    isActiveServiceTerminallyRejected ||
                    activeServiceDiagnostic?.kind === 'RECHAZADO' ? undefined : (
                      <ArrowRight aria-hidden="true" />
                    )
                  }
                  className="w-full sm:w-auto"
                >
                  {isActiveServiceTerminallyRejected ||
                  activeServiceDiagnostic?.kind === 'RECHAZADO'
                    ? 'Solicitud cerrada / No aprobada'
                    : activeServiceDiagnostic?.kind === 'SUBSANAR'
                      ? 'Enviar subsanación y reanudar trámite'
                      : 'Enviar solicitud a Publicaciones'}
                </Button>
              </div>
            </form>
          </div>
        </MetrikSectionCard>
      ) : null}

      {/* ==================================================================== */}
      {/* SERVICIO 5: AGENDAR MENTORÍA                                         */}
      {/* ==================================================================== */}
      {activeService === 'mentoria' ? (
        <MetrikSectionCard
          eyebrow="SERVICIO 05 · ACOMPAÑAMIENTO PERSONALIZADO"
          title="Agendar Sesión de Mentoría Investigativa y Editorial"
          description={`Solicita acompañamiento personalizado con el profesional del Departamento de Publicaciones asignado a tu facultad (${docente?.assignedProfessionalName || 'Equipo Editorial'}).`}
        >
          <form
            onSubmit={(e) => {
              void handleSubmitMentoring(e);
            }}
            className="space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div className="space-y-1.5 min-w-0 sm:col-span-2 lg:col-span-1">
                <Label htmlFor="mentoring-topic" required>
                  Tema principal de la asesoría
                </Label>
                <Select value={mentoringTopic} onValueChange={setMentoringTopic}>
                  <SelectTrigger id="mentoring-topic">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Estrategia de publicación en revista Q1 / Q2 Scopus">
                      Estrategia de publicación en revista Q1 / Q2 Scopus
                    </SelectItem>
                    <SelectItem value="Selección de revista idónea y prevención de depredadoras">
                      Selección de revista idónea y prevención de depredadoras
                    </SelectItem>
                    <SelectItem value="Estructuración y postulación de Libro o Capítulo (Sello Editorial)">
                      Estructuración y postulación de Libro o Capítulo (Sello Editorial)
                    </SelectItem>
                    <SelectItem value="Normalización de perfil ORCID, Scopus Author ID, CvLAC y Metri-K">
                      Normalización de perfil ORCID, Scopus Author ID, CvLAC y Metri-K
                    </SelectItem>
                    <SelectItem value="Atención a pares evaluadores o reducción de porcentaje de similitud">
                      Atención a pares evaluadores o reducción de porcentaje de similitud
                    </SelectItem>
                    <SelectItem value="Requisitos de Avales y Certificados Minciencias">
                      Requisitos de Avales y Certificados Minciencias
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="mentoring-method" required>
                  Canal preferido
                </Label>
                <Select value={mentoringMethod} onValueChange={setMentoringMethod}>
                  <SelectTrigger id="mentoring-method">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Teams">Microsoft Teams (Virtual)</SelectItem>
                    <SelectItem value="Presencial">Presencial — Oficina Publicaciones</SelectItem>
                    <SelectItem value="WhatsApp">Llamada / WhatsApp</SelectItem>
                    <SelectItem value="Correo">Asesoría por Correo</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="mentoring-date" required>
                  Fecha sugerida
                </Label>
                <Input
                  id="mentoring-date"
                  type="date"
                  required
                  value={mentoringDate}
                  onChange={(e) => setMentoringDate(e.target.value)}
                  className="font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="mentoring-notes">
                Detalle de tu consulta o manuscrito en preparación
              </Label>
              <Textarea
                id="mentoring-notes"
                rows={3}
                value={mentoringNotes}
                onChange={(e) => setMentoringNotes(e.target.value)}
                placeholder="Cuéntanos brevemente en qué etapa está tu manuscrito o qué duda puntual deseas resolver..."
              />
            </div>

            <div className="flex justify-end pt-1">
              <Button
                type="submit"
                variant="primary"
                loading={submitting}
                rightIcon={<ArrowRight aria-hidden="true" />}
                className="w-full sm:w-auto"
              >
                Confirmar solicitud de mentoría
              </Button>
            </div>
          </form>
        </MetrikSectionCard>
      ) : null}

      {/* ==================================================================== */}
      {/* SERVICIO 6: POSTULAR LIBRO O CAPÍTULO (OMP)                          */}
      {/* ==================================================================== */}
      {activeService === 'libro' ? (
        <MetrikSectionCard
          eyebrow="SERVICIO 06 · EDICIONES UNIVERSIDAD SIMÓN BOLÍVAR (FLUJO OMP)"
          title="Postular Libro o Capítulo al Sello Editorial"
          description="Radica tu manuscrito para revisión de similitud Compilatio (≤ 20%), Comité Editorial, evaluación doble ciego por mínimo 2 pares externos y publicación con ISBN, DOI Crossref y metadatos ONIX 3.0 / DOAB."
        >
          <form
            onSubmit={(e) => {
              void handleSubmitBookProposal(e);
            }}
            className="space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="book-subtype" required>
                  Modalidad de Obra
                </Label>
                <Select value={bookSubType} onValueChange={setBookSubType}>
                  <SelectTrigger id="book-subtype">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="libro_investigacion">
                      Libro Resultado de Investigación (Minciencias)
                    </SelectItem>
                    <SelectItem value="libro_compilatorio">
                      Libro Compilatorio de Investigación (por capítulos)
                    </SelectItem>
                    <SelectItem value="libro_formacion">
                      Libro de Formación / Texto Académico
                    </SelectItem>
                    <SelectItem value="memorias">
                      Memorias de Evento Científico con ISBN
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="book-project" required>
                  Proyecto de Investigación Vinculado (Minciencias)
                </Label>
                <Input
                  id="book-project"
                  required
                  value={bookProject}
                  onChange={(e) => setBookProject(e.target.value)}
                  placeholder="Nombre o código SIIU del proyecto..."
                />
              </div>

              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="book-pages">Extensión estimada (páginas)</Label>
                <Input
                  id="book-pages"
                  type="number"
                  value={bookPages}
                  onChange={(e) => setBookPages(e.target.value)}
                  className="tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="book-title" required>
                Título Propuesto de la Obra
              </Label>
              <Input
                id="book-title"
                required
                value={bookTitle}
                onChange={(e) => setBookTitle(e.target.value)}
                placeholder="Ingresa el título completo del libro..."
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="book-synopsis" required>
                  Sinopsis Académica Preliminar (Metadatos ONIX)
                </Label>
                <Textarea
                  id="book-synopsis"
                  required
                  rows={3}
                  value={bookSynopsis}
                  onChange={(e) => setBookSynopsis(e.target.value)}
                  placeholder="Resumen del aporte científico, metodología y público objetivo..."
                />
              </div>

              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="book-coauthors">
                  Coautores / Compiladores (Nombre, Cédula e Institución)
                </Label>
                <Textarea
                  id="book-coauthors"
                  rows={3}
                  value={bookCoauthors}
                  onChange={(e) => setBookCoauthors(e.target.value)}
                  placeholder="Lista de coautores internos o externos..."
                />
              </div>
            </div>

            <div className="rounded-xl border border-dashed border-border-strong bg-surface-muted/30 p-3.5 space-y-2 min-w-0">
              <Label htmlFor="file-book-manuscript">
                Manuscrito Completo en Word (.docx) o PDF (opcional al radicar)
              </Label>
              <Input
                id="file-book-manuscript"
                type="file"
                accept=".docx,.doc,.pdf"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleUploadFile('book_manuscript', f);
                }}
                className={FILE_INPUT_CLASSES}
              />
              {uploadingKey === 'book_manuscript' ? (
                <div className="inline-flex items-center gap-2 text-xs text-info">
                  <Spinner size="sm" />
                  <span>Subiendo manuscrito...</span>
                </div>
              ) : null}
              {uploadedFiles.book_manuscript ? (
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary max-w-full">
                  <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    Adjunto cargado: {uploadedFiles.book_manuscript.fileName}
                  </span>
                </div>
              ) : null}
            </div>

            <div className="flex justify-end pt-1">
              <Button
                type="submit"
                variant="primary"
                loading={submitting}
                disabled={Boolean(uploadingKey)}
                rightIcon={<ArrowRight aria-hidden="true" />}
                className="w-full sm:w-auto"
              >
                Postular obra al Sello Editorial
              </Button>
            </div>
          </form>
        </MetrikSectionCard>
      ) : null}

      {/* ==================================================================== */}
      {/* BANDEJA CONSOLIDADA: MIS TRÁMITES EN CURSO                           */}
      {/* ==================================================================== */}
      {activeService === 'mis-tramites' ? (
        <MetrikSectionCard
          eyebrow="SEGUIMIENTO TRANSVERSAL"
          title="Mis Solicitudes y Trámites en Curso"
          description="Consulta el estado de tus expedientes de artículos, sesiones de mentoría, postulaciones OMP y certificados Minciencias, o comparte cada radicado."
        >
          <div className="space-y-4 min-w-0">
            {articlesWithSubsanacion.length > 0 ? (
              <Alert tone="warning">
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 w-full min-w-0">
                  <div className="space-y-2 min-w-0 flex-1">
                    <AlertTitle>
                      {articlesWithSubsanacion.length === 1
                        ? 'Tienes 1 solicitud con subsanación pendiente'
                        : `Tienes ${articlesWithSubsanacion.length} solicitudes con subsanación pendiente`}
                    </AlertTitle>
                    <AlertDescription className="space-y-1.5 text-xs">
                      {articlesWithSubsanacion.map((artItem) => {
                        const diag =
                          articleDiagnosticsMap.get(artItem.id) ??
                          extractArticleServiceActionRequired(artItem);
                        const firstSub = diag.items.find((i) => i.kind === 'SUBSANAR');
                        const summaryReason = firstSub
                          ? canSeeMoney
                            ? firstSub.reason
                            : scrubMonetaryMentions(firstSub.reason)
                          : '';
                        return (
                          <div
                            key={artItem.id}
                            className="flex flex-wrap items-baseline gap-1.5 leading-snug break-words"
                          >
                            <span className="font-mono font-semibold text-fg tabular-nums">
                              {artItem.articleCode}
                            </span>
                            {firstSub ? (
                              <span className="text-fg-muted">
                                ({firstSub.serviceLabel} · {firstSub.stageLabel}):
                              </span>
                            ) : null}
                            <span className="text-fg line-clamp-2">{summaryReason}</span>
                          </div>
                        );
                      })}
                    </AlertDescription>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    leftIcon={<RotateCcw aria-hidden="true" />}
                    onClick={() => {
                      const firstArt = articlesWithSubsanacion[0];
                      if (!firstArt) return;
                      const firstDiag =
                        articleDiagnosticsMap.get(firstArt.id) ??
                        extractArticleServiceActionRequired(firstArt);
                      activateServiceForOperativeArticle(
                        firstArt,
                        firstDiag.primarySubsanarServiceKey ?? undefined,
                      );
                    }}
                    className="shrink-0 self-start"
                  >
                    Subsanar ahora
                  </Button>
                </div>
              </Alert>
            ) : null}

            <Tabs
              value={tramitesTab}
              onValueChange={(v) => selectTramitesTab(v as TramiteTabKey)}
              className="space-y-4"
            >
            <MetrikScrollableTabsList>
              <TabsTrigger value="articulos">
                <FileText className="size-3.5 mr-1.5" aria-hidden="true" />
                <span>Artículos</span>
                <span className="font-mono text-[11px] tabular-nums ml-1.5 opacity-75">
                  ({articles.length})
                </span>
              </TabsTrigger>
              <TabsTrigger value="mentorias">
                <Handshake className="size-3.5 mr-1.5" aria-hidden="true" />
                <span>Mentorías</span>
                <span className="font-mono text-[11px] tabular-nums ml-1.5 opacity-75">
                  ({mentoringList.length})
                </span>
              </TabsTrigger>
              <TabsTrigger value="libros">
                <BookOpen className="size-3.5 mr-1.5" aria-hidden="true" />
                <span>Libros OMP</span>
                <span className="font-mono text-[11px] tabular-nums ml-1.5 opacity-75">
                  ({bookSubmissionsList.length})
                </span>
              </TabsTrigger>
              <TabsTrigger value="certificados">
                <Award className="size-3.5 mr-1.5" aria-hidden="true" />
                <span>Certificados</span>
                <span className="font-mono text-[11px] tabular-nums ml-1.5 opacity-75">
                  ({certificatesList.length})
                </span>
              </TabsTrigger>
            </MetrikScrollableTabsList>

            <TabsContent value="articulos">
              <MetrikDataTable
                stackOnMobile
                columns={articleColumns}
                data={articles}
                searchFn={(row, q) =>
                  row.articleCode.toLowerCase().includes(q) ||
                  row.title.toLowerCase().includes(q) ||
                  (row.journalName || '').toLowerCase().includes(q)
                }
                searchPlaceholder="Buscar por radicado ART, título o revista..."
                searchAriaLabel="Buscar en mis expedientes de artículos"
                emptyTitle="Sin expedientes de artículos activos"
                emptyDescription="Aún no tienes artículos en trámite. Selecciona Similitud, Traducción ENAGO, Pago APC o Notificar Publicación para iniciar uno."
              />
            </TabsContent>

            <TabsContent value="mentorias">
              <MetrikDataTable
                stackOnMobile
                columns={mentoringColumns}
                data={mentoringList}
                searchFn={(row, q) =>
                  row.mentor_name.toLowerCase().includes(q) ||
                  (row.observations || '').toLowerCase().includes(q) ||
                  row.session_date.toLowerCase().includes(q)
                }
                searchPlaceholder="Buscar por mentor, fecha o tema..."
                searchAriaLabel="Buscar en mis sesiones de mentoría"
                emptyTitle="Sin sesiones de mentoría registradas"
                emptyDescription="Selecciona Agendar Mentoría para programar acompañamiento personalizado con el profesional de tu facultad."
              />
            </TabsContent>

            <TabsContent value="libros">
              <MetrikDataTable
                stackOnMobile
                columns={bookColumns}
                data={bookSubmissionsList}
                searchFn={(row, q) =>
                  row.submission_code.toLowerCase().includes(q) ||
                  row.proposed_title.toLowerCase().includes(q) ||
                  (row.project_name || '').toLowerCase().includes(q)
                }
                searchPlaceholder="Buscar por código LIB, título o proyecto..."
                searchAriaLabel="Buscar en mis postulaciones de libros"
                emptyTitle="Sin postulaciones de libros activas"
                emptyDescription="Selecciona Postular Libro / Cap. para radicar una obra ante Ediciones Universidad Simón Bolívar."
              />
            </TabsContent>

            <TabsContent value="certificados">
              <MetrikDataTable
                stackOnMobile
                columns={certificateColumns}
                data={certificatesList}
                searchFn={(row, q) =>
                  String(row.consecutive_number || '').toLowerCase().includes(q) ||
                  (row.title_reference || '').toLowerCase().includes(q) ||
                  row.certificate_type.toLowerCase().includes(q)
                }
                searchPlaceholder="Buscar por consecutivo o título de publicación..."
                searchAriaLabel="Buscar en mis certificados"
                toolbarActions={
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    rightIcon={<ArrowUpRight aria-hidden="true" />}
                  >
                    <Link href="/solicitar-certificado">Solicitar nuevo certificado</Link>
                  </Button>
                }
                emptyTitle="Sin certificados o avales registrados"
                emptyDescription="Acude al portal de Certificados y Avales Minciencias para solicitar soportes bibliográficos."
              />
            </TabsContent>
            </Tabs>
          </div>
        </MetrikSectionCard>
      ) : null}

      {/* Sheet maestro-detalle para consultar un expediente de artículo en móvil/PC */}
      <MetrikResponsiveSheet
        open={detailArticle !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDetailArticle(null);
            setAuditStageFilter('TODOS');
          }
        }}
        eyebrow={detailArticle ? `EXPEDIENTE ${detailArticle.articleCode}` : undefined}
        title={detailArticle?.title || 'Detalle del expediente'}
        description={
          detailArticle
            ? `${detailArticle.journalName || 'Revista en selección'} · Atiende: ${detailArticle.assignedProfessionalName || 'Equipo Editorial'}`
            : undefined
        }
        footer={
          detailArticle
            ? (() => {
                const detailDiag =
                  articleDiagnosticsMap.get(detailArticle.id) ??
                  extractArticleServiceActionRequired(detailArticle);
                const subsanarKey = detailDiag.primarySubsanarServiceKey;
                return (
                  <div className="w-full flex flex-wrap items-center justify-between gap-2">
                    <MetrikNativeShareButton
                      title={`Expediente ${detailArticle.articleCode} — Unisimón`}
                      text={`Expediente ${detailArticle.articleCode}: "${detailArticle.title}" (${detailArticle.journalName || 'Revista en selección'}).`}
                      label="Compartir ficha"
                    />
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      leftIcon={
                        subsanarKey !== null ? (
                          <RotateCcw aria-hidden="true" />
                        ) : undefined
                      }
                      onClick={() => {
                        const target = detailArticle;
                        setDetailArticle(null);
                        activateServiceForOperativeArticle(
                          target,
                          subsanarKey ?? undefined,
                        );
                      }}
                    >
                      {subsanarKey !== null
                        ? 'Subsanar y reenviar'
                        : 'Activar otro servicio en este artículo'}
                    </Button>
                  </div>
                );
              })()
            : undefined
        }
      >
        {detailArticle
          ? (() => {
              const detailDiag =
                articleDiagnosticsMap.get(detailArticle.id) ??
                extractArticleServiceActionRequired(detailArticle);
              const fullAuditEntries = Array.isArray(detailArticle.auditTrail)
                ? detailArticle.auditTrail
                : [];
              const filteredAuditEntries =
                auditStageFilter === 'TODOS'
                  ? fullAuditEntries
                  : auditStageFilter === 'EXPEDIENTE'
                    ? fullAuditEntries.filter(
                        (e) => e.service === 'EXPEDIENTE' || e.service === 'REVISTA',
                      )
                    : fullAuditEntries.filter((e) => e.service === auditStageFilter);
              const titleHistoryEntries = Array.isArray(detailArticle.titleHistory)
                ? detailArticle.titleHistory
                : [];

              return (
                <div className="space-y-3.5 text-xs min-w-0">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="rounded-lg border border-border bg-surface-muted/40 p-3 space-y-1 min-w-0">
                      <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                        1. Similitud Compilatio
                      </div>
                      <Badge
                        tone={resolveStatusTone(detailArticle.similarityService.status)}
                        size="sm"
                      >
                        {formatCleanStatus(detailArticle.similarityService.status)}
                      </Badge>
                      {detailArticle.similarityService.latestPercentage !== null &&
                      detailArticle.similarityService.latestPercentage !== undefined ? (
                        <div className="text-fg-muted tabular-nums">
                          Último reporte: {detailArticle.similarityService.latestPercentage}%
                        </div>
                      ) : null}
                    </div>

                    <div className="rounded-lg border border-border bg-surface-muted/40 p-3 space-y-1 min-w-0">
                      <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                        2. Traducción / Estilo ENAGO
                      </div>
                      <Badge
                        tone={resolveStatusTone(detailArticle.translationService.status)}
                        size="sm"
                      >
                        {formatCleanStatus(detailArticle.translationService.status)}
                      </Badge>
                      {detailArticle.translationService.serviceType ? (
                        <div className="text-fg-muted">
                          {detailArticle.translationService.serviceType}
                        </div>
                      ) : null}
                    </div>

                    <div className="rounded-lg border border-border bg-surface-muted/40 p-3 space-y-1 min-w-0">
                      <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                        3. Financiación APC
                      </div>
                      <Badge
                        tone={resolveStatusTone(detailArticle.apcService.status)}
                        size="sm"
                      >
                        {formatCleanStatus(detailArticle.apcService.status)}
                      </Badge>
                      {canSeeMoney && detailArticle.apcService.invoiceAmountOriginal ? (
                        <div className="text-fg-muted font-mono tabular-nums">
                          {detailArticle.apcService.currency}{' '}
                          {detailArticle.apcService.invoiceAmountOriginal}
                        </div>
                      ) : null}
                    </div>

                    <div className="rounded-lg border border-border bg-surface-muted/40 p-3 space-y-1 min-w-0">
                      <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                        4. Reporte Metri-K
                      </div>
                      <Badge
                        tone={resolveStatusTone(detailArticle.publicationReport.status)}
                        size="sm"
                      >
                        {formatCleanStatus(detailArticle.publicationReport.status)}
                      </Badge>
                      {detailArticle.publicationReport.doi ? (
                        <div className="text-fg-muted font-mono truncate">
                          DOI: {detailArticle.publicationReport.doi}
                        </div>
                      ) : null}
                    </div>
                  </div>

                  {detailDiag.items.length > 0 ||
                  fullAuditEntries.length > 0 ||
                  titleHistoryEntries.length > 1 ? (
                    <>
                      <Separator />
                      <div className="space-y-3 min-w-0">
                        <div className="flex items-center gap-1.5 font-display text-sm font-semibold text-fg">
                          <History className="size-4 text-primary shrink-0" aria-hidden="true" />
                          <span>Observaciones y decisiones editoriales</span>
                        </div>

                        {detailDiag.items.length > 0 ? (
                          <div className="space-y-2 min-w-0">
                            {detailDiag.items.map((item) => {
                              const cleanReason = canSeeMoney
                                ? item.reason
                                : scrubMonetaryMentions(item.reason);
                              const formattedDate = formatShortDate(item.at);
                              return (
                                <div
                                  key={`${item.service}-${item.status}`}
                                  className={cn(
                                    'rounded-lg border p-3 space-y-2 min-w-0',
                                    item.kind === 'RECHAZADO'
                                      ? 'border-danger/40 bg-danger-soft/35'
                                      : 'border-warning/45 bg-warning-soft/45',
                                  )}
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <Badge
                                        size="sm"
                                        tone={
                                          item.kind === 'RECHAZADO' ? 'danger' : 'warning'
                                        }
                                      >
                                        {item.kind === 'RECHAZADO'
                                          ? 'Rechazo definitivo'
                                          : 'Requiere subsanación'}
                                      </Badge>
                                      <span className="font-semibold text-fg">
                                        {item.serviceLabel}
                                      </span>
                                      {item.attemptInfo ? (
                                        <span className="font-mono text-[11px] text-fg-muted tabular-nums">
                                          ({item.attemptInfo})
                                        </span>
                                      ) : null}
                                    </div>
                                    {formattedDate ? (
                                      <span className="font-mono text-[11px] text-fg-muted tabular-nums">
                                        {formattedDate}
                                      </span>
                                    ) : null}
                                  </div>

                                  <div className="text-[11px] text-fg-muted">
                                    <strong className="text-fg">Etapa:</strong> {item.stageLabel}{' '}
                                    · <strong className="text-fg">Responsable:</strong>{' '}
                                    {item.actorName}
                                  </div>

                                  <p className="text-xs text-fg leading-relaxed break-words">
                                    {cleanReason}
                                  </p>

                                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                                    {item.reportPdfUrl ? (
                                      <a
                                        href={item.reportPdfUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 text-xs font-semibold text-info hover:underline"
                                      >
                                        <span>Ver reporte Compilatio (PDF)</span>
                                        <ExternalLink
                                          className="size-3.5 shrink-0"
                                          aria-hidden="true"
                                        />
                                      </a>
                                    ) : (
                                      <span />
                                    )}

                                    {item.kind === 'SUBSANAR' ? (
                                      <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        leftIcon={<RotateCcw aria-hidden="true" />}
                                        onClick={() => {
                                          const target = detailArticle;
                                          setDetailArticle(null);
                                          activateServiceForOperativeArticle(
                                            target,
                                            item.serviceKey,
                                          );
                                        }}
                                      >
                                        Subsanar y reenviar
                                      </Button>
                                    ) : null}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        ) : null}

                        {titleHistoryEntries.length > 1 ? (
                          <div className="rounded-lg border border-border bg-surface-muted/30 p-3 space-y-2 min-w-0">
                            <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                              Historial de títulos del manuscrito ({titleHistoryEntries.length})
                            </div>
                            <div className="space-y-1.5">
                              {titleHistoryEntries.map((th, idx) => {
                                const thDate = formatDateTimeTabular(th.changedAt);
                                return (
                                  <div
                                    key={`${th.changedAt}-${idx}`}
                                    className="border-b border-border/60 last:border-b-0 pb-1.5 last:pb-0 space-y-0.5"
                                  >
                                    <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                                      <Badge size="sm" tone="neutral">
                                        {th.service || 'EXPEDIENTE'}
                                        {th.language ? ` · ${th.language}` : ''}
                                      </Badge>
                                      {thDate ? (
                                        <span className="font-mono text-fg-subtle tabular-nums">
                                          {thDate}
                                        </span>
                                      ) : null}
                                    </div>
                                    <div className="text-fg break-words leading-snug">
                                      {th.title}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        ) : null}

                        {fullAuditEntries.length > 0 ? (
                          <div className="rounded-lg border border-border bg-surface-muted/30 p-3 space-y-2.5 min-w-0">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle tabular-nums">
                                Bitácora completa del expediente ({fullAuditEntries.length})
                              </div>
                              {auditStageFilter !== 'TODOS' ? (
                                <span className="font-mono text-[10px] text-fg-muted tabular-nums">
                                  Mostrando {filteredAuditEntries.length} de {fullAuditEntries.length}
                                </span>
                              ) : null}
                            </div>

                            {fullAuditEntries.length > 4 ? (
                              <MetrikChipFilterBar
                                items={ARTICLE_AUDIT_FILTER_CHIPS}
                                value={auditStageFilter}
                                onChange={setAuditStageFilter}
                                ariaLabel="Filtrar bitácora del expediente por etapa"
                              />
                            ) : null}

                            {filteredAuditEntries.length > 0 ? (
                              <div className="space-y-2">
                                {filteredAuditEntries.map((entry) => {
                                  const actionText = canSeeMoney
                                    ? entry.action
                                    : scrubMonetaryMentions(entry.action);
                                  const detailText = entry.detail
                                    ? canSeeMoney
                                      ? entry.detail
                                      : scrubMonetaryMentions(entry.detail)
                                    : '';
                                  const entryDateTime = formatDateTimeTabular(entry.at);
                                  const evBadge = classifyAuditEventBadge(
                                    actionText,
                                    detailText,
                                  );
                                  return (
                                    <div
                                      key={entry.id}
                                      className="border-b border-border/60 last:border-b-0 pb-2 last:pb-0 space-y-1"
                                    >
                                      <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          <span className="font-mono font-semibold text-primary">
                                            {entry.service}
                                          </span>
                                          <Badge size="sm" tone={evBadge.tone}>
                                            {evBadge.label}
                                          </Badge>
                                        </div>
                                        <span className="font-mono text-fg-subtle tabular-nums">
                                          {entry.actorName}
                                          {entryDateTime ? ` · ${entryDateTime}` : ''}
                                        </span>
                                      </div>
                                      <div className="text-fg break-words leading-snug">
                                        {actionText}
                                      </div>
                                      {detailText ? (
                                        <div className="text-fg-muted break-words leading-snug">
                                          {detailText}
                                        </div>
                                      ) : null}
                                    </div>
                                  );
                                })}
                              </div>
                            ) : (
                              <div className="rounded-md border border-dashed border-border bg-surface px-3 py-3 text-center text-xs text-fg-muted">
                                Sin registros en bitácora para la etapa seleccionada.
                              </div>
                            )}
                          </div>
                        ) : null}
                      </div>
                    </>
                  ) : null}

                  <Separator />

                  <div className="space-y-1 text-fg-muted">
                    {detailArticle.originalTitle &&
                    detailArticle.originalTitle !== detailArticle.title ? (
                      <div>
                        <strong className="text-fg">Título antecedente:</strong>{' '}
                        {detailArticle.originalTitle}
                      </div>
                    ) : null}
                    <div>
                      <strong className="text-fg">Facultad:</strong> {detailArticle.faculty} (
                      {detailArticle.campus})
                    </div>
                    <div>
                      <strong className="text-fg">Cuartil / Indexación:</strong>{' '}
                      {detailArticle.quartile || '—'} ·{' '}
                      {detailArticle.indexing || 'Scopus'}
                    </div>
                    {detailArticle.issn ? (
                      <div className="font-mono">
                        <strong className="font-sans text-fg">ISSN:</strong>{' '}
                        {detailArticle.issn}
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })()
          : null}
      </MetrikResponsiveSheet>

      {/* Sheet maestro-detalle para consultar la Bitácora 100% completa de un Certificado / Aval */}
      <MetrikResponsiveSheet
        open={detailCertificate !== null}
        onOpenChange={(open) => {
          if (!open) setDetailCertificate(null);
        }}
        eyebrow={
          detailCertificate
            ? `CERTIFICADO ${
                detailCertificate.consecutive_number
                  ? `#${detailCertificate.consecutive_number}`
                  : 'EN TRÁMITE'
              }`
            : undefined
        }
        title={
          detailCertificate?.title_reference ||
          detailCertificate?.certificate_type ||
          'Bitácora del certificado'
        }
        description={
          detailCertificate ? detailCertificate.certificate_type : undefined
        }
        footer={
          detailCertificate ? (
            <div className="w-full flex flex-wrap items-center justify-between gap-2">
              <MetrikNativeShareButton
                title={`Certificado ${detailCertificate.consecutive_number || 'en trámite'} — Unisimón`}
                text={`Certificado / Aval Minciencias: "${detailCertificate.title_reference || detailCertificate.certificate_type}". Consecutivo: ${detailCertificate.consecutive_number || 'En trámite'} · Estado: ${formatCleanStatus(detailCertificate.status)}.`}
                url={detailCertificate.file_url || undefined}
                label="Compartir"
              />
              <div className="flex flex-wrap items-center gap-2">
                {detailCertificate.generated_data?.verification_code ? (
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    leftIcon={<ShieldCheck aria-hidden="true" />}
                    rightIcon={<ExternalLink aria-hidden="true" />}
                  >
                    <Link
                      href={`/verificar/${encodeURIComponent(
                        detailCertificate.generated_data.verification_code,
                      )}`}
                      target="_blank"
                    >
                      Verificar QR
                    </Link>
                  </Button>
                ) : null}
                {detailCertificate.file_url ? (
                  <Button
                    asChild
                    variant="primary"
                    size="sm"
                    rightIcon={<ExternalLink aria-hidden="true" />}
                  >
                    <a
                      href={detailCertificate.file_url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Descargar PDF
                    </a>
                  </Button>
                ) : null}
              </div>
            </div>
          ) : undefined
        }
      >
        {detailCertificate
          ? (() => {
              const certTimeline = synthesizeCertificateTimeline(detailCertificate);
              const certStatusLow = (detailCertificate.status || '')
                .toLowerCase()
                .trim();
              const certWfLow = (
                detailCertificate.generated_data?.workflow_status || ''
              )
                .toLowerCase()
                .trim();
              const certIsObservado =
                certStatusLow === 'observado' || certWfLow === 'observado';
              const verificationCode =
                detailCertificate.generated_data?.verification_code || null;

              return (
                <div className="space-y-3.5 text-xs min-w-0">
                  <div className="rounded-lg border border-border bg-surface-muted/40 p-3 space-y-2 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                        Estado actual del trámite
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge
                          size="sm"
                          tone={resolveStatusTone(detailCertificate.status)}
                        >
                          {formatCleanStatus(detailCertificate.status)}
                        </Badge>
                        {certIsObservado ? (
                          <Badge size="sm" tone="warning">
                            Con observación
                          </Badge>
                        ) : null}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-fg-muted">
                      <div className="tabular-nums">
                        <strong className="text-fg">Consecutivo:</strong>{' '}
                        <span className="font-mono">
                          {detailCertificate.consecutive_number
                            ? `#${detailCertificate.consecutive_number}`
                            : 'En asignación'}
                        </span>
                      </div>
                      {detailCertificate.issue_date ? (
                        <div className="tabular-nums">
                          <strong className="text-fg">Fecha expedición:</strong>{' '}
                          <span className="font-mono">
                            {formatShortDate(detailCertificate.issue_date)}
                          </span>
                        </div>
                      ) : null}
                      {verificationCode ? (
                        <div className="sm:col-span-2 tabular-nums">
                          <strong className="text-fg">Código QR verificable:</strong>{' '}
                          <Link
                            href={`/verificar/${encodeURIComponent(verificationCode)}`}
                            target="_blank"
                            className="font-mono font-semibold text-info hover:underline inline-flex items-center gap-1"
                          >
                            <span>{verificationCode}</span>
                            <ExternalLink
                              className="size-3 shrink-0"
                              aria-hidden="true"
                            />
                          </Link>
                        </div>
                      ) : null}
                    </div>
                  </div>

                  <Separator />

                  <div className="space-y-2.5 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 font-display text-sm font-semibold text-fg">
                        <History
                          className="size-4 text-primary shrink-0"
                          aria-hidden="true"
                        />
                        <span>Línea de tiempo del certificado</span>
                      </div>
                      <span className="font-mono text-[11px] text-fg-subtle tabular-nums">
                        {certTimeline.length}{' '}
                        {certTimeline.length === 1 ? 'hito' : 'hitos'}
                      </span>
                    </div>

                    <div className="space-y-2 min-w-0">
                      {certTimeline.map((ev) => {
                        const formattedDt = formatDateTimeTabular(ev.at);
                        const cleanDetail = ev.detail
                          ? canSeeMoney
                            ? ev.detail
                            : scrubMonetaryMentions(ev.detail)
                          : null;
                        const cleanSecondary = ev.secondaryDetail
                          ? canSeeMoney
                            ? ev.secondaryDetail
                            : scrubMonetaryMentions(ev.secondaryDetail)
                          : null;

                        return (
                          <div
                            key={ev.id}
                            className={cn(
                              'rounded-lg border p-3 space-y-1.5 min-w-0',
                              ev.badgeTone === 'danger'
                                ? 'border-danger/40 bg-danger-soft/35'
                                : ev.badgeTone === 'warning'
                                  ? 'border-warning/45 bg-warning-soft/45'
                                  : 'border-border bg-surface-muted/30',
                            )}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Badge size="sm" tone={ev.badgeTone}>
                                  {ev.badgeLabel}
                                </Badge>
                                <span className="font-semibold text-fg">
                                  {ev.stageLabel}
                                </span>
                              </div>
                              {formattedDt ? (
                                <span className="font-mono text-fg-subtle tabular-nums">
                                  {formattedDt}
                                </span>
                              ) : null}
                            </div>

                            <div className="text-xs font-medium text-fg break-words leading-snug">
                              {ev.title}
                            </div>

                            {cleanDetail ? (
                              <div className="text-xs text-fg-muted break-words leading-relaxed">
                                {cleanDetail}
                              </div>
                            ) : null}

                            {cleanSecondary ? (
                              <div className="text-[11px] text-fg-subtle break-words leading-snug">
                                {cleanSecondary}
                              </div>
                            ) : null}

                            <div className="font-mono text-[10px] text-fg-subtle">
                              Responsable: {ev.actorName}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })()
          : null}
      </MetrikResponsiveSheet>
    </MetrikPageShell>
  );
}

export default function SolicitarServiciosPage() {
  return (
    <Suspense
      fallback={
        <MetrikPageShell>
          <MetrikLoadingState kpiCount={4} rows={5} />
        </MetrikPageShell>
      }
    >
      <SolicitarServiciosContent />
    </Suspense>
  );
}
