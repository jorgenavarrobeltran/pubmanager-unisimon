'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ReactNode,
} from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  Award,
  BarChart3,
  BookOpen,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  Globe2,
  History,
  Inbox,
  Layers,
  MessageSquareWarning,
  Paperclip,
  PenTool,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import type {
  CertificateGeneratedData,
  PrefillData,
} from '@/components/CertificateForm';
import {
  CATEGORY_LABELS,
  getMincienciasProduct,
  type CertificateCategory,
  type MincienciasProductCode,
  type OriginType,
} from '@/lib/certificateTemplateMap';
import { readInitialUrlParam, syncParamsToUrl } from '@/lib/useUrlSyncedState';
import {
  buildCompleteCertificateTimeline,
  type CertificateWorkflowEvent,
  type CertificateWorkflowStage,
} from '@/lib/certificateHistory';
import {
  Alert,
  AlertDescription,
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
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
  Skeleton,
  Tabs,
  TabsContent,
  TabsTrigger,
  Textarea,
  cn,
  toast,
  type MetrikBadgeTone,
  type MetrikKpiItem,
  type MetrikSegmentTone,
} from '@/components/ui/metrik-patterns';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';

const CertificateForm = dynamic(() => import('@/components/CertificateForm'), {
  ssr: false,
});

const FormsImportModal = dynamic(() => import('@/components/FormsImportModal'), {
  ssr: false,
});

const CertificateSignatureModal = dynamic(
  () => import('@/components/CertificateSignatureModal'),
  { ssr: false },
);

const MincienciasGuideTab = dynamic(() => import('@/components/MincienciasGuideTab'), {
  loading: () => <Skeleton className="h-72 w-full rounded-xl" />,
});

interface BookRepositoryRow {
  title: string | null;
  isbn_print: string | null;
  isbn_digital: string | null;
  repository_url: string | null;
}

interface Certificate {
  id: string;
  certificate_type: string;
  consecutive_number: number;
  recipient_name: string;
  recipient_cedula: string | null;
  recipient_document_type?: string | null;
  title_reference: string | null;
  description: string | null;
  document_category: CertificateCategory | null;
  publication_type: string | null;
  editorial_type: string | null;
  template_file: string | null;
  file_url: string | null;
  storage_path: string | null;
  generated_data: CertificateGeneratedData | null;
  requester_name: string | null;
  requester_email: string | null;
  request_channel: string | null;
  status: string;
  issue_date: string;
  created_at: string;
}

interface ReportStatsRow {
  id: string;
  label: string;
  isTotal?: boolean;
  total: number;
  internos: number;
  externos: number;
  atendidas: number;
  en_proceso: number;
  pendientes: number;
  rechazadas: number;
}

type CertTab = 'bandeja' | 'firmas' | 'metricas' | 'guia';
type OriginFilter = 'all' | 'interno' | 'externo';
type FirmasSubfilter = 'pendientes' | 'firmados';

const ALLOWED_TABS = ['bandeja', 'firmas', 'metricas', 'guia'] as const;
const ALLOWED_ORIGINS = ['all', 'interno', 'externo'] as const;

const STATUS_META: Record<string, { label: string; tone: MetrikBadgeTone }> = {
  solicitado: { label: 'Solicitado', tone: 'info' },
  en_firma: { label: 'En Firma Vicerrectoría', tone: 'warning' },
  observado: { label: 'Con Observación', tone: 'danger' },
  generado: { label: 'Proyectado (Jefatura)', tone: 'primary' },
  expedido: { label: 'Firmado y Publicado', tone: 'success' },
  firmado: { label: 'Firmado y Publicado', tone: 'success' },
  atendido: { label: 'Entregado al Profesor', tone: 'success' },
  entregado: { label: 'Entregado al Profesor', tone: 'success' },
  rechazado: { label: 'Rechazado', tone: 'danger' },
};

const SELECTABLE_WORKFLOW_STATUSES = [
  { value: 'solicitado', label: 'Solicitado' },
  { value: 'en_firma', label: 'En Firma Vicerrectoría' },
  { value: 'observado', label: 'Con Observación' },
  { value: 'generado', label: 'Proyectado (Jefatura)' },
  { value: 'expedido', label: 'Firmado y Publicado' },
  { value: 'atendido', label: 'Entregado al Profesor' },
  { value: 'rechazado', label: 'Rechazado' },
] as const;

const CATEGORY_TONES: Record<CertificateCategory, MetrikSegmentTone> = {
  aval: 'primary',
  creditos: 'info',
  evaluacion: 'warning',
  erl: 'info',
  no_especializada: 'warning',
  formacion: 'success',
  manual_guia: 'primary',
  boletin: 'info',
  certificado_editorial: 'warning',
  declaracion: 'neutral',
};

const ALL_CATEGORIES = Object.keys(CATEGORY_LABELS) as CertificateCategory[];

const WORKFLOW_STAGE_META: Record<
  CertificateWorkflowStage,
  { label: string; tone: MetrikBadgeTone }
> = {
  SOLICITADO: { label: 'Solicitado', tone: 'neutral' },
  PROYECTADO: { label: 'Proyectado', tone: 'primary' },
  EN_FIRMA: { label: 'En Firma Vicerrectoría', tone: 'primary' },
  OBSERVADO: { label: 'Observado', tone: 'warning' },
  SUBSANADO: { label: 'Subsanado', tone: 'info' },
  EXPEDIDO: { label: 'Expedido con QR', tone: 'success' },
  ENTREGADO: { label: 'Entregado', tone: 'success' },
  RECHAZADO: { label: 'Rechazado', tone: 'danger' },
  ESTADO: { label: 'Actualización', tone: 'neutral' },
};

function getWorkflowStageIcon(stage: CertificateWorkflowStage): ReactNode {
  switch (stage) {
    case 'SOLICITADO':
      return <Inbox className="size-3.5 shrink-0" aria-hidden="true" />;
    case 'PROYECTADO':
      return <FileText className="size-3.5 shrink-0" aria-hidden="true" />;
    case 'EN_FIRMA':
      return <PenTool className="size-3.5 shrink-0" aria-hidden="true" />;
    case 'OBSERVADO':
      return <MessageSquareWarning className="size-3.5 shrink-0" aria-hidden="true" />;
    case 'SUBSANADO':
      return <RefreshCw className="size-3.5 shrink-0" aria-hidden="true" />;
    case 'EXPEDIDO':
      return <ShieldCheck className="size-3.5 shrink-0" aria-hidden="true" />;
    case 'ENTREGADO':
      return <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />;
    case 'RECHAZADO':
      return <XCircle className="size-3.5 shrink-0" aria-hidden="true" />;
    case 'ESTADO':
      return <History className="size-3.5 shrink-0" aria-hidden="true" />;
  }
}

function formatTimelineDateTime(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return new Date(ms).toLocaleString('es-CO', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function CertificateHistorySheet({
  cert,
  canProject,
  onClose,
  onEditObserved,
}: {
  cert: Certificate;
  canProject: boolean;
  onClose: () => void;
  onEditObserved: (target: Certificate) => void;
}) {
  const gd = cert.generated_data || {};
  const dispStatus = getDisplayStatus(cert);
  const statusMeta = STATUS_META[dispStatus] || { label: dispStatus, tone: 'neutral' as const };
  const timeline = useMemo<CertificateWorkflowEvent[]>(
    () => buildCompleteCertificateTimeline(cert),
    [cert],
  );

  const summary = useMemo(() => {
    let devoluciones = 0;
    let subsanaciones = 0;
    for (const ev of timeline) {
      if (ev.stage === 'OBSERVADO' || ev.stage === 'RECHAZADO') devoluciones += 1;
      if (ev.stage === 'SUBSANADO') subsanaciones += 1;
    }
    return { devoluciones, subsanaciones };
  }, [timeline]);

  const qrCode =
    typeof gd.verification_code === 'string' && gd.verification_code.trim()
      ? gd.verification_code.trim()
      : null;
  const workTitle = cert.title_reference || gd.libro_titulo || 'Publicación Académica';

  return (
    <MetrikResponsiveSheet
      open
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
      eyebrow={`BITÁCORA INMUTABLE · CONSECUTIVO #${cert.consecutive_number}`}
      title={cert.recipient_name || 'Investigador Unisimón'}
      description={
        <div className="min-w-0 space-y-1.5 pt-1">
          <div className="text-xs sm:text-sm font-medium text-fg break-words">
            {workTitle}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={statusMeta.tone} size="sm" dot>
              {statusMeta.label}
            </Badge>
            {qrCode ? (
              <Link
                href={`/verificar/${encodeURIComponent(qrCode)}`}
                target="_blank"
                className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-muted/70 px-2 py-0.5 font-mono text-[11px] font-semibold text-primary hover:underline tabular-nums"
              >
                <ShieldCheck className="size-3 shrink-0" aria-hidden="true" />
                <span>{qrCode}</span>
                <ExternalLink className="size-2.5 shrink-0" aria-hidden="true" />
              </Link>
            ) : null}
          </div>
        </div>
      }
      desktopClassName="sm:max-w-xl"
      footer={
        <div className="w-full flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[11px] text-fg-subtle tabular-nums">
            {timeline.length} {timeline.length === 1 ? 'hito registrado' : 'hitos registrados'}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {canProject && dispStatus === 'observado' ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                leftIcon={<Send aria-hidden="true" />}
                onClick={() => onEditObserved(cert)}
              >
                Corregir y Reenviar
              </Button>
            ) : null}
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Cerrar
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4 min-w-0">
        {summary.devoluciones > 0 || summary.subsanaciones > 0 ? (
          <Alert tone="warning" icon={<MessageSquareWarning aria-hidden="true" />}>
            <AlertTitle>Resumen de Revisiones y Subsanaciones</AlertTitle>
            <AlertDescription>
              <span className="tabular-nums">
                Este expediente registra{' '}
                <strong>
                  {summary.devoluciones}{' '}
                  {summary.devoluciones === 1
                    ? 'devolución con observación'
                    : 'devoluciones con observación'}
                </strong>{' '}
                y{' '}
                <strong>
                  {summary.subsanaciones}{' '}
                  {summary.subsanaciones === 1 ? 'subsanación' : 'subsanaciones'}
                </strong>
                .
              </span>
            </AlertDescription>
          </Alert>
        ) : null}

        <div className="flex items-center justify-between gap-2">
          <div className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
            Línea de tiempo (más reciente primero)
          </div>
        </div>

        <ol className="relative border-l border-border ml-2.5 pl-4 space-y-3 min-w-0">
          {timeline.map((ev, idx) => {
            const stageMeta = WORKFLOW_STAGE_META[ev.stage] || WORKFLOW_STAGE_META.ESTADO;
            const chronologicalStep = timeline.length - idx;
            const detailBoxTone =
              ev.stage === 'OBSERVADO'
                ? 'border-warning/35 bg-warning-soft/35 text-fg'
                : ev.stage === 'SUBSANADO'
                  ? 'border-info/35 bg-info-soft/35 text-fg'
                  : ev.stage === 'RECHAZADO'
                    ? 'border-danger/35 bg-danger-soft/30 text-danger'
                    : 'border-border bg-surface-muted/50 text-fg-muted';

            return (
              <li key={ev.id || `${ev.stage}-${ev.at}-${idx}`} className="relative min-w-0">
                <span
                  aria-hidden="true"
                  className={cn(
                    'absolute -left-[21px] top-3 size-2.5 rounded-full ring-4 ring-surface',
                    ev.stage === 'OBSERVADO'
                      ? 'bg-warning'
                      : ev.stage === 'SUBSANADO'
                        ? 'bg-info'
                        : ev.stage === 'EXPEDIDO' || ev.stage === 'ENTREGADO'
                          ? 'bg-success'
                          : ev.stage === 'RECHAZADO'
                            ? 'bg-danger'
                            : 'bg-primary',
                  )}
                />
                <Card className="rounded-xl bg-surface min-w-0">
                  <CardContent className="p-3.5 space-y-2 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={stageMeta.tone} size="sm">
                          <span className="inline-flex items-center gap-1">
                            {getWorkflowStageIcon(ev.stage)}
                            <span>{stageMeta.label}</span>
                          </span>
                        </Badge>
                        <span className="font-mono text-[11px] text-fg-subtle tabular-nums">
                          #{chronologicalStep}
                        </span>
                      </div>
                      <time
                        dateTime={ev.at}
                        className="font-mono text-[11px] text-fg-muted tabular-nums"
                      >
                        {formatTimelineDateTime(ev.at)}
                      </time>
                    </div>

                    <div className="text-xs sm:text-sm font-semibold text-fg break-words">
                      {ev.action}
                    </div>

                    <div className="text-xs text-fg-muted break-words">
                      Responsable: <strong className="text-fg">{ev.actorName}</strong>
                    </div>

                    {ev.detail ? (
                      <div
                        className={cn(
                          'rounded-lg border px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap break-words',
                          detailBoxTone,
                        )}
                      >
                        {ev.detail}
                      </div>
                    ) : null}
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ol>
      </div>
    </MetrikResponsiveSheet>
  );
}

function getDisplayStatus(c: Certificate): string {
  if (c.status === 'solicitado' && c.generated_data?.workflow_status === 'observado') {
    return 'observado';
  }
  return c.status;
}

function normalizeEditableStatus(dispStatus: string): string {
  if (dispStatus === 'firmado') return 'expedido';
  if (dispStatus === 'entregado') return 'atendido';
  if (SELECTABLE_WORKFLOW_STATUSES.some((s) => s.value === dispStatus)) {
    return dispStatus;
  }
  return 'solicitado';
}

function resolveOrigin(c: Certificate): OriginType {
  if (
    c.generated_data?.origin_type === 'externo' ||
    c.generated_data?.origin_type === 'interno'
  ) {
    return c.generated_data.origin_type;
  }
  if (
    c.certificate_type === 'cert-institucional-editorial' ||
    c.editorial_type === 'sello_propio'
  ) {
    return 'interno';
  }
  if (
    c.editorial_type === 'editorial_externa' ||
    c.editorial_type === 'editorial_extranjera' ||
    c.document_category === 'certificado_editorial' ||
    (c.certificate_type || '').toLowerCase().includes('extranjera') ||
    (c.certificate_type || '').toLowerCase().includes('externa')
  ) {
    return 'externo';
  }
  return 'interno';
}

function getPublicVerifyUrl(cert: Certificate): string | undefined {
  const code = cert.generated_data?.verification_code;
  if (code) {
    if (typeof window !== 'undefined') {
      return `${window.location.origin}/verificar/${encodeURIComponent(String(code))}`;
    }
    return `/verificar/${encodeURIComponent(String(code))}`;
  }
  if (cert.generated_data?.verification_url) {
    return String(cert.generated_data.verification_url);
  }
  if (cert.file_url) {
    return cert.file_url;
  }
  return undefined;
}

export default function CertificatesPage() {
  const { profile, isReadOnly } = useAuth();
  const isSignatureManager = profile?.role === 'gestor_firmas';
  const canEdit = !isReadOnly('certificates');
  const canProject = canEdit && !isSignatureManager;

  // Derived activeTab without synchronous setState in useEffect
  const [userSelectedTab, setUserSelectedTab] = useState<CertTab | null>(() => {
    const raw = readInitialUrlParam<CertTab | ''>('tab', '', ['', ...ALLOWED_TABS]);
    return raw || null;
  });
  const activeTab: CertTab = userSelectedTab ?? (isSignatureManager ? 'firmas' : 'bandeja');

  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Modals & sheets
  const [showForm, setShowForm] = useState(false);
  const [prefillData, setPrefillData] = useState<PrefillData | undefined>(undefined);
  const [showFormsImport, setShowFormsImport] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Certificate | null>(null);
  const [observeTarget, setObserveTarget] = useState<Certificate | null>(null);
  const [observeNote, setObserveNote] = useState('');
  const [submittingObservation, setSubmittingObservation] = useState(false);
  const [historyTarget, setHistoryTarget] = useState<Certificate | null>(null);
  const [viewerQueue, setViewerQueue] = useState<{
    list: Certificate[];
    index: number;
  } | null>(null);

  // URL-synced filters
  const [originFilter, setOriginFilter] = useState<OriginFilter>(() =>
    readInitialUrlParam<OriginFilter>('origen', 'all', ALLOWED_ORIGINS),
  );
  const [filterStatus, setFilterStatus] = useState<string>(() =>
    readInitialUrlParam<string>('estado', 'all'),
  );
  const [filterCategory, setFilterCategory] = useState<string>(() =>
    readInitialUrlParam<string>('categoria', 'all'),
  );
  const [firmasSubfilter, setFirmasSubfilter] = useState<FirmasSubfilter>('pendientes');

  // Upload, download & copy state
  const [uploadingCertId, setUploadingCertId] = useState<string | null>(null);
  const [downloadingCertId, setDownloadingCertId] = useState<string | null>(null);
  const [copiedPortalUrl, setCopiedPortalUrl] = useState(false);

  const signedFileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingUploadCertRef = useRef<Certificate | null>(null);

  const supabase = useMemo(() => createClient(), []);

  // Keep URL query params synchronized (no setState inside effect)
  useEffect(() => {
    const defaultTab: CertTab = isSignatureManager ? 'firmas' : 'bandeja';
    syncParamsToUrl(
      {
        tab: activeTab,
        origen: originFilter,
        estado: filterStatus,
        categoria: filterCategory,
      },
      {
        tab: defaultTab,
        origen: 'all',
        estado: 'all',
        categoria: 'all',
      },
    );
  }, [activeTab, originFilter, filterStatus, filterCategory, isSignatureManager]);

  const fetchCertificates = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [{ data, error }, { data: bRows }] = await Promise.all([
        supabase
          .from('certificates')
          .select('*')
          .order('consecutive_number', { ascending: false }),
        supabase
          .from('books')
          .select('title, isbn_print, isbn_digital, repository_url')
          .not('repository_url', 'is', null),
      ]);

      if (error) {
        setLoadError(error.message || 'No fue posible consultar los expedientes de certificados.');
        return;
      }

      if (data) {
        const normIsbn = (s: unknown) =>
          String(s || '').replace(/[^0-9Xx]/g, '').toUpperCase();
        const normTxt = (s: unknown) =>
          String(s || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, ' ')
            .trim();
        const byIsbn = new Map<string, string>();
        const byTitle = new Map<string, string>();
        ((bRows as BookRepositoryRow[] | null) || []).forEach((b) => {
          const cleanUrl = String(b.repository_url || '')
            .trim()
            .replace(/^http:\/\/hdl\.handle\.net\//i, 'https://hdl.handle.net/')
            .replace(/^http:\/\/bonga\.unisimon\.edu\.co\//i, 'https://bonga.unisimon.edu.co/');
          if (!cleanUrl) return;
          const i1 = normIsbn(b.isbn_digital);
          const i2 = normIsbn(b.isbn_print);
          const t = normTxt(b.title);
          if (i1.length >= 10) byIsbn.set(i1, cleanUrl);
          if (i2.length >= 10) byIsbn.set(i2, cleanUrl);
          if (t.length > 8) byTitle.set(t, cleanUrl);
        });

        const enriched = (data as Certificate[]).map((cert) => {
          const gd = cert.generated_data || {};
          if (gd.url_bonga || gd.enlace_repositorio) return cert;
          const candIsbns = [
            gd.isbn_digital,
            gd.isbn_impreso,
            gd.isbn_completo,
            gd.codigo_issn_isbn,
            gd.isbn_deposito,
          ]
            .flatMap((raw) => String(raw || '').split(/[\/,;|\s]+/))
            .map(normIsbn)
            .filter((x) => x.length >= 10);
          let foundUrl = '';
          for (const ci of candIsbns) {
            if (byIsbn.has(ci)) {
              foundUrl = byIsbn.get(ci)!;
              break;
            }
          }
          if (!foundUrl) {
            for (const rawT of [
              gd.libro_titulo,
              cert.title_reference,
              gd.titulo_publicacion,
              gd.titulo_obra,
            ]) {
              const nt = normTxt(rawT);
              if (nt && byTitle.has(nt)) {
                foundUrl = byTitle.get(nt)!;
                break;
              }
            }
          }
          if (!foundUrl) return cert;
          return {
            ...cert,
            generated_data: {
              ...gd,
              url_bonga: foundUrl,
              enlace_repositorio: foundUrl,
            },
          };
        });
        setCertificates(enriched);
      }
    } catch (err: unknown) {
      setLoadError(
        err instanceof Error ? err.message : 'Error inesperado al cargar los certificados.',
      );
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  // Initial asynchronous load (zero synchronous setState inside useEffect)
  useEffect(() => {
    const timerId = window.setTimeout(() => {
      void fetchCertificates();
    }, 0);
    return () => window.clearTimeout(timerId);
  }, [fetchCertificates]);

  const handleTabChange = (nextTab: CertTab) => {
    setUserSelectedTab(nextTab);
  };

  const handleResetFilters = () => {
    setOriginFilter('all');
    setFilterStatus('all');
    setFilterCategory('all');
  };

  const handleStatusChange = async (certId: string, requestedStatus: string) => {
    const target = certificates.find((c) => c.id === certId);
    const currentGd = target?.generated_data || {};

    if (requestedStatus === 'observado' && target) {
      setObserveTarget(target);
      setObserveNote(currentGd.review_notes || '');
      return;
    }

    const dbStatus =
      requestedStatus === 'firmado'
        ? 'expedido'
        : requestedStatus === 'entregado'
          ? 'atendido'
          : requestedStatus === 'observado'
            ? 'solicitado'
            : requestedStatus;

    if (
      currentGd.workflow_status === 'observado' &&
      (dbStatus === 'en_firma' || dbStatus === 'generado')
    ) {
      try {
        const res = await fetch('/api/certificates/observe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'resubmit_to_sign',
            certificateId: certId,
            targetStatus: dbStatus,
          }),
        });
        const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
        if (!res.ok || !json.ok) {
          toast.error(json.error || 'No se pudo reenviar el expediente.');
          return;
        }
        toast.success(
          dbStatus === 'en_firma'
            ? 'Expediente subsanado y reenviado a Firma Vicerrectoría.'
            : 'Estado del expediente actualizado.',
        );
        await fetchCertificates();
      } catch {
        toast.error('Error de conexión al reenviar el expediente.');
      }
      return;
    }

    try {
      const res = await fetch('/api/certificates/observe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'log_status_change',
          certificateId: certId,
          targetStatus: dbStatus,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        status?: string;
        generated_data?: CertificateGeneratedData;
      };
      if (!res.ok || !json.ok) {
        toast.error(json.error || 'No se pudo actualizar el estado del expediente.');
        return;
      }
      if (json.generated_data) {
        const updatedGd = json.generated_data;
        setCertificates((prev) =>
          prev.map((c) =>
            c.id === certId
              ? { ...c, status: json.status || dbStatus, generated_data: updatedGd }
              : c,
          ),
        );
      } else {
        await fetchCertificates();
      }
      toast.success(
        dbStatus === 'atendido'
          ? 'Certificado marcado como entregado en la bitácora.'
          : 'Estado del expediente actualizado.',
      );
    } catch {
      toast.error('Error de conexión al actualizar el estado del expediente.');
    }
  };

  const handleUploadSignedDocument = async (cert: Certificate, file: File) => {
    setUploadingCertId(cert.id);
    try {
      const fd = new FormData();
      fd.append('certificate_id', cert.id);
      fd.append('kind', 'signed');
      fd.append('file', file);

      const res = await fetch('/api/certificates/upload', { method: 'POST', body: fd });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        toast.error(json.error || 'Error al subir el documento firmado.');
      } else {
        toast.success('Documento firmado publicado correctamente.');
        await fetchCertificates();
      }
    } catch {
      toast.error('Error de conexión al subir el archivo firmado.');
    } finally {
      setUploadingCertId(null);
    }
  };

  const handleSignedFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const target = pendingUploadCertRef.current;
    if (file && target) {
      void handleUploadSignedDocument(target, file);
    }
    pendingUploadCertRef.current = null;
    if (e.target) e.target.value = '';
  };

  const handleDownloadProjectedDocx = async (cert: Certificate) => {
    setDownloadingCertId(cert.id);
    try {
      if (cert.certificate_type) {
        const { generateCertificate } = await import('@/lib/certificateGenerator');
        const res = await generateCertificate(
          cert.certificate_type,
          cert.generated_data || {},
          cert.consecutive_number,
        );
        if (res.success) {
          if (res.verificationCode && !cert.generated_data?.verification_code) {
            await supabase
              .from('certificates')
              .update({
                generated_data: {
                  ...(cert.generated_data || {}),
                  verification_code: res.verificationCode,
                  verification_url: res.verificationUrl,
                },
              })
              .eq('id', cert.id);
            void fetchCertificates();
          }
          return;
        }
      }
      const projectedUrl = cert.generated_data?.projected_docx_url;
      if (projectedUrl) {
        window.open(projectedUrl, '_blank', 'noopener,noreferrer');
      } else {
        toast.error('No hay archivo borrador disponible para este expediente.');
      }
    } finally {
      setDownloadingCertId(null);
    }
  };

  const submitObservationRequest = async (
    certificateId: string,
    note: string,
  ): Promise<boolean> => {
    const cleanNote = note.trim();
    if (cleanNote.length < 4) {
      toast.error('Indica un motivo de observación de al menos 4 caracteres.');
      return false;
    }
    try {
      const res = await fetch('/api/certificates/observe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'observe',
          certificateId,
          note: cleanNote,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        toast.error(json.error || 'No se pudo registrar la observación.');
        return false;
      }
      toast.success('Observación enviada y notificada al Departamento de Publicaciones.');
      return true;
    } catch {
      toast.error('Error de conexión al registrar la observación.');
      return false;
    }
  };

  const handleSubmitObservation = async () => {
    if (!observeTarget || observeNote.trim().length < 4) return;
    setSubmittingObservation(true);
    try {
      const ok = await submitObservationRequest(observeTarget.id, observeNote);
      if (ok) {
        setObserveTarget(null);
        setObserveNote('');
        void fetchCertificates();
      }
    } finally {
      setSubmittingObservation(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const { error } = await supabase.from('certificates').delete().eq('id', deleteTarget.id);
    if (!error) {
      toast.success('Expediente eliminado correctamente.');
    } else {
      toast.error('No fue posible eliminar el expediente.');
    }
    setDeleteTarget(null);
    void fetchCertificates();
  };

  const openAuditWizard = (cert: Certificate) => {
    setPrefillData({
      solicitudId: cert.id,
      consecutive_number: cert.consecutive_number,
      recipientName: cert.recipient_name,
      recipientCedula: cert.recipient_cedula || undefined,
      recipientDocumentType: cert.recipient_document_type || undefined,
      titleReference: cert.title_reference || '',
      description: cert.description || '',
      certificateType: cert.certificate_type,
      publicationType: cert.publication_type || 'libro',
      editorialType: cert.editorial_type || undefined,
      documentCategory: cert.document_category || undefined,
      requesterName: cert.requester_name || '',
      requesterEmail: cert.requester_email || '',
      requestChannel: cert.request_channel || 'formulario',
      generatedData: cert.generated_data || undefined,
    });
    setShowForm(true);
  };

  const openQuickGuideProjection = (code: string, origin: 'interno' | 'externo') => {
    setPrefillData({
      solicitudId: '',
      recipientName: '',
      titleReference: '',
      description: '',
      certificateType: '',
      publicationType: code === 'CAP_LIB' ? 'capitulo' : 'libro',
      requesterName: '',
      requesterEmail: '',
      requestChannel: 'formulario',
      generatedData: {
        origin_type: origin,
        product_code: code as MincienciasProductCode,
      },
    });
    setShowForm(true);
  };

  const copyProfessorPortalLink = () => {
    const url = `${window.location.origin}/solicitar-certificado`;
    void navigator.clipboard.writeText(url);
    setCopiedPortalUrl(true);
    toast.success('Enlace público del portal de profesores copiado.');
    window.setTimeout(() => setCopiedPortalUrl(false), 2500);
  };

  /* ─── Single-pass Analytics & Cross-Filtered Datasets ─────────────────── */
  const analytics = useMemo(() => {
    const filteredGeneral: Certificate[] = [];
    const scopedBeforeCategory: Certificate[] = [];
    const scopedBeforeOrigin: Certificate[] = [];
    const filteredFirmasPendientes: Certificate[] = [];
    const filteredFirmasPublicados: Certificate[] = [];

    for (const c of certificates) {
      const orig = resolveOrigin(c);
      const dispSt = getDisplayStatus(c);

      const matchesOrigin = originFilter === 'all' || orig === originFilter;
      const matchesStatus =
        filterStatus === 'all' ||
        dispSt === filterStatus ||
        c.status === filterStatus ||
        (filterStatus === 'firmado' && c.status === 'expedido' && Boolean(c.file_url)) ||
        (filterStatus === 'entregado' && c.status === 'atendido');
      const matchesCat = filterCategory === 'all' || c.document_category === filterCategory;

      if (matchesStatus && matchesCat) {
        scopedBeforeOrigin.push(c);
      }
      if (matchesOrigin && matchesStatus) {
        scopedBeforeCategory.push(c);
      }
      if (matchesOrigin && matchesStatus && matchesCat) {
        filteredGeneral.push(c);
      }
      if (c.status === 'en_firma') {
        filteredFirmasPendientes.push(c);
      }
      if (
        ['expedido', 'atendido', 'firmado', 'entregado'].includes(c.status) &&
        Boolean(c.file_url)
      ) {
        filteredFirmasPublicados.push(c);
      }
    }

    const filteredFirmas =
      firmasSubfilter === 'pendientes' ? filteredFirmasPendientes : filteredFirmasPublicados;

    const kpiSourceCerts = activeTab === 'firmas' ? filteredFirmas : filteredGeneral;

    // Single-pass KPI & report counters on kpiSourceCerts
    let countSolicitados = 0;
    let countObservados = 0;
    let countEnFirma = 0;
    let countGenerados = 0;
    let countFirmadosListos = 0;
    let countEntregados = 0;
    let countRechazados = 0;

    const librosItems: Certificate[] = [];
    const capitulosItems: Certificate[] = [];
    const otrosItems: Certificate[] = [];

    for (const c of kpiSourceCerts) {
      const disp = getDisplayStatus(c);
      if (c.status === 'solicitado') countSolicitados += 1;
      if (disp === 'observado') countObservados += 1;
      if (c.status === 'en_firma') countEnFirma += 1;
      if (c.status === 'generado') countGenerados += 1;
      if (c.status === 'expedido' && Boolean(c.file_url)) countFirmadosListos += 1;
      if (c.status === 'atendido' || (c.status === 'expedido' && !c.file_url)) {
        countEntregados += 1;
      }
      if (c.status === 'rechazado') countRechazados += 1;

      if (c.publication_type === 'libro') {
        librosItems.push(c);
      } else if (
        c.publication_type === 'capitulo' ||
        c.publication_type === 'varios_capitulos'
      ) {
        capitulosItems.push(c);
      } else {
        otrosItems.push(c);
      }
    }

    // Origin counts from scopedBeforeOrigin
    let originInternoCount = 0;
    let originExternoCount = 0;
    for (const c of scopedBeforeOrigin) {
      if (resolveOrigin(c) === 'externo') {
        originExternoCount += 1;
      } else {
        originInternoCount += 1;
      }
    }

    // Category counts from scopedBeforeCategory
    const categoryCounts: Record<CertificateCategory, number> = {
      aval: 0,
      creditos: 0,
      evaluacion: 0,
      erl: 0,
      no_especializada: 0,
      formacion: 0,
      manual_guia: 0,
      boletin: 0,
      certificado_editorial: 0,
      declaracion: 0,
    };
    for (const c of scopedBeforeCategory) {
      if (c.document_category && c.document_category in categoryCounts) {
        categoryCounts[c.document_category] += 1;
      }
    }

    const buildRowStats = (
      id: string,
      label: string,
      items: Certificate[],
      isTotal = false,
    ): ReportStatsRow => {
      let internos = 0;
      let externos = 0;
      let atendidas = 0;
      let en_proceso = 0;
      let pendientes = 0;
      let rechazadas = 0;

      for (const c of items) {
        const disp = getDisplayStatus(c);
        if (resolveOrigin(c) === 'externo') externos += 1;
        else internos += 1;

        if (['atendido', 'expedido', 'entregado', 'firmado'].includes(c.status)) {
          atendidas += 1;
        } else if (['generado', 'en_firma'].includes(c.status)) {
          en_proceso += 1;
        } else if (['solicitado', 'observado'].includes(disp) || c.status === 'solicitado') {
          pendientes += 1;
        } else if (c.status === 'rechazado') {
          rechazadas += 1;
        }
      }

      return {
        id,
        label,
        isTotal,
        total: items.length,
        internos,
        externos,
        atendidas,
        en_proceso,
        pendientes,
        rechazadas,
      };
    };

    const reportTotals = buildRowStats('total', 'TOTAL CONSOLIDADO', kpiSourceCerts, true);
    const reportTableRows: ReportStatsRow[] = [
      buildRowStats('libros', 'Libros', librosItems),
      buildRowStats('capitulos', 'Capítulos', capitulosItems),
      ...(otrosItems.length > 0
        ? [buildRowStats('otros', 'Revistas / Boletines / Otros', otrosItems)]
        : []),
      reportTotals,
    ];

    return {
      filteredGeneral,
      scopedBeforeCategory,
      scopedBeforeOrigin,
      filteredFirmas,
      globalEnFirmaCount: filteredFirmasPendientes.length,
      globalFirmadosCount: filteredFirmasPublicados.length,
      kpiSourceCerts,
      countSolicitados,
      countObservados,
      countEnFirma,
      countGenerados,
      countFirmadosListos,
      countEntregados,
      countRechazados,
      originInternoCount,
      originExternoCount,
      categoryCounts,
      reportTotals,
      reportTableRows,
    };
  }, [
    certificates,
    originFilter,
    filterStatus,
    filterCategory,
    firmasSubfilter,
    activeTab,
  ]);

  const hasActiveFilters =
    originFilter !== 'all' || filterStatus !== 'all' || filterCategory !== 'all';

  const kpiItems = useMemo<MetrikKpiItem[]>(() => {
    const isScoped = analytics.kpiSourceCerts.length !== certificates.length;
    const totalCount = analytics.kpiSourceCerts.length;
    const atendidasPct =
      totalCount > 0 ? Math.round((analytics.reportTotals.atendidas / totalCount) * 100) : 0;

    return [
      {
        id: 'total',
        label: isScoped ? 'Expedientes Filtrados' : 'Total Expedientes',
        value: totalCount,
        hint: isScoped
          ? `de ${certificates.length} totales · ${analytics.reportTotals.internos} Unisimón`
          : `${analytics.reportTotals.internos} Sello Unisimón · ${analytics.reportTotals.externos} Ed. Externa`,
        icon: <Award />,
        active: activeTab === 'bandeja' && !hasActiveFilters,
        onClick: () => {
          handleTabChange('bandeja');
          handleResetFilters();
        },
      },
      {
        id: 'atendidos',
        label: 'Atendidos / Expedidos',
        value: analytics.reportTotals.atendidas,
        hint: `${analytics.countEntregados} entregados en histórico`,
        badge: { text: `${atendidasPct}%`, tone: 'success' },
        icon: <CheckCircle2 />,
        active: activeTab === 'bandeja' && filterStatus === 'atendido',
        onClick: () => {
          handleTabChange('bandeja');
          setFilterStatus((prev) => (prev === 'atendido' ? 'all' : 'atendido'));
        },
      },
      {
        id: 'en_firma',
        label: 'En Firma Vicerrectoría',
        value: analytics.countEnFirma,
        hint: 'Bandeja Lizyany Coronado',
        badge:
          analytics.globalEnFirmaCount > 0
            ? { text: `${analytics.globalEnFirmaCount} pend.`, tone: 'warning' }
            : undefined,
        icon: <PenTool />,
        active: activeTab === 'firmas',
        onClick: () => handleTabChange('firmas'),
      },
      {
        id: 'solicitados',
        label: 'Solicitudes Nuevas',
        value: analytics.countSolicitados,
        hint: 'Por auditar y proyectar',
        badge:
          analytics.countObservados > 0
            ? { text: `${analytics.countObservados} obs.`, tone: 'danger' }
            : undefined,
        icon: <Inbox />,
        active: activeTab === 'bandeja' && filterStatus === 'solicitado',
        onClick: () => {
          handleTabChange('bandeja');
          setFilterStatus((prev) => (prev === 'solicitado' ? 'all' : 'solicitado'));
        },
      },
      {
        id: 'firmados_qr',
        label: 'PDFs Firmados con QR',
        value: analytics.countFirmadosListos,
        hint: 'Listos para descarga docente',
        icon: <ShieldCheck />,
        active: activeTab === 'bandeja' && filterStatus === 'firmado',
        onClick: () => {
          handleTabChange('bandeja');
          setFilterStatus((prev) => (prev === 'firmado' ? 'all' : 'firmado'));
        },
      },
    ];
  }, [analytics, certificates.length, activeTab, hasActiveFilters, filterStatus]);

  const originCrossFilterRows = useMemo(() => {
    const baseTotal = Math.max(1, analytics.originInternoCount + analytics.originExternoCount);
    const pctInt = Math.round((analytics.originInternoCount / baseTotal) * 100);
    const pctExt = Math.round((analytics.originExternoCount / baseTotal) * 100);
    return [
      {
        id: 'interno',
        label: 'Sello Editorial Unisimón (Interno)',
        primaryMetric: `${analytics.originInternoCount} exp.`,
        secondaryLeft: 'Testigo directo de comité y pares externos',
        secondaryRight: `${pctInt}%`,
        sharePct: pctInt,
        tone: 'primary' as const,
      },
      {
        id: 'externo',
        label: 'Editorial Externa (Nacional / Internacional)',
        primaryMetric: `${analytics.originExternoCount} exp.`,
        secondaryLeft: 'Auditoría certificado editorial externo',
        secondaryRight: `${pctExt}%`,
        sharePct: pctExt,
        tone: 'warning' as const,
      },
    ];
  }, [analytics.originInternoCount, analytics.originExternoCount]);

  const categoryCrossFilterRows = useMemo(() => {
    const totalCat = Math.max(1, analytics.scopedBeforeCategory.length);
    const ordered = [...ALL_CATEGORIES].sort(
      (a, b) => (analytics.categoryCounts[b] || 0) - (analytics.categoryCounts[a] || 0),
    );
    const sourceList =
      activeTab === 'metricas'
        ? ordered
        : ordered.filter(
            (cat) => (analytics.categoryCounts[cat] || 0) > 0 || filterCategory === cat,
          );
    const effectiveList = sourceList.length > 0 ? sourceList : ordered.slice(0, 5);

    return effectiveList.map((cat) => {
      const count = analytics.categoryCounts[cat] || 0;
      const pct = Math.round((count / totalCat) * 100);
      return {
        id: cat,
        label: CATEGORY_LABELS[cat],
        primaryMetric: `${count}`,
        secondaryLeft: 'Tipología documental Minciencias',
        secondaryRight: `${pct}%`,
        sharePct: pct,
        tone: CATEGORY_TONES[cat],
      };
    });
  }, [analytics.categoryCounts, analytics.scopedBeforeCategory.length, activeTab, filterCategory]);

  /* ─── DataTable Columns: Bandeja General ───────────────────────────────── */
  const bandejaColumns = useMemo<ColumnDef<Certificate>[]>(
    () => [
      {
        id: 'consecutivo',
        header: 'Radicado y QR',
        accessorFn: (c) => c.consecutive_number,
        cell: ({ row }) => {
          const cert = row.original;
          const gd = cert.generated_data || {};
          return (
            <div className="min-w-0 space-y-0.5">
              <div className="font-mono text-xs sm:text-sm font-bold tabular-nums text-fg">
                #{cert.consecutive_number}
              </div>
              {gd.verification_code ? (
                <Link
                  href={`/verificar/${encodeURIComponent(String(gd.verification_code))}`}
                  target="_blank"
                  className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-primary hover:underline"
                >
                  <span>{gd.verification_code}</span>
                  <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                </Link>
              ) : null}
              {gd.tracking_code ? (
                <div className="font-mono text-[11px] text-fg-subtle">{gd.tracking_code}</div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'investigador',
        header: 'Investigador',
        accessorFn: (c) => c.recipient_name || '',
        cell: ({ row }) => {
          const cert = row.original;
          return (
            <div className="min-w-0 space-y-0.5">
              <div className="font-medium text-fg break-words">{cert.recipient_name}</div>
              {cert.recipient_cedula ? (
                <div className="font-mono text-xs text-fg-muted tabular-nums">
                  {cert.recipient_document_type || 'C.C.'} {cert.recipient_cedula}
                </div>
              ) : null}
              {cert.requester_email ? (
                <div className="text-xs text-fg-muted break-all sm:break-normal">
                  {cert.requester_email}
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'producto',
        header: 'Origen y Producto',
        accessorFn: (c) => c.document_category || c.certificate_type || '',
        cell: ({ row }) => {
          const cert = row.original;
          const gd = cert.generated_data || {};
          const orig = resolveOrigin(cert);
          const prod = gd.product_code ? getMincienciasProduct(gd.product_code) : null;
          return (
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone={orig === 'interno' ? 'primary' : 'warning'} size="sm">
                  {orig === 'interno' ? (
                    <span className="inline-flex items-center gap-1">
                      <Building2 className="size-3" aria-hidden="true" /> Unisimón
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1">
                      <Globe2 className="size-3" aria-hidden="true" /> Externa
                    </span>
                  )}
                </Badge>
                {(gd.bundle_total ?? 0) > 1 ? (
                  <Badge tone="info" size="sm" className="font-mono tabular-nums">
                    {gd.bundle_index}/{gd.bundle_total}
                  </Badge>
                ) : null}
              </div>
              <div className="text-xs font-semibold text-fg leading-snug">
                {prod
                  ? `${prod.number}. ${prod.shortTitle}`
                  : cert.document_category
                    ? CATEGORY_LABELS[cert.document_category]
                    : cert.certificate_type}
              </div>
              {gd.bundle_role_label ? (
                <div className="text-[11px] text-fg-muted line-clamp-1">
                  {gd.bundle_role_label}
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'obra',
        header: 'Obra y Soportes',
        accessorFn: (c) => c.title_reference || c.generated_data?.libro_titulo || '',
        cell: ({ row }) => {
          const cert = row.original;
          const gd = cert.generated_data || {};
          const orig = resolveOrigin(cert);
          const dispStatus = getDisplayStatus(cert);
          const supports: { label: string; url: string }[] = Array.isArray(gd.support_files)
            ? gd.support_files
            : [];
          const bongaHref = gd.url_bonga || gd.enlace_repositorio;

          return (
            <div className="min-w-0 space-y-1 sm:max-w-xs">
              <div className="text-xs sm:text-sm font-medium text-fg line-clamp-2 break-words">
                {cert.title_reference || gd.libro_titulo || 'Sin título'}
              </div>
              {orig === 'externo' && gd.editorial ? (
                <div className="text-xs font-medium text-warning">
                  Editorial: {gd.editorial}
                </div>
              ) : null}
              {bongaHref || supports.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {bongaHref ? (
                    <a
                      href={bongaHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-md border border-success/30 bg-success-soft/40 px-2 py-0.5 text-[11px] font-semibold text-fg hover:bg-success-soft/70"
                    >
                      <BookOpen className="size-3 text-success shrink-0" aria-hidden="true" />
                      <span>Bonga</span>
                      <ExternalLink className="size-2.5 shrink-0" aria-hidden="true" />
                    </a>
                  ) : null}
                  {supports.map((sf, idx) => (
                    <a
                      key={`${sf.url}-${idx}`}
                      href={sf.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-md border border-info/30 bg-info-soft/40 px-2 py-0.5 text-[11px] font-medium text-info hover:bg-info-soft/70"
                    >
                      <Paperclip className="size-3 shrink-0" aria-hidden="true" />
                      <span>Soporte {idx + 1}</span>
                      <ExternalLink className="size-2.5 shrink-0" aria-hidden="true" />
                    </a>
                  ))}
                </div>
              ) : null}
              {dispStatus === 'observado' && gd.review_notes ? (
                <div className="rounded-md border border-danger/30 bg-danger-soft/30 px-2 py-1 text-[11px] text-danger">
                  <span className="font-semibold">Nota Vicerrectoría:</span> {gd.review_notes}
                </div>
              ) : null}
              {cert.status === 'en_firma' && gd.resolution_note ? (
                <div className="rounded-md border border-info/30 bg-info-soft/35 px-2 py-1 text-[11px] text-info">
                  <span className="font-semibold">Subsanado:</span> {gd.resolution_note}
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'estado',
        header: 'Estado del Flujo',
        accessorFn: (c) => getDisplayStatus(c),
        cell: ({ row }) => {
          const cert = row.original;
          const dispStatus = getDisplayStatus(cert);
          const meta = STATUS_META[dispStatus] || { label: dispStatus, tone: 'neutral' };
          const selectVal = normalizeEditableStatus(dispStatus);

          if (!canEdit) {
            return (
              <Badge tone={meta.tone} size="sm" dot>
                {meta.label}
              </Badge>
            );
          }

          return (
            <div data-stack-full="true" className="w-full sm:w-48 min-w-0">
              <Select
                value={selectVal}
                onValueChange={(val) => {
                  void handleStatusChange(cert.id, val);
                }}
              >
                <SelectTrigger
                  aria-label={`Estado del expediente #${cert.consecutive_number}`}
                  className="h-8 text-xs"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SELECTABLE_WORKFLOW_STATUSES.map((st) => (
                    <SelectItem key={st.value} value={st.value}>
                      {st.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          );
        },
      },
      {
        id: 'acciones',
        header: 'Acciones',
        cell: ({ row }) => {
          const cert = row.original;
          const gd = cert.generated_data || {};
          const dispStatus = getDisplayStatus(cert);
          const isUploading = uploadingCertId === cert.id;
          const isDownloading = downloadingCertId === cert.id;
          const verifyUrl = getPublicVerifyUrl(cert);
          const timelineEvents = buildCompleteCertificateTimeline(cert);
          let obsCount = 0;
          for (const ev of timelineEvents) {
            if (ev.stage === 'OBSERVADO' || ev.stage === 'RECHAZADO') obsCount += 1;
          }

          return (
            <div
              data-stack-full="true"
              className="w-full flex flex-wrap items-center justify-end gap-1.5"
            >
              {canProject && (cert.status === 'solicitado' || dispStatus === 'observado') ? (
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  leftIcon={<Send aria-hidden="true" />}
                  onClick={() => openAuditWizard(cert)}
                >
                  {dispStatus === 'observado' ? 'Corregir y Reenviar' : 'Auditar y Proyectar'}
                </Button>
              ) : null}

              {cert.file_url ? (
                <Button
                  asChild
                  size="sm"
                  variant="secondary"
                  leftIcon={<ShieldCheck aria-hidden="true" />}
                >
                  <a href={cert.file_url} target="_blank" rel="noopener noreferrer">
                    PDF Firmado
                  </a>
                </Button>
              ) : null}

              {canProject && cert.status === 'expedido' && Boolean(cert.file_url) ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  leftIcon={<CheckCircle2 aria-hidden="true" />}
                  onClick={() => {
                    void handleStatusChange(cert.id, 'atendido');
                  }}
                >
                  Marcar Entregado
                </Button>
              ) : null}

              {cert.status !== 'solicitado' ? (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    leftIcon={<Eye aria-hidden="true" />}
                    onClick={() => setViewerQueue({ list: [cert], index: 0 })}
                  >
                    Ver
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    loading={isDownloading}
                    leftIcon={<FileText aria-hidden="true" />}
                    onClick={() => {
                      void handleDownloadProjectedDocx(cert);
                    }}
                  >
                    .docx
                  </Button>
                </>
              ) : null}

              {canEdit && cert.status !== 'solicitado' && !cert.file_url ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  loading={isUploading}
                  leftIcon={<Upload aria-hidden="true" />}
                  onClick={() => {
                    pendingUploadCertRef.current = cert;
                    signedFileInputRef.current?.click();
                  }}
                >
                  Subir Firmado
                </Button>
              ) : null}

              <Button
                type="button"
                size="sm"
                variant={obsCount > 0 ? 'outline' : 'ghost'}
                leftIcon={<History aria-hidden="true" />}
                onClick={() => setHistoryTarget(cert)}
              >
                <span>Bitácora</span>
                {timelineEvents.length > 0 ? (
                  <span
                    className={cn(
                      'ml-1 rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums',
                      obsCount > 0
                        ? 'bg-warning-soft text-fg'
                        : 'bg-surface-muted text-fg-muted',
                    )}
                  >
                    {timelineEvents.length}
                  </span>
                ) : null}
              </Button>

              {verifyUrl ? (
                <MetrikNativeShareButton
                  title={`Certificado Editorial #${cert.consecutive_number} — Universidad Simón Bolívar`}
                  text={`Certificado oficial de ${cert.recipient_name}: "${cert.title_reference || 'Publicación Académica'}"${gd.verification_code ? ` · Verificación QR: ${gd.verification_code}` : ''}`}
                  url={verifyUrl}
                  label="Compartir QR"
                  variant="ghost"
                  size="sm"
                />
              ) : null}

              {canProject ? (
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label={`Eliminar expediente #${cert.consecutive_number}`}
                  onClick={() => setDeleteTarget(cert)}
                  className="text-fg-muted hover:text-danger"
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </Button>
              ) : null}
            </div>
          );
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canEdit, canProject, uploadingCertId, downloadingCertId, certificates],
  );

  /* ─── DataTable Columns: Reporte Consolidado de Seguimiento ────────────── */
  const reportColumns = useMemo<ColumnDef<ReportStatsRow>[]>(
    () => [
      {
        id: 'producto',
        header: 'Productos',
        accessorFn: (r) => r.label,
        cell: ({ row }) => (
          <span
            className={cn(
              'text-xs sm:text-sm text-fg',
              row.original.isTotal ? 'font-display font-bold' : 'font-medium',
            )}
          >
            {row.original.label}
          </span>
        ),
      },
      {
        id: 'total_solicitudes',
        header: 'Total Solicitudes',
        accessorFn: (r) => r.total,
        cell: ({ row }) => (
          <span className="block text-right font-mono tabular-nums font-bold text-fg">
            {row.original.total}
          </span>
        ),
      },
      {
        id: 'internos',
        header: 'Internos (Unisimón)',
        accessorFn: (r) => r.internos,
        cell: ({ row }) => (
          <span className="block text-right font-mono tabular-nums font-semibold text-primary">
            {row.original.internos}
          </span>
        ),
      },
      {
        id: 'externos',
        header: 'Externos (Ed. Externa)',
        accessorFn: (r) => r.externos,
        cell: ({ row }) => (
          <span className="block text-right font-mono tabular-nums font-semibold text-warning">
            {row.original.externos}
          </span>
        ),
      },
      {
        id: 'atendidas',
        header: 'Atendidas',
        accessorFn: (r) => r.atendidas,
        cell: ({ row }) => (
          <span className="block text-right font-mono tabular-nums font-semibold text-success">
            {row.original.atendidas}
          </span>
        ),
      },
      {
        id: 'en_proceso',
        header: 'En Proceso',
        accessorFn: (r) => r.en_proceso,
        cell: ({ row }) => (
          <span className="block text-right font-mono tabular-nums font-medium text-info">
            {row.original.en_proceso}
          </span>
        ),
      },
      {
        id: 'pendientes',
        header: 'Pendientes',
        accessorFn: (r) => r.pendientes,
        cell: ({ row }) => (
          <span className="block text-right font-mono tabular-nums font-medium text-warning">
            {row.original.pendientes}
          </span>
        ),
      },
      {
        id: 'rechazadas',
        header: 'Rechazadas',
        accessorFn: (r) => r.rechazadas,
        cell: ({ row }) => (
          <span className="block text-right font-mono tabular-nums font-medium text-danger">
            {row.original.rechazadas}
          </span>
        ),
      },
    ],
    [],
  );

  if (loading && certificates.length === 0) {
    return (
      <MetrikPageShell>
        <MetrikLoadingState kpiCount={5} rows={6} />
      </MetrikPageShell>
    );
  }

  return (
    <MetrikPageShell>
      {/* Hidden input for uploading signed PDFs from Bandeja */}
      <input
        ref={signedFileInputRef}
        type="file"
        accept=".pdf,.docx"
        onChange={handleSignedFileInputChange}
        className="sr-only"
      />

      {/* ─── CABECERA INSTITUCIONAL METRI-K ─── */}
      <MetrikPageHeader
        eyebrow="GESTIÓN DOCUMENTAL · MINCIENCIAS"
        badgeText="Verificación QR"
        badgeTone="primary"
        title={
          isSignatureManager
            ? 'Bandeja de Firma Digital — Vicerrectoría'
            : 'Certificados y Avales Bibliográficos'
        }
        description={
          isSignatureManager
            ? 'Visualización directa de soportes sin descargas y confirmación de firma digital del Vicerrector de Investigación en un clic.'
            : 'Gestión integral de obras internas (Sello Unisimón) y editoriales externas bajo los 8 productos bibliográficos Minciencias con código QR inmutable.'
        }
        metadata={
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-muted/60 px-2.5 py-1 text-[11px] text-fg-muted">
            <PenTool className="size-3 text-primary shrink-0" aria-hidden="true" />
            <span>
              Firmas Vicerrectoría: <strong className="text-fg">Lizyany Coronado</strong>
            </span>
          </span>
        }
        actions={
          <>
            <MetrikShareViewButton
              title="Certificados y Avales Bibliográficos — SIGED Unisimón"
              summaryText={`Corte documental: ${analytics.kpiSourceCerts.length} expedientes (${analytics.reportTotals.atendidas} atendidos, ${analytics.globalEnFirmaCount} en firma Vicerrectoría).`}
            />

            <Button
              asChild
              variant="outline"
              size="sm"
              leftIcon={<PenTool aria-hidden="true" />}
            >
              <Link href="/aprobaciones?tab=carga-masiva">Firma 1-Clic / Masiva</Link>
            </Button>

            {!isSignatureManager ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  leftIcon={
                    copiedPortalUrl ? (
                      <Check aria-hidden="true" />
                    ) : (
                      <Copy aria-hidden="true" />
                    )
                  }
                  onClick={copyProfessorPortalLink}
                >
                  {copiedPortalUrl ? 'Enlace copiado' : 'Link Portal Profesores'}
                </Button>
                <Button
                  asChild
                  variant="ghost"
                  size="sm"
                  leftIcon={<ExternalLink aria-hidden="true" />}
                >
                  <Link href="/solicitar-certificado" target="_blank">
                    Ver Portal
                  </Link>
                </Button>
              </>
            ) : null}

            {canProject ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  leftIcon={<FileSpreadsheet aria-hidden="true" />}
                  onClick={() => setShowFormsImport(true)}
                >
                  Importar Forms
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  leftIcon={<Plus aria-hidden="true" />}
                  onClick={() => {
                    setPrefillData(undefined);
                    setShowForm(true);
                  }}
                >
                  Proyectar Certificado
                </Button>
              </>
            ) : null}
          </>
        }
      />

      {loadError ? (
        <MetrikErrorState
          message={loadError}
          onRetry={() => {
            void fetchCertificates();
          }}
        />
      ) : null}

      {/* ─── TIRA INTERACTIVA DE 5 KPIs ─── */}
      <MetrikKpiStrip columns={5} items={kpiItems} />

      {/* ─── CONCILIACIÓN PROPORCIONAL DEL FLUJO DOCUMENTAL ─── */}
      {analytics.kpiSourceCerts.length > 0 ? (
        <Card className="rounded-xl bg-surface">
          <CardContent className="px-4 py-3 sm:px-5 sm:py-3.5">
            <MetrikSegmentedBar
              ariaLabel="Estado general de los expedientes de certificados"
              segments={[
                {
                  id: 'atendidos',
                  label: 'Atendidos / Expedidos',
                  value: analytics.reportTotals.atendidas,
                  tone: 'success',
                  detail: `${analytics.reportTotals.atendidas}`,
                },
                {
                  id: 'en_proceso',
                  label: 'En Firma / Proyectados',
                  value: analytics.reportTotals.en_proceso,
                  tone: 'primary',
                  detail: `${analytics.reportTotals.en_proceso}`,
                },
                {
                  id: 'pendientes',
                  label: 'Solicitudes por Auditar',
                  value: analytics.reportTotals.pendientes,
                  tone: 'info',
                  detail: `${analytics.reportTotals.pendientes}`,
                },
                {
                  id: 'observados_rechazados',
                  label: 'Observados / Rechazados',
                  value: analytics.countObservados + analytics.countRechazados,
                  tone: 'danger',
                  detail: `${analytics.countObservados + analytics.countRechazados}`,
                },
              ]}
            />
          </CardContent>
        </Card>
      ) : null}

      {/* ─── BARRA DE FILTROS ACTIVOS (1-CLIC RESET) ─── */}
      <MetrikActiveFilterBar
        visible={hasActiveFilters}
        summary={
          <span>
            Mostrando <strong>{analytics.filteredGeneral.length}</strong> de{' '}
            <strong>{certificates.length}</strong> expedientes
            {originFilter !== 'all'
              ? ` · Origen: ${originFilter === 'interno' ? 'Sello Unisimón' : 'Editorial Externa'}`
              : ''}
            {filterStatus !== 'all'
              ? ` · Estado: ${STATUS_META[filterStatus]?.label || filterStatus}`
              : ''}
            {filterCategory !== 'all'
              ? ` · Categoría: ${CATEGORY_LABELS[filterCategory as CertificateCategory] || filterCategory}`
              : ''}
          </span>
        }
        onReset={handleResetFilters}
      />

      {/* ─── PESTAÑAS NAVEGABLES SINGLE-ROW SWIPE ─── */}
      <Tabs
        value={activeTab}
        onValueChange={(val) => handleTabChange(val as CertTab)}
        className="w-full min-w-0 space-y-4"
      >
        <MetrikScrollableTabsList>
          {!isSignatureManager ? (
            <TabsTrigger value="bandeja" className="inline-flex items-center gap-2">
              <Inbox className="size-4 shrink-0" aria-hidden="true" />
              <span>Bandeja General</span>
              <span className="font-mono text-xs tabular-nums text-fg-subtle">
                ({analytics.filteredGeneral.length})
              </span>
            </TabsTrigger>
          ) : null}

          <TabsTrigger value="firmas" className="inline-flex items-center gap-2">
            <PenTool className="size-4 shrink-0" aria-hidden="true" />
            <span>Firma Vicerrectoría</span>
            <span className="font-mono text-xs tabular-nums text-fg-subtle">
              ({analytics.globalEnFirmaCount})
            </span>
          </TabsTrigger>

          {!isSignatureManager ? (
            <TabsTrigger value="metricas" className="inline-flex items-center gap-2">
              <BarChart3 className="size-4 shrink-0" aria-hidden="true" />
              <span>Reporte y Tipologías</span>
            </TabsTrigger>
          ) : null}

          <TabsTrigger value="guia" className="inline-flex items-center gap-2">
            <BookOpen className="size-4 shrink-0" aria-hidden="true" />
            <span>Guía Minciencias (8 Productos)</span>
          </TabsTrigger>

          {isSignatureManager ? (
            <TabsTrigger value="bandeja" className="inline-flex items-center gap-2">
              <Inbox className="size-4 shrink-0" aria-hidden="true" />
              <span>Histórico General</span>
              <span className="font-mono text-xs tabular-nums text-fg-subtle">
                ({analytics.filteredGeneral.length})
              </span>
            </TabsTrigger>
          ) : null}
        </MetrikScrollableTabsList>

        {/* ================================================================ */}
        {/* TAB 1: BANDEJA GENERAL DE EXPEDIENTES                            */}
        {/* ================================================================ */}
        <TabsContent value="bandeja" className="space-y-4 min-w-0">
          {/* Tarjetas Analíticas de Cross-Filtering */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
            <MetrikCrossFilterCard
              eyebrow="FILTRO CRUZADO · ORIGEN EDITORIAL"
              title="Sello Unisimón vs. Editorial Externa"
              icon={<Building2 />}
              rows={originCrossFilterRows}
              selectedId={originFilter === 'all' ? null : originFilter}
              onSelect={(id) =>
                setOriginFilter((prev) =>
                  prev === id ? 'all' : (id as OriginFilter),
                )
              }
            />

            <MetrikCrossFilterCard
              eyebrow="FILTRO CRUZADO · TIPOLOGÍA MINCIENCIAS"
              title="Distribución por Categoría Documental"
              icon={<Layers />}
              rows={categoryCrossFilterRows}
              selectedId={filterCategory === 'all' ? null : filterCategory}
              onSelect={(id) =>
                setFilterCategory((prev) => (prev === id ? 'all' : id))
              }
            />
          </div>

          <MetrikSectionCard
            eyebrow="EXPEDIENTES DOCUMENTALES"
            title="Bandeja Operativa de Certificados y Avales"
            description="Audita solicitudes radicadas, proyecta borradores .docx con QR inmutable, actualiza estados y comparte el enlace público de verificación."
            actions={
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={loading}
                leftIcon={<RefreshCw aria-hidden="true" />}
                onClick={() => {
                  void fetchCertificates();
                }}
              >
                Actualizar
              </Button>
            }
          >
            <div className="space-y-3 min-w-0">
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
                <MetrikChipFilterBar<OriginFilter>
                  items={[
                    {
                      value: 'all',
                      label: 'Todos',
                      count: analytics.originInternoCount + analytics.originExternoCount,
                    },
                    {
                      value: 'interno',
                      label: 'Internos (Unisimón)',
                      count: analytics.originInternoCount,
                      icon: <Building2 aria-hidden="true" />,
                    },
                    {
                      value: 'externo',
                      label: 'Externos (Ed. Externa)',
                      count: analytics.originExternoCount,
                      icon: <Globe2 aria-hidden="true" />,
                    },
                  ]}
                  value={originFilter}
                  onChange={setOriginFilter}
                  ariaLabel="Filtrar por origen editorial"
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 shrink-0">
                  <Select value={filterStatus} onValueChange={setFilterStatus}>
                    <SelectTrigger
                      aria-label="Filtrar por estado del flujo"
                      className="w-full sm:w-48 h-9 text-xs"
                    >
                      <SelectValue placeholder="Todos los estados" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todos los estados</SelectItem>
                      <SelectItem value="solicitado">Solicitados</SelectItem>
                      <SelectItem value="en_firma">En Firma Vicerrectoría</SelectItem>
                      <SelectItem value="observado">Con Observación</SelectItem>
                      <SelectItem value="generado">Proyectados (Jefatura)</SelectItem>
                      <SelectItem value="firmado">Firmados — Listos Entrega</SelectItem>
                      <SelectItem value="entregado">Entregados</SelectItem>
                      <SelectItem value="atendido">Atendidos</SelectItem>
                      <SelectItem value="expedido">Expedidos</SelectItem>
                      <SelectItem value="rechazado">Rechazados</SelectItem>
                    </SelectContent>
                  </Select>

                  <Select value={filterCategory} onValueChange={setFilterCategory}>
                    <SelectTrigger
                      aria-label="Filtrar por categoría documental"
                      className="w-full sm:w-56 h-9 text-xs"
                    >
                      <SelectValue placeholder="Todas las categorías" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todas las categorías</SelectItem>
                      {ALL_CATEGORIES.map((cat) => (
                        <SelectItem key={cat} value={cat}>
                          {CATEGORY_LABELS[cat]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <MetrikDataTable
                columns={bandejaColumns}
                data={analytics.filteredGeneral}
                resetKey={`${originFilter}::${filterStatus}::${filterCategory}`}
                pageSize={20}
                stackOnMobile
                searchPlaceholder="Buscar por investigador, título, consecutivo, radicado RAD-... o QR USB-..."
                searchAriaLabel="Buscar expedientes de certificados"
                searchFn={(c, q) =>
                  (c.recipient_name || '').toLowerCase().includes(q) ||
                  (c.recipient_cedula || '').toLowerCase().includes(q) ||
                  (c.title_reference || '').toLowerCase().includes(q) ||
                  String(c.consecutive_number || '').toLowerCase().includes(q) ||
                  String(c.generated_data?.verification_code || '')
                    .toLowerCase()
                    .includes(q) ||
                  String(c.generated_data?.tracking_code || '')
                    .toLowerCase()
                    .includes(q) ||
                  String(c.requester_name || '').toLowerCase().includes(q)
                }
                emptyTitle="No se encontraron expedientes"
                emptyDescription="Ajusta los términos de búsqueda o restablece los filtros activos."
                onClearFilters={hasActiveFilters ? handleResetFilters : undefined}
              />
            </div>
          </MetrikSectionCard>
        </TabsContent>

        {/* ================================================================ */}
        {/* TAB 2: BANDEJA DE FIRMA VICERRECTORÍA (LIZYANY CORONADO)         */}
        {/* ================================================================ */}
        <TabsContent value="firmas" className="space-y-4 min-w-0">
          <MetrikSectionCard
            eyebrow="VICERRECTORÍA DE INVESTIGACIÓN"
            title="Gestión de Firma Digital — Dr. Luis Eduardo Ortiz Ospino"
            description="1. Abre el certificado en pantalla (sin descargar) · 2. Confirma datos y soportes · 3. Activa la casilla de Firma Digital y pulsa Publicar y Siguiente."
            actions={
              firmasSubfilter === 'pendientes' && analytics.filteredFirmas.length > 0 ? (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  leftIcon={<PenTool aria-hidden="true" />}
                  onClick={() =>
                    setViewerQueue({ list: analytics.filteredFirmas, index: 0 })
                  }
                >
                  Iniciar Firma Continua ({analytics.filteredFirmas.length})
                </Button>
              ) : undefined
            }
          >
            <div className="space-y-4 min-w-0">
              <MetrikChipFilterBar<FirmasSubfilter>
                items={[
                  {
                    value: 'pendientes',
                    label: 'Pendientes de Firma',
                    count: analytics.globalEnFirmaCount,
                    icon: <PenTool aria-hidden="true" />,
                  },
                  {
                    value: 'firmados',
                    label: 'Firmados y Publicados',
                    count: analytics.globalFirmadosCount,
                    icon: <CheckCircle2 aria-hidden="true" />,
                  },
                ]}
                value={firmasSubfilter}
                onChange={setFirmasSubfilter}
                ariaLabel="Filtrar bandeja de firma Vicerrectoría"
              />

              {analytics.filteredFirmas.length === 0 ? (
                <EmptyState
                  icon={<CheckCircle2 aria-hidden="true" />}
                  title={
                    firmasSubfilter === 'pendientes'
                      ? 'No hay certificados pendientes de firma en este momento'
                      : 'Aún no hay certificados con archivo firmado publicado'
                  }
                  description={
                    firmasSubfilter === 'pendientes'
                      ? 'Todos los expedientes remitidos por Publicaciones a Vicerrectoría se encuentran al día.'
                      : 'Los certificados firmados digitalmente aparecerán listados en esta vista.'
                  }
                />
              ) : (
                <div className="grid grid-cols-1 gap-3 min-w-0">
                  {analytics.filteredFirmas.map((cert) => {
                    const gd = cert.generated_data || {};
                    const orig = resolveOrigin(cert);
                    const supports: { label: string; url: string }[] = Array.isArray(
                      gd.support_files,
                    )
                      ? gd.support_files
                      : [];
                    const bongaHref = gd.url_bonga || gd.enlace_repositorio;
                    const verifyUrl = getPublicVerifyUrl(cert);
                    const timelineEvents = buildCompleteCertificateTimeline(cert);
                    let obsCount = 0;
                    for (const ev of timelineEvents) {
                      if (ev.stage === 'OBSERVADO' || ev.stage === 'RECHAZADO') obsCount += 1;
                    }

                    return (
                      <Card
                        key={cert.id}
                        className={cn(
                          'min-w-0 rounded-xl transition-colors duration-fast',
                          cert.status === 'en_firma'
                            ? 'border-warning/40 bg-surface'
                            : 'border-success/40 bg-success-soft/15',
                        )}
                      >
                        <CardContent className="p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 min-w-0">
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge
                                tone="neutral"
                                size="sm"
                                className="font-mono tabular-nums font-bold"
                              >
                                #{cert.consecutive_number}
                              </Badge>

                              {gd.verification_code ? (
                                <Link
                                  href={`/verificar/${encodeURIComponent(String(gd.verification_code))}`}
                                  target="_blank"
                                  className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-primary hover:underline"
                                >
                                  <span>QR: {gd.verification_code}</span>
                                  <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                                </Link>
                              ) : null}

                              <Badge tone={orig === 'interno' ? 'primary' : 'warning'} size="sm">
                                {orig === 'interno' ? (
                                  <span className="inline-flex items-center gap-1">
                                    <Building2 className="size-3" aria-hidden="true" /> Sello
                                    Unisimón
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1">
                                    <Globe2 className="size-3" aria-hidden="true" /> Editorial
                                    Externa{gd.editorial ? `: ${gd.editorial}` : ''}
                                  </span>
                                )}
                              </Badge>

                              {(gd.bundle_total ?? 0) > 1 ? (
                                <Badge tone="info" size="sm" className="tabular-nums">
                                  Documento {gd.bundle_index} de {gd.bundle_total}
                                </Badge>
                              ) : null}
                            </div>

                            <div className="font-display text-sm sm:text-base font-semibold text-fg break-words">
                              {cert.title_reference || 'Publicación Académica'}
                            </div>

                            <div className="text-xs text-fg-muted break-words">
                              <strong className="text-fg">Investigador(a):</strong>{' '}
                              {cert.recipient_name} · <strong className="text-fg">Tipo:</strong>{' '}
                              {gd.bundle_role_label || cert.description || cert.certificate_type}
                            </div>

                            {cert.status === 'en_firma' && gd.resolution_note ? (
                              <div className="rounded-md border border-info/30 bg-info-soft/35 px-2.5 py-1 text-xs text-info">
                                <span className="font-semibold">Subsanado:</span>{' '}
                                {gd.resolution_note}
                              </div>
                            ) : null}

                            {bongaHref || supports.length > 0 ? (
                              <div className="flex flex-wrap items-center gap-2 pt-1">
                                {bongaHref ? (
                                  <a
                                    href={bongaHref}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 rounded-md border border-success/35 bg-success-soft/40 px-2.5 py-1 text-xs font-semibold text-fg hover:bg-success-soft/70"
                                  >
                                    <BookOpen
                                      className="size-3.5 text-success shrink-0"
                                      aria-hidden="true"
                                    />
                                    <span>Ver Libro en Bonga</span>
                                    <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                                  </a>
                                ) : null}

                                {supports.map((sf, idx) => (
                                  <a
                                    key={`${sf.url}-${idx}`}
                                    href={sf.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 rounded-md border border-info/35 bg-info-soft/40 px-2.5 py-1 text-xs font-medium text-info hover:bg-info-soft/70"
                                  >
                                    <Paperclip className="size-3.5 shrink-0" aria-hidden="true" />
                                    <span className="truncate max-w-48">{sf.label}</span>
                                    <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                                  </a>
                                ))}
                              </div>
                            ) : null}
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <Button
                              type="button"
                              variant={cert.status === 'en_firma' ? 'primary' : 'outline'}
                              size="sm"
                              leftIcon={<Eye aria-hidden="true" />}
                              onClick={() => {
                                const idxInList = analytics.filteredFirmas.findIndex(
                                  (item) => item.id === cert.id,
                                );
                                setViewerQueue({
                                  list: analytics.filteredFirmas,
                                  index: Math.max(0, idxInList),
                                });
                              }}
                            >
                              {cert.status === 'en_firma'
                                ? 'Ver en App y Firmar'
                                : 'Ver Certificado'}
                            </Button>

                            {cert.file_url ? (
                              <Button
                                asChild
                                variant="secondary"
                                size="sm"
                                leftIcon={<ExternalLink aria-hidden="true" />}
                              >
                                <a
                                  href={cert.file_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  PDF Publicado
                                </a>
                              </Button>
                            ) : null}

                            <Button
                              type="button"
                              size="sm"
                              variant={obsCount > 0 ? 'outline' : 'ghost'}
                              leftIcon={<History aria-hidden="true" />}
                              onClick={() => setHistoryTarget(cert)}
                            >
                              <span>Bitácora</span>
                              {timelineEvents.length > 0 ? (
                                <span
                                  className={cn(
                                    'ml-1 rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums',
                                    obsCount > 0
                                      ? 'bg-warning-soft text-fg'
                                      : 'bg-surface-muted text-fg-muted',
                                  )}
                                >
                                  {timelineEvents.length}
                                </span>
                              ) : null}
                            </Button>

                            {verifyUrl ? (
                              <MetrikNativeShareButton
                                title={`Certificado #${cert.consecutive_number} — Unisimón`}
                                text={`Certificado oficial de ${cert.recipient_name}: "${cert.title_reference || 'Publicación Académica'}"`}
                                url={verifyUrl}
                                label="QR"
                                variant="ghost"
                                size="sm"
                              />
                            ) : null}

                            {canEdit && cert.status === 'en_firma' ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                leftIcon={<MessageSquareWarning aria-hidden="true" />}
                                onClick={() => {
                                  setObserveTarget(cert);
                                  setObserveNote('');
                                }}
                                className="text-danger border-danger/35 hover:bg-danger-soft/40"
                              >
                                Observar
                              </Button>
                            ) : null}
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

        {/* ================================================================ */}
        {/* TAB 3: REPORTE CONSOLIDADO DE SEGUIMIENTO + TIPOLOGÍAS           */}
        {/* ================================================================ */}
        <TabsContent value="metricas" className="space-y-4 min-w-0">
          <MetrikSectionCard
            eyebrow="SEGUIMIENTO CONSOLIDADO"
            title="Reporte Consolidado de Seguimiento"
            description="Consolidado por tipo de obra y origen editorial (Sello Unisimón vs. Editorial Externa), reactivo a los filtros activos."
          >
            <MetrikDataTable
              columns={reportColumns}
              data={analytics.reportTableRows}
              pageSize={10}
              hideToolbar
              stackOnMobile
              emptyTitle="Sin expedientes para consolidar"
              emptyDescription="Aún no hay solicitudes registradas con los criterios actuales."
            />
          </MetrikSectionCard>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
            <MetrikCrossFilterCard
              eyebrow="DISTRIBUCIÓN COMPLETA · MINCIENCIAS"
              title="Tipologías Documentales (clic para filtrar en Bandeja)"
              icon={<Layers />}
              rows={categoryCrossFilterRows}
              selectedId={filterCategory === 'all' ? null : filterCategory}
              onSelect={(id) => {
                setFilterCategory((prev) => (prev === id ? 'all' : id));
                handleTabChange('bandeja');
              }}
            />

            <MetrikCrossFilterCard
              eyebrow="ORIGEN DE PUBLICACIÓN"
              title="Participación Interna vs. Externa (clic para filtrar)"
              icon={<Building2 />}
              rows={originCrossFilterRows}
              selectedId={originFilter === 'all' ? null : originFilter}
              onSelect={(id) => {
                setOriginFilter((prev) => (prev === id ? 'all' : (id as OriginFilter)));
                handleTabChange('bandeja');
              }}
            />
          </div>
        </TabsContent>

        {/* ================================================================ */}
        {/* TAB 4: GUÍA OFICIAL MINCIENCIAS 2024                             */}
        {/* ================================================================ */}
        <TabsContent value="guia" className="min-w-0">
          <MincienciasGuideTab
            onStartProduct={canProject ? openQuickGuideProjection : undefined}
          />
        </TabsContent>
      </Tabs>

      {/* Wizard Sheet (Lazy-loaded) */}
      {showForm ? (
        <CertificateForm
          open={showForm}
          onClose={() => {
            setShowForm(false);
            setPrefillData(undefined);
          }}
          onGenerated={() => {
            setShowForm(false);
            setPrefillData(undefined);
            void fetchCertificates();
          }}
          prefillData={
            prefillData?.solicitudId || prefillData?.generatedData ? prefillData : undefined
          }
        />
      ) : null}

      {/* Microsoft Forms Excel Import Sheet (Lazy-loaded) */}
      {showFormsImport ? (
        <FormsImportModal
          open={showFormsImport}
          onClose={() => setShowFormsImport(false)}
          onImportComplete={() => {
            void fetchCertificates();
          }}
        />
      ) : null}

      {/* Observation Dialog (Vicerrectoría returns with note) */}
      <Dialog
        open={Boolean(observeTarget)}
        onOpenChange={(open) => {
          if (!open) setObserveTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Devolver con Observación a Publicaciones</DialogTitle>
            <DialogDescription>
              Indica el ajuste requerido para el certificado de{' '}
              <strong>{observeTarget?.recipient_name}</strong>:
            </DialogDescription>
          </DialogHeader>

          <div className="py-2">
            <Textarea
              rows={3}
              value={observeNote}
              onChange={(e) => setObserveNote(e.target.value)}
              placeholder="Ej: Ajustar número de ISBN o adjuntar acta de inicio del proyecto..."
              aria-label="Nota de observación para Publicaciones"
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setObserveTarget(null)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="danger"
              size="sm"
              loading={submittingObservation}
              disabled={observeNote.trim().length < 4 || submittingObservation}
              onClick={() => {
                void handleSubmitObservation();
              }}
            >
              Enviar Observación
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* In-App Live Viewer & Digital Signature Modal (Protected — Exact Props Preserved) */}
      {viewerQueue ? (
        <CertificateSignatureModal
          queue={viewerQueue.list}
          initialIndex={viewerQueue.index}
          canSign={
            isSignatureManager ||
            profile?.role === 'admin' ||
            profile?.role === 'vicerrector' ||
            profile?.role === 'director'
          }
          onClose={() => setViewerQueue(null)}
          onPublished={async () => {
            await fetchCertificates();
          }}
          onObserved={async (certId, note) => {
            const ok = await submitObservationRequest(certId, note);
            if (!ok) {
              throw new Error('No se pudo registrar la observación.');
            }
            await fetchCertificates();
          }}
        />
      ) : null}

      {/* Immutable Complete Workflow Timeline Sheet */}
      {historyTarget ? (
        <CertificateHistorySheet
          cert={certificates.find((c) => c.id === historyTarget.id) || historyTarget}
          canProject={canProject}
          onClose={() => setHistoryTarget(null)}
          onEditObserved={(cert) => {
            setHistoryTarget(null);
            openAuditWizard(cert);
          }}
        />
      ) : null}

      {/* Delete Confirmation AlertDialog */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminar expediente de certificado</AlertDialogTitle>
            <AlertDialogDescription>
              ¿Estás seguro de eliminar el expediente #{deleteTarget?.consecutive_number} de{' '}
              <strong>{deleteTarget?.recipient_name}</strong>? Esta acción no se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                void handleDelete();
              }}
              className="bg-danger text-white hover:bg-danger/90"
            >
              Eliminar expediente
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </MetrikPageShell>
  );
}
