'use client';

import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  Bell,
  Building2,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Download,
  ExternalLink,
  Eye,
  FileText,
  History,
  Inbox,
  Languages,
  Layers,
  Receipt,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  UploadCloud,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { invalidateInstantClientCache } from '@/lib/clientFastCache';
import { logExportDownload } from '@/lib/exportAuditClient';
import { downloadStyledInstitutionalWorkbook } from '@/lib/institutionalExcelStyler';
import { readInitialUrlParam, syncParamsToUrl } from '@/lib/useUrlSyncedState';
import type { MentorEnrichmentSheet } from '@/lib/articlesTypesAndConstants';
import JournalLossShieldBanner from '@/components/JournalLossShieldBanner';
import type { BatchJournalShieldSummary } from '@/lib/journalLossShield';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Checkbox,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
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
  MetrikKpiStrip,
  MetrikLoadingState,
  MetrikNativeShareButton,
  MetrikPageHeader,
  MetrikPageShell,
  MetrikResponsiveSheet,
  MetrikScrollableTabsList,
  MetrikSearchInput,
  MetrikSectionCard,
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
  type MetrikChipFilterItem,
  type MetrikKpiItem,
} from '@/components/ui/metrik-patterns';

/* ─── Tipos de Dominio ───────────────────────────────────────────────────── */

type ApprovalItemKind =
  | 'ENAGO_VOBO_DIRECCION'
  | 'APC_PROYECTOS'
  | 'APC_VOBO_DIRECCION'
  | 'APC_AUTH_VICERRECTORIA'
  | 'CERT_EN_FIRMA'
  | 'CURACION_OBRA_DOCENTE';

type FilterScope = 'ALL' | 'MINE' | ApprovalItemKind;

type NegativeDecisionDisposition = 'DEVOLVER' | 'RECHAZAR';

interface DecisionExecutionOptions {
  disposition?: NegativeDecisionDisposition;
  comments?: string;
}

const ALLOWED_TABS = ['cola', 'carga-masiva'] as const;
type AprobacionesTab = (typeof ALLOWED_TABS)[number];

const ALLOWED_SCOPES: readonly FilterScope[] = [
  'MINE',
  'ALL',
  'ENAGO_VOBO_DIRECCION',
  'APC_PROYECTOS',
  'APC_VOBO_DIRECCION',
  'APC_AUTH_VICERRECTORIA',
  'CERT_EN_FIRMA',
  'CURACION_OBRA_DOCENTE',
];

const UNASSIGNED_CERT_VALUE = '__UNASSIGNED__';

interface ApprovalHistoryItem {
  id: string;
  at: string;
  stage: string;
  actorName: string;
  actorRole?: string;
  action: string;
  detail?: string | null;
  tone: 'neutral' | 'info' | 'success' | 'warning' | 'danger';
}

interface ApprovalLastReturnSummary {
  returnedBy: string;
  returnedAt?: string;
  reason: string;
  resolvedBy?: string | null;
  resolvedAt?: string | null;
  resolutionNote?: string | null;
}

interface ApprovalItem {
  uid: string;
  id: string;
  kind: ApprovalItemKind;
  kindLabel: string;
  code: string;
  secondaryCode?: string | null;
  title: string;
  authorName: string;
  recipientCedula?: string | null;
  authorEmail?: string | null;
  campus?: string | null;
  program?: string | null;
  faculty?: string | null;
  journalOrPublisher?: string | null;
  journalTitle?: string | null;
  issn?: string | null;
  journalUrl?: string | null;
  journalShield?: BatchJournalShieldSummary | null;
  quartile?: string | null;
  serviceDetail?: string | null;
  quotedAmountUSD?: number | null;
  assignedMentorName?: string | null;
  amountLabel: string;
  requestedAt?: string | null;
  canApprove: boolean;
  certStatus?: string;
  consecutiveNumber?: number;
  mentorSheet?: MentorEnrichmentSheet | null;
  projectsReview?: {
    reviewedBy?: string;
    reviewedAt?: string;
    bankVerified?: boolean;
    comments?: string;
  } | null;
  supports: Array<{ label: string; url: string }>;
  policyAlerts: string[];
  resubmissionCount?: number;
  lastReturnSummary?: ApprovalLastReturnSummary | null;
  historyEntries?: ApprovalHistoryItem[];
}

interface SignableCert {
  id: string;
  consecutiveNumber: number;
  trackingCode?: string | null;
  verificationCode?: string | null;
  recipientName: string;
  recipientCedula?: string | null;
  titleReference?: string | null;
  requesterEmail?: string | null;
  status: string;
}

interface StagedSignedPdf {
  localId: string;
  file: File;
  matchedCertId: string;
  matchReason: string;
}

interface BulkUploadResultItem {
  fileName: string;
  matched: boolean;
  consecutiveNumber?: number;
  recipientName?: string;
  publicUrl?: string;
  error?: string;
}

/* ─── Hook SSR-safe para detectar split-screen de escritorio (>= 1024px) ── */

function subscribeDesktopSplitQuery(callback: () => void) {
  if (typeof window === 'undefined') return () => {};
  const mql = window.matchMedia('(min-width: 1024px)');
  mql.addEventListener('change', callback);
  return () => mql.removeEventListener('change', callback);
}

function getDesktopSplitSnapshot() {
  return typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches;
}

function getDesktopSplitServerSnapshot() {
  return false;
}

function useIsDesktopSplit(): boolean {
  return useSyncExternalStore(
    subscribeDesktopSplitQuery,
    getDesktopSplitSnapshot,
    getDesktopSplitServerSnapshot,
  );
}

/* ─── Utilidades Puras ───────────────────────────────────────────────────── */

function normAlphaNum(s?: string | null): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function autoMatchFileToCert(
  file: File,
  certs: SignableCert[],
): { certId: string; reason: string } {
  const baseName = file.name.replace(/\.[^.]+$/, '');
  const upperName = baseName.toUpperCase();

  // 1. Código QR o Radicado exacto (USB-YYYY-XXXXXX / CERT-YYYY-XXXX)
  const byCode = certs.find((c) => {
    const vCode = String(c.verificationCode || '').toUpperCase();
    const tCode = String(c.trackingCode || '').toUpperCase();
    return (vCode && upperName.includes(vCode)) || (tCode && upperName.includes(tCode));
  });
  if (byCode) {
    return { certId: byCode.id, reason: `Código detectado (#${byCode.consecutiveNumber})` };
  }

  // 2. Número consecutivo al inicio o explícito ("45-Certificado...", "CERT_45", "Nro 45")
  const numMatch =
    baseName.match(/^(?:cert(?:ificado)?[-_\s#]*)?0*(\d{1,5})(?:\b|[-_])/i) ||
    baseName.match(/(?:nro|consecutivo|#)[-_\s]*0*(\d{1,5})\b/i);
  if (numMatch) {
    const num = parseInt(numMatch[1], 10);
    const byNum = certs.find((c) => Number(c.consecutiveNumber) === num);
    if (byNum) {
      return { certId: byNum.id, reason: `Consecutivo #${byNum.consecutiveNumber}` };
    }
  }

  // 3. Cédula o nombre normalizado del docente en certificados pendientes de firma
  const normFile = normAlphaNum(baseName);
  const digitsInFile = baseName.replace(/\D/g, '');
  const pendingPool = certs.filter((c) =>
    ['en_firma', 'generado', 'solicitado'].includes(c.status),
  );
  const byPerson = pendingPool.find((c) => {
    const ced = String(c.recipientCedula || '').replace(/\D/g, '');
    if (ced.length >= 6 && digitsInFile.includes(ced)) return true;
    const recNorm = normAlphaNum(c.recipientName);
    return recNorm.length >= 8 && normFile.includes(recNorm);
  });
  if (byPerson) {
    return { certId: byPerson.id, reason: `Cédula / Autor (${byPerson.recipientName})` };
  }

  return {
    certId: '',
    reason: 'Sin coincidencia automática — selecciona el certificado manualmente',
  };
}

function getPreviewIframeSrc(url: string): string {
  const lower = url.toLowerCase().split('?')[0];
  if (lower.endsWith('.docx') || lower.endsWith('.doc') || lower.endsWith('.xlsx')) {
    return `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(url)}`;
  }
  return url;
}

function getKindBadgeTone(kind: ApprovalItemKind): MetrikBadgeTone {
  switch (kind) {
    case 'ENAGO_VOBO_DIRECCION':
      return 'info';
    case 'CERT_EN_FIRMA':
    case 'CURACION_OBRA_DOCENTE':
      return 'warning';
    case 'APC_AUTH_VICERRECTORIA':
      return 'accent';
    case 'APC_PROYECTOS':
    case 'APC_VOBO_DIRECCION':
    default:
      return 'primary';
  }
}

function buildItemShareSummary(item: ApprovalItem): string {
  const lines = [
    `Trámite: ${item.kindLabel}`,
    `Radicado: ${item.code}${item.secondaryCode ? ` (${item.secondaryCode})` : ''}`,
    `Obra / Referencia: ${item.title}`,
    `Solicitante: ${item.authorName}${item.faculty ? ` · ${item.faculty}` : ''}`,
    `Detalle / Valor: ${item.amountLabel}`,
  ];
  return lines.join('\n');
}

function getDecisionNotificationSummary(targets: ApprovalItem[]): string {
  let hasCerts = false;
  let hasEnagoOrApc = false;
  let hasVicerrectoriaApc = false;
  let hasCuration = false;

  for (const item of targets) {
    if (item.kind === 'CERT_EN_FIRMA') {
      hasCerts = true;
    } else if (item.kind === 'CURACION_OBRA_DOCENTE') {
      hasCuration = true;
    } else {
      hasEnagoOrApc = true;
      if (item.kind === 'APC_AUTH_VICERRECTORIA') {
        hasVicerrectoriaApc = true;
      }
    }
  }

  const segments: string[] = [];
  if (hasCerts) {
    segments.push('Jefatura de Publicaciones y Edición de Libros');
  }
  if (hasEnagoOrApc) {
    segments.push(
      hasVicerrectoriaApc
        ? 'Jefatura de Publicaciones, Dirección de Investigación, Coordinación de Proyectos, Profesional enlace y Docente'
        : 'Jefatura de Publicaciones, Coordinación de Proyectos, Profesional enlace y Docente',
    );
  }
  if (hasCuration) {
    segments.push('Docente investigador titular del perfil (Mi Panel)');
  }

  return segments.join(' · ');
}

function formatHistoryTimestamp(iso?: string | null): string {
  if (!iso) return '—';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return new Intl.DateTimeFormat('es-CO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ms));
}

function getHistoryToneDotClass(tone: ApprovalHistoryItem['tone']): string {
  switch (tone) {
    case 'danger':
      return 'bg-danger';
    case 'warning':
      return 'bg-warning';
    case 'success':
      return 'bg-success';
    case 'info':
      return 'bg-info';
    case 'neutral':
    default:
      return 'bg-border-strong';
  }
}

/* ─── Subcomponente: Bitácora e Historial Colapsable del Trámite ─────────── */

interface ApprovalHistorySectionProps {
  entries: ApprovalHistoryItem[];
  defaultOpen: boolean;
}

function ApprovalHistorySection({
  entries,
  defaultOpen,
}: ApprovalHistorySectionProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="rounded-xl border border-border bg-bg/60 min-w-0"
    >
      <CollapsibleTrigger asChild>
        <button
          type="button"
          className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 sm:px-4 sm:py-3 text-left rounded-xl transition-colors duration-fast hover:bg-surface-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-w-0"
        >
          <div className="flex items-center gap-2 min-w-0">
            <History
              aria-hidden="true"
              className="size-4 text-primary shrink-0"
            />
            <span className="font-display text-xs sm:text-sm font-semibold text-fg truncate">
              Bitácora e historial del trámite (
              <span className="tabular-nums">{entries.length}</span>)
            </span>
          </div>
          <ChevronDown
            aria-hidden="true"
            className={cn(
              'size-4 text-fg-muted shrink-0 transition-transform duration-fast',
              open && 'rotate-180',
            )}
          />
        </button>
      </CollapsibleTrigger>

      <CollapsibleContent className="px-3.5 pb-3.5 sm:px-4 sm:pb-4 pt-1 border-t border-border min-w-0">
        {entries.length === 0 ? (
          <p className="text-xs text-fg-muted py-2">
            Sin actuaciones previas registradas en la bitácora de este trámite.
          </p>
        ) : (
          <ol className="space-y-2.5 pt-2 min-w-0">
            {entries.map((entry) => (
              <li
                key={entry.id}
                className="rounded-lg border border-border bg-surface p-2.5 sm:p-3 space-y-1.5 min-w-0"
              >
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                  <span
                    aria-hidden="true"
                    className={cn(
                      'size-2 rounded-full shrink-0',
                      getHistoryToneDotClass(entry.tone),
                    )}
                  />
                  <Badge tone={entry.tone} size="sm">
                    {entry.stage}
                  </Badge>
                  <span className="text-xs font-semibold text-fg truncate">
                    {entry.actorName}
                  </span>
                  <span className="ml-auto font-mono text-[11px] text-fg-muted tabular-nums">
                    {formatHistoryTimestamp(entry.at)}
                  </span>
                </div>
                <p className="text-xs text-fg leading-relaxed break-words">
                  {entry.action}
                </p>
                {entry.detail ? (
                  <div className="rounded-md border border-border/80 bg-bg/70 px-2.5 py-1.5 text-xs text-fg-muted break-words">
                    {entry.detail}
                  </div>
                ) : null}
              </li>
            ))}
          </ol>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}

/* ─── Subcomponente: Detalle de Trámite, Ficha Mentor y Visor PDF ────────── */

interface FocusedApprovalDetailProps {
  item: ApprovalItem;
  activeSupportIdx: number;
  onSelectSupport: (idx: number) => void;
  canUploadCerts: boolean;
  processingBatch: boolean;
  onDecide: (target: ApprovalItem, approved: boolean) => void;
  onGoToBulkUpload: () => void;
  inSheet?: boolean;
}

function FocusedApprovalDetail({
  item,
  activeSupportIdx,
  onSelectSupport,
  canUploadCerts,
  processingBatch,
  onDecide,
  onGoToBulkUpload,
  inSheet = false,
}: FocusedApprovalDetailProps) {
  const currentSupport = item.supports[activeSupportIdx];
  const shareUrl = typeof window !== 'undefined' ? window.location.href : undefined;

  return (
    <div className="space-y-4 min-w-0">
      {/* Barra de acciones de compartición y apertura externa */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <Badge tone={getKindBadgeTone(item.kind)} size="sm">
            {item.kindLabel}
          </Badge>
          <span className="font-mono text-xs font-semibold text-fg">{item.code}</span>
          {item.secondaryCode ? (
            <span className="font-mono text-xs text-fg-muted">· {item.secondaryCode}</span>
          ) : null}
          {(item.resubmissionCount ?? 0) > 0 ? (
            <Badge tone="info" size="sm" className="tabular-nums">
              Subsanado · Reenvío #{item.resubmissionCount}
            </Badge>
          ) : null}
          <span className="font-mono text-xs font-semibold text-primary tabular-nums">
            · {item.amountLabel}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <MetrikNativeShareButton
            title={`${item.kindLabel} · ${item.code}`}
            text={buildItemShareSummary(item)}
            url={shareUrl}
            label="Compartir referencia"
            size="sm"
            variant="outline"
          />
          {currentSupport?.url ? (
            <Button
              asChild
              variant="outline"
              size="sm"
              leftIcon={<ExternalLink aria-hidden="true" />}
            >
              <a href={currentSupport.url} target="_blank" rel="noopener noreferrer">
                Abrir pestaña
              </a>
            </Button>
          ) : null}
        </div>
      </div>

      {/* Antecedente directo de observación previa y subsanación aplicada */}
      {item.lastReturnSummary ? (
        <Alert tone="info">
          <AlertTitle>Trámite subsanado tras observación previa</AlertTitle>
          <AlertDescription>
            <div className="space-y-1.5 text-xs text-fg mt-1 min-w-0">
              <p className="break-words">
                <strong className="font-semibold text-fg">
                  Observación anterior ({item.lastReturnSummary.returnedBy}):
                </strong>{' '}
                <span>{item.lastReturnSummary.reason}</span>
                {item.lastReturnSummary.returnedAt ? (
                  <span className="ml-1.5 font-mono text-[11px] text-fg-muted tabular-nums">
                    ({formatHistoryTimestamp(item.lastReturnSummary.returnedAt)})
                  </span>
                ) : null}
              </p>
              {item.lastReturnSummary.resolutionNote ? (
                <p className="break-words">
                  <strong className="font-semibold text-fg">
                    Corrección / Subsanación aplicada:
                  </strong>{' '}
                  <span>{item.lastReturnSummary.resolutionNote}</span>
                  {item.lastReturnSummary.resolvedBy ||
                  item.lastReturnSummary.resolvedAt ? (
                    <span className="ml-1.5 font-mono text-[11px] text-fg-muted tabular-nums">
                      (
                      {[
                        item.lastReturnSummary.resolvedBy,
                        item.lastReturnSummary.resolvedAt
                          ? formatHistoryTimestamp(item.lastReturnSummary.resolvedAt)
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                      )
                    </span>
                  ) : null}
                </p>
              ) : null}
            </div>
          </AlertDescription>
        </Alert>
      ) : null}

      {/* Alertas de lineamientos institucionales si existen */}
      {item.policyAlerts.length > 0 ? (
        <Alert tone="warning">
          <AlertTitle>Observaciones preventivas de lineamientos</AlertTitle>
          <AlertDescription>
            <ul className="list-disc pl-4 space-y-0.5 text-xs">
              {item.policyAlerts.map((alertText, idx) => (
                <li key={`${item.uid}-alert-${idx}`}>{alertText}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}

      {/* Revisión previa de Proyectos si aplica */}
      {item.projectsReview ? (
        <div className="rounded-lg border border-border bg-bg/70 px-3.5 py-2.5 text-xs text-fg space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-fg">
              Verificación previa de Proyectos
            </span>
            {item.projectsReview.bankVerified !== undefined ? (
              <Badge
                tone={item.projectsReview.bankVerified ? 'success' : 'warning'}
                size="sm"
              >
                {item.projectsReview.bankVerified
                  ? 'Datos bancarios verificados'
                  : 'Revisión bancaria pendiente'}
              </Badge>
            ) : null}
          </div>
          {item.projectsReview.reviewedBy ? (
            <div className="text-fg-muted">
              Revisado por: <span className="font-medium text-fg">{item.projectsReview.reviewedBy}</span>
            </div>
          ) : null}
          {item.projectsReview.comments ? (
            <div className="text-fg">{item.projectsReview.comments}</div>
          ) : null}
        </div>
      ) : null}

      {/* Escudo Preventivo Anti-Pérdida (ENAGO / APC) */}
      {item.kind !== 'CERT_EN_FIRMA' ? (
        <JournalLossShieldBanner
          mode="approval_detail"
          issn={
            item.issn ||
            (item.mentorSheet?.verifiedIssn &&
            item.mentorSheet.verifiedIssn !== 'Por verificar'
              ? item.mentorSheet.verifiedIssn
              : null)
          }
          journalName={
            item.journalTitle ||
            item.mentorSheet?.verifiedJournal ||
            item.journalOrPublisher ||
            null
          }
          journalUrl={item.journalUrl || null}
          faculty={item.faculty || null}
          service={item.kind === 'ENAGO_VOBO_DIRECCION' ? 'traduccion' : 'apc'}
          initialShield={item.journalShield || null}
        />
      ) : null}

      {/* Ficha Técnica Verificada por el Mentor */}
      {item.mentorSheet ? (
        <div className="rounded-xl border border-border bg-bg/60 p-3.5 sm:p-4 space-y-3 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-border">
            <div className="flex items-center gap-2 min-w-0">
              <ClipboardCheck
                aria-hidden="true"
                className="size-4 text-primary shrink-0"
              />
              <span className="font-display text-xs sm:text-sm font-semibold text-fg">
                Ficha Técnica Verificada por el Mentor (Información VoBo Dirección)
              </span>
            </div>
            {item.mentorSheet.mentorRecommendation ? (
              <Badge tone="success" size="sm">
                {item.mentorSheet.mentorRecommendation}
              </Badge>
            ) : null}
          </div>

          {item.kind === 'ENAGO_VOBO_DIRECCION' ? (
            <Alert tone="info">
              <AlertDescription className="text-xs">
                Flujo ENAGO: Cotización actual bajo{' '}
                <strong className="font-mono">{item.secondaryCode || 'INQ'}</strong> (
                <span className="tabular-nums">{item.amountLabel}</span>). Una vez aprobada
                por Dirección, ENAGO generará el código <strong className="font-mono">UNISIL</strong>.
              </AlertDescription>
            </Alert>
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 text-xs text-fg min-w-0">
            <div className="min-w-0 break-words">
              <span className="text-fg-muted font-medium">Docente / Cédula:</span>{' '}
              <strong className="text-fg">{item.authorName}</strong>{' '}
              {item.recipientCedula ? (
                <span className="font-mono tabular-nums">({item.recipientCedula})</span>
              ) : null}
            </div>
            <div className="min-w-0 break-words">
              <span className="text-fg-muted font-medium">Sede / Facultad:</span>{' '}
              {item.campus ? `${item.campus} · ` : ''}
              {item.faculty || '—'}
            </div>
            <div className="min-w-0 break-words">
              <span className="text-fg-muted font-medium">Cat. Minciencias:</span>{' '}
              <strong>{item.mentorSheet.mincienciasCategory || '—'}</strong>
            </div>
            <div className="min-w-0 break-words">
              <span className="text-fg-muted font-medium">Grupo / Categoría:</span>{' '}
              {item.mentorSheet.groupNameVerified || '—'} (
              {item.mentorSheet.groupCategory || '—'})
            </div>
            <div className="min-w-0 break-words">
              <span className="text-fg-muted font-medium">CvLAC / GrupLAC:</span>{' '}
              {item.mentorSheet.cvlacGruplacLinked || 'Sí'} · Afiliación USB:{' '}
              {item.mentorSheet.institutionalAffiliationOk || 'Sí'}
            </div>
            <div className="min-w-0 break-words">
              <span className="text-fg-muted font-medium">Correspondencia USB:</span>{' '}
              <strong>{item.mentorSheet.correspondingAuthorUsb || 'Sí'}</strong>
            </div>
            <div className="sm:col-span-2 min-w-0 break-words">
              <span className="text-fg-muted font-medium">Apoyos previos docente:</span>{' '}
              <strong>
                {item.mentorSheet.priorSupportsSummary || 'Sin apoyos previos registrados'}
              </strong>
            </div>
            <div className="min-w-0 break-words">
              <span className="text-fg-muted font-medium">Revista / ISSN:</span>{' '}
              <strong>
                {item.mentorSheet.verifiedJournal || item.journalOrPublisher || '—'}
              </strong>{' '}
              · <span className="font-mono">{item.mentorSheet.verifiedIssn || 'S/N'}</span>
            </div>
            <div className="min-w-0 break-words">
              <span className="text-fg-muted font-medium">Editorial:</span>{' '}
              {item.mentorSheet.verifiedPublisher || '—'}
            </div>
            <div className="min-w-0 break-words">
              <span className="text-fg-muted font-medium">Vigencia / Cuartil:</span>{' '}
              <strong>{item.mentorSheet.scopusCoverageStatus || 'Vigente'}</strong> · Scopus{' '}
              {item.mentorSheet.quartileScopus || item.quartile || 'S/C'} (
              {item.mentorSheet.quartileWosOrPublindex || 'N/A'})
            </div>
            <div className="min-w-0 break-words">
              <span className="text-fg-muted font-medium">Similitud Compilatio:</span>{' '}
              <strong
                className={cn(
                  'tabular-nums',
                  item.mentorSheet.similarityPctVerified != null &&
                    item.mentorSheet.similarityPctVerified <= 20
                    ? 'text-success'
                    : 'text-warning',
                )}
              >
                {item.mentorSheet.similarityPctVerified != null
                  ? `${item.mentorSheet.similarityPctVerified}%`
                  : 'Pendiente'}
              </strong>{' '}
              · Anti-Depred.:{' '}
              <strong>{item.mentorSheet.predatoryVerdict || 'Verificada'}</strong>
            </div>
            <div className="min-w-0 break-words">
              <span className="text-fg-muted font-medium">Modalidad / Fuente:</span>{' '}
              {item.mentorSheet.openAccessModality || '—'} ·{' '}
              {item.mentorSheet.paymentSourceLabel || '—'}
            </div>
            <div className="min-w-0 break-words">
              <span className="text-fg-muted font-medium">Servicio / Mentor:</span>{' '}
              {item.serviceDetail || '—'} ·{' '}
              <strong>
                {item.mentorSheet.completedBy || item.assignedMentorName || 'Mentor'}
              </strong>
            </div>
          </div>

          {item.mentorSheet.mentorNotesForDirector ? (
            <div className="rounded-lg border border-border bg-surface px-3 py-2 text-xs text-fg break-words">
              <strong className="text-fg">Observación del Mentor para Dirección:</strong>{' '}
              {item.mentorSheet.mentorNotesForDirector}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Bitácora e historial cronológico completo del trámite */}
      <ApprovalHistorySection
        key={item.uid}
        entries={item.historyEntries ?? []}
        defaultOpen={(item.resubmissionCount ?? 0) > 0}
      />

      {/* Visor Embebido de Soportes PDF / Word */}
      {item.supports.length > 0 ? (
        <div className="space-y-2.5 min-w-0">
          <div
            role="group"
            aria-label="Soportes documentales del trámite"
            className="flex items-center gap-2 overflow-x-auto sm:flex-wrap pb-1 sm:pb-0 [-webkit-overflow-scrolling:touch] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {item.supports.map((sup, idx) => {
              const isSelected = activeSupportIdx === idx;
              return (
                <Button
                  key={`${sup.url}-${idx}`}
                  type="button"
                  size="sm"
                  variant={isSelected ? 'secondary' : 'outline'}
                  leftIcon={<FileText aria-hidden="true" />}
                  aria-pressed={isSelected}
                  onClick={() => onSelectSupport(idx)}
                  className={cn(
                    'shrink-0',
                    isSelected && 'border-primary bg-primary-soft text-teal-800',
                  )}
                >
                  {sup.label}
                </Button>
              );
            })}
          </div>

          <iframe
            key={currentSupport?.url}
            src={getPreviewIframeSrc(currentSupport?.url || '')}
            title={currentSupport?.label || 'Soporte documental'}
            className={cn(
              'w-full rounded-xl border border-border bg-surface-muted',
              inSheet ? 'h-[360px] sm:h-[460px]' : 'h-[520px]',
            )}
          />
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-border-strong bg-bg/60 p-4">
          <EmptyState
            icon={<FileText aria-hidden="true" />}
            title="Sin soporte PDF adjunto en nube"
            description="Puedes revisar los metadatos verificados del expediente o ejecutar tu decisión directamente si ya validaste la solicitud."
          />
        </div>
      )}

      {/* Acciones de decisión rápida al pie del visor de escritorio */}
      {!inSheet ? (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border">
          <span className="text-xs text-fg-muted">
            Decisión directa sobre <strong className="font-mono text-fg">{item.code}</strong>
          </span>

          <div className="flex flex-wrap items-center gap-2">
            {item.kind === 'CERT_EN_FIRMA' &&
            item.certStatus === 'en_firma' &&
            canUploadCerts ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                leftIcon={<UploadCloud aria-hidden="true" />}
                onClick={onGoToBulkUpload}
              >
                Subir PDF Firmado
              </Button>
            ) : item.canApprove ? (
              <>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  disabled={processingBatch}
                  leftIcon={<CheckCircle2 aria-hidden="true" />}
                  onClick={() => onDecide(item, true)}
                >
                  {item.kind === 'CERT_EN_FIRMA'
                    ? 'Pasar a Firma'
                    : item.kind === 'CURACION_OBRA_DOCENTE'
                      ? 'Aprobar Retiro'
                      : 'Aprobar 1-Clic'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={processingBatch}
                  leftIcon={<XCircle aria-hidden="true" />}
                  onClick={() => onDecide(item, false)}
                  className="border-danger/40 text-danger hover:bg-danger-soft"
                >
                  {item.kind === 'CURACION_OBRA_DOCENTE'
                    ? 'Conservar Obra'
                    : 'Observar / Devolver'}
                </Button>
              </>
            ) : (
              <Badge tone="neutral" size="sm">
                Solo lectura para tu rol
              </Badge>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* ─── Componente Principal de Bandeja ────────────────────────────────────── */

function AprobacionesInner() {
  const { profile } = useAuth();
  const isDesktopSplit = useIsDesktopSplit();

  // Estado sincronizado con URL (cero setState síncrono en useEffect)
  const [activeTab, setActiveTab] = useState<AprobacionesTab>(() =>
    readInitialUrlParam('tab', 'cola', ALLOWED_TABS),
  );
  const [filterScope, setFilterScope] = useState<FilterScope>(() =>
    readInitialUrlParam('scope', 'MINE', ALLOWED_SCOPES),
  );
  const [selectedFaculty, setSelectedFaculty] = useState<string>(() =>
    readInitialUrlParam('fac', 'ALL'),
  );
  const [searchQuery, setSearchQuery] = useState<string>(() =>
    readInitialUrlParam('q', ''),
  );

  // Datos operativos de bandeja
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<ApprovalItem[]>([]);
  const [signableCertificates, setSignableCertificates] = useState<SignableCert[]>([]);

  // Selección en lote, foco y visor móvil
  const [selectedUids, setSelectedUids] = useState<Set<string>>(new Set());
  const [focusedUid, setFocusedUid] = useState<string | null>(null);
  const [supportSelection, setSupportSelection] = useState<{
    uid: string;
    index: number;
  }>({ uid: '', index: 0 });
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [batchComment, setBatchComment] = useState('');
  const [processingBatch, setProcessingBatch] = useState(false);
  const [decisionDialogTargets, setDecisionDialogTargets] = useState<
    ApprovalItem[] | null
  >(null);
  const [decisionDisposition, setDecisionDisposition] =
    useState<NegativeDecisionDisposition>('DEVOLVER');
  const [decisionReason, setDecisionReason] = useState('');
  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  // Carga masiva Drag & Drop de PDFs firmados
  const [isDragging, setIsDragging] = useState(false);
  const [stagedFiles, setStagedFiles] = useState<StagedSignedPdf[]>([]);
  const [uploadingBulk, setUploadingBulk] = useState(false);
  const [bulkUploadResults, setBulkUploadResults] = useState<BulkUploadResultItem[]>([]);

  // RBAC estricto
  const isNatalyDirector =
    (profile?.email || '').toLowerCase().trim() === 'nataly.galan@unisimon.edu.co';
  const canUploadCerts =
    ['admin', 'gestor_firmas', 'editor_libros'].includes(profile?.role || '') &&
    !isNatalyDirector;

  const effectiveTab: AprobacionesTab =
    activeTab === 'carga-masiva' && !canUploadCerts ? 'cola' : activeTab;

  // Sincronización limpia con la barra de direcciones
  useEffect(() => {
    syncParamsToUrl(
      {
        tab: profile && !canUploadCerts ? 'cola' : activeTab,
        scope: filterScope,
        fac: selectedFaculty,
        q: searchQuery.trim() || null,
      },
      {
        tab: 'cola',
        scope: 'MINE',
        fac: 'ALL',
      },
    );
  }, [profile, canUploadCerts, activeTab, filterScope, selectedFaculty, searchQuery]);

  // Carga de bandeja (con modo silencioso en segundo plano para aprobación optimista < 50 ms)
  const loadInbox = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch('/api/approvals-inbox', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        const loadedItems: ApprovalItem[] = data.items || [];
        setItems(loadedItems);
        setSignableCertificates(data.signableCertificates || []);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('pubmanager-approvals-updated', {
              detail: { exact: loadedItems.filter((i) => i.canApprove).length },
            }),
          );
        }
        if (loadedItems.length > 0) {
          const defaultFocus = loadedItems.find((i) => i.canApprove) || loadedItems[0];
          setFocusedUid((prev) =>
            prev && loadedItems.some((i) => i.uid === prev) ? prev : defaultFocus.uid,
          );
        } else {
          setFocusedUid(null);
        }
        // Si el usuario no tiene pendientes propios pero hay pendientes globales, mostrar TODOS automáticamente
        if (
          !silent &&
          loadedItems.filter((i) => i.canApprove).length === 0 &&
          loadedItems.length > 0
        ) {
          setFilterScope((prev) => (prev === 'MINE' ? 'ALL' : prev));
        }
      }
    } catch {
      // silent
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  // Disparo inicial asíncrono con cleanup (cumple react-hooks/set-state-in-effect)
  useEffect(() => {
    const timerId = window.setTimeout(() => {
      void loadInbox(false);
    }, 0);
    return () => window.clearTimeout(timerId);
  }, [loadInbox]);

  const faculties = useMemo(() => {
    const s = new Set<string>();
    for (const it of items) {
      if (it.faculty) s.add(it.faculty);
    }
    return Array.from(s).sort();
  }, [items]);

  // Conteos en una sola pasada para chips de tipo de trámite
  const scopeCounts = useMemo(() => {
    let mine = 0;
    let enago = 0;
    let apcProyectos = 0;
    let apcDireccion = 0;
    let apcVicerrectoria = 0;
    let certs = 0;
    let curaciones = 0;

    for (const it of items) {
      if (it.canApprove) mine += 1;
      if (it.kind === 'ENAGO_VOBO_DIRECCION') enago += 1;
      else if (it.kind === 'APC_PROYECTOS') apcProyectos += 1;
      else if (it.kind === 'APC_VOBO_DIRECCION') apcDireccion += 1;
      else if (it.kind === 'APC_AUTH_VICERRECTORIA') apcVicerrectoria += 1;
      else if (it.kind === 'CERT_EN_FIRMA') certs += 1;
      else if (it.kind === 'CURACION_OBRA_DOCENTE') curaciones += 1;
    }

    return {
      mine,
      total: items.length,
      ENAGO_VOBO_DIRECCION: enago,
      APC_PROYECTOS: apcProyectos,
      APC_VOBO_DIRECCION: apcDireccion,
      APC_AUTH_VICERRECTORIA: apcVicerrectoria,
      CERT_EN_FIRMA: certs,
      CURACION_OBRA_DOCENTE: curaciones,
    };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = normAlphaNum(searchQuery);
    return items.filter((it) => {
      if (filterScope === 'MINE' && !it.canApprove) return false;
      if (filterScope !== 'ALL' && filterScope !== 'MINE' && it.kind !== filterScope) {
        return false;
      }
      if (selectedFaculty !== 'ALL' && it.faculty !== selectedFaculty) return false;
      if (q) {
        const hay = normAlphaNum(
          `${it.code} ${it.secondaryCode || ''} ${it.title} ${it.authorName} ${it.faculty || ''} ${it.journalOrPublisher || ''}`,
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, filterScope, selectedFaculty, searchQuery]);

  // KPIs 100% reactivos a los filtros activos en una sola iteración
  const kpiStats = useMemo(() => {
    const base = selectedFaculty === 'ALL' && !searchQuery.trim() ? items : filteredItems;
    let myPending = 0;
    let apcAndEnago = 0;
    let certsQueue = 0;
    let enagoCount = 0;

    for (const i of base) {
      if (i.canApprove) myPending += 1;
      if (i.kind === 'CERT_EN_FIRMA') {
        certsQueue += 1;
      } else if (i.kind !== 'CURACION_OBRA_DOCENTE') {
        apcAndEnago += 1;
        if (i.kind === 'ENAGO_VOBO_DIRECCION') enagoCount += 1;
      }
    }

    return {
      myPending,
      totalQueue: base.length,
      apcAndEnago,
      certsQueue,
      enagoCount,
    };
  }, [items, filteredItems, selectedFaculty, searchQuery]);

  const kpiItems = useMemo<MetrikKpiItem[]>(() => {
    const isApcOrEnagoFilter =
      filterScope === 'ENAGO_VOBO_DIRECCION' ||
      filterScope === 'APC_PROYECTOS' ||
      filterScope === 'APC_VOBO_DIRECCION' ||
      filterScope === 'APC_AUTH_VICERRECTORIA';

    const common: MetrikKpiItem[] = [
      {
        id: 'kpi-mine',
        label: 'Mis Pendientes Directos',
        value: kpiStats.myPending,
        hint: 'Habilitados para tu perfil hoy',
        icon: <ShieldCheck aria-hidden="true" />,
        badge:
          kpiStats.myPending > 0 ? { text: 'Acción', tone: 'primary' } : undefined,
        active: effectiveTab === 'cola' && filterScope === 'MINE',
        onClick: () => {
          setActiveTab('cola');
          setFilterScope('MINE');
        },
      },
      {
        id: 'kpi-total',
        label: 'Total en Cola Institucional',
        value: kpiStats.totalQueue,
        hint: 'Dirección, Proyectos y Vicerrectoría',
        icon: <Layers aria-hidden="true" />,
        active: effectiveTab === 'cola' && filterScope === 'ALL',
        onClick: () => {
          setActiveTab('cola');
          setFilterScope('ALL');
        },
      },
      {
        id: 'kpi-apc-enago',
        label: 'Apoyos APC + ENAGO',
        value: kpiStats.apcAndEnago,
        hint: 'Cotizaciones INQ y facturas por avalar',
        icon: <Receipt aria-hidden="true" />,
        active: effectiveTab === 'cola' && isApcOrEnagoFilter,
        onClick: () => {
          setActiveTab('cola');
          if (isApcOrEnagoFilter) {
            setFilterScope('ALL');
          } else {
            setFilterScope(
              scopeCounts.ENAGO_VOBO_DIRECCION > 0
                ? 'ENAGO_VOBO_DIRECCION'
                : 'APC_VOBO_DIRECCION',
            );
          }
        },
      },
    ];

    if (isNatalyDirector) {
      return [
        ...common,
        {
          id: 'kpi-enago-inq',
          label: 'Traducciones ENAGO (INQ)',
          value: kpiStats.enagoCount,
          hint: 'Cotizaciones listas para VoBo Dirección',
          icon: <Languages aria-hidden="true" />,
          active: effectiveTab === 'cola' && filterScope === 'ENAGO_VOBO_DIRECCION',
          onClick: () => {
            setActiveTab('cola');
            setFilterScope(
              filterScope === 'ENAGO_VOBO_DIRECCION' ? 'MINE' : 'ENAGO_VOBO_DIRECCION',
            );
          },
        },
      ];
    }

    return [
      ...common,
      {
        id: 'kpi-certs',
        label: 'Certificados en Firma',
        value: kpiStats.certsQueue,
        hint: 'Listos para firma o carga en lote',
        icon: <Award aria-hidden="true" />,
        active: effectiveTab === 'cola' && filterScope === 'CERT_EN_FIRMA',
        onClick: () => {
          setActiveTab('cola');
          setFilterScope(filterScope === 'CERT_EN_FIRMA' ? 'ALL' : 'CERT_EN_FIRMA');
        },
      },
    ];
  }, [kpiStats, effectiveTab, filterScope, scopeCounts, isNatalyDirector]);

  const chipFilterItems = useMemo<MetrikChipFilterItem<FilterScope>[]>(() => {
    if (isNatalyDirector) {
      return [
        { value: 'MINE', label: 'Mis Pendientes', count: scopeCounts.mine },
        { value: 'ALL', label: 'Todos', count: scopeCounts.total },
        {
          value: 'ENAGO_VOBO_DIRECCION',
          label: 'Traducciones ENAGO (INQ)',
          count: scopeCounts.ENAGO_VOBO_DIRECCION,
        },
        {
          value: 'APC_VOBO_DIRECCION',
          label: 'Pagos APC',
          count: scopeCounts.APC_VOBO_DIRECCION,
        },
      ];
    }

    return [
      { value: 'MINE', label: 'Mis Pendientes', count: scopeCounts.mine },
      { value: 'ALL', label: 'Todos', count: scopeCounts.total },
      {
        value: 'ENAGO_VOBO_DIRECCION',
        label: 'ENAGO VoBo (INQ)',
        count: scopeCounts.ENAGO_VOBO_DIRECCION,
      },
      {
        value: 'APC_PROYECTOS',
        label: 'APC Proyectos',
        count: scopeCounts.APC_PROYECTOS,
      },
      {
        value: 'APC_VOBO_DIRECCION',
        label: 'APC VoBo Dir.',
        count: scopeCounts.APC_VOBO_DIRECCION,
      },
      {
        value: 'APC_AUTH_VICERRECTORIA',
        label: 'APC Vicerrectoría',
        count: scopeCounts.APC_AUTH_VICERRECTORIA,
      },
      {
        value: 'CERT_EN_FIRMA',
        label: 'Certificados',
        count: scopeCounts.CERT_EN_FIRMA,
      },
      ...(profile?.role === 'admin'
        ? [
            {
              value: 'CURACION_OBRA_DOCENTE' as FilterScope,
              label: 'Retiro Obras («No es mía»)',
              count: scopeCounts.CURACION_OBRA_DOCENTE,
            },
          ]
        : []),
    ];
  }, [isNatalyDirector, profile?.role, scopeCounts]);

  const focusedItem = useMemo(
    () =>
      filteredItems.find((i) => i.uid === focusedUid) ||
      items.find((i) => i.uid === focusedUid) ||
      filteredItems[0] ||
      null,
    [filteredItems, items, focusedUid],
  );

  // Índice de soporte derivado sin useEffect
  const activeSupportIdx =
    focusedItem &&
    supportSelection.uid === focusedItem.uid &&
    supportSelection.index < focusedItem.supports.length
      ? supportSelection.index
      : 0;

  const approvableVisibleUids = useMemo(
    () => filteredItems.filter((i) => i.canApprove).map((i) => i.uid),
    [filteredItems],
  );

  const selectedApprovableItems = useMemo(
    () => items.filter((i) => selectedUids.has(i.uid) && i.canApprove),
    [items, selectedUids],
  );

  const allVisibleSelected =
    approvableVisibleUids.length > 0 &&
    approvableVisibleUids.every((u) => selectedUids.has(u));
  const someVisibleSelected =
    !allVisibleSelected && approvableVisibleUids.some((u) => selectedUids.has(u));

  const hasSubFilters =
    selectedFaculty !== 'ALL' ||
    searchQuery.trim().length > 0 ||
    (filterScope !== 'MINE' && filterScope !== 'ALL');

  const handleResetFilters = useCallback(() => {
    setFilterScope(scopeCounts.mine > 0 ? 'MINE' : 'ALL');
    setSelectedFaculty('ALL');
    setSearchQuery('');
  }, [scopeCounts.mine]);

  const toggleSelect = (uid: string) => {
    setSelectedUids((prev) => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedUids(new Set());
    } else {
      setSelectedUids(new Set(approvableVisibleUids));
    }
  };

  const openNegativeDecisionDialog = useCallback(
    (targets: ApprovalItem[]) => {
      if (targets.length === 0) return;
      if (!isDesktopSplit && mobileDetailOpen) {
        setMobileDetailOpen(false);
      }
      setDecisionDialogTargets(targets);
      setDecisionDisposition('DEVOLVER');
      setDecisionReason(batchComment.trim());
    },
    [batchComment, isDesktopSplit, mobileDetailOpen],
  );

  const closeNegativeDecisionDialog = useCallback(() => {
    setDecisionDialogTargets(null);
    setDecisionDisposition('DEVOLVER');
    setDecisionReason('');
  }, []);

  /* ─── Decisión Optimista < 50 ms con Rollback en Error (Preservación 100%) ── */

  const executeDecision = async (
    targetItems: ApprovalItem[],
    approved: boolean,
    options?: DecisionExecutionOptions,
  ) => {
    if (targetItems.length === 0) return;

    const disposition: NegativeDecisionDisposition =
      !approved && options?.disposition === 'RECHAZAR' ? 'RECHAZAR' : 'DEVOLVER';
    const isOnlyCuration = targetItems.every(
      (it) => it.kind === 'CURACION_OBRA_DOCENTE',
    );
    const commentText = approved
      ? (options?.comments ?? batchComment).trim()
      : (options?.comments ?? '').trim();

    if (!approved && commentText.length < 4) {
      toast.error(
        'Debes indicar el motivo u observación detallada (mínimo 4 caracteres).',
      );
      return;
    }

    const prevItems = items;
    const prevSelected = new Set(selectedUids);
    const prevFocused = focusedUid;
    const removedUids = new Set(targetItems.map((it) => it.uid));
    const rawOwnApproved = targetItems.filter((it) => it.canApprove).length;
    const ownApprovedDelta = rawOwnApproved > 0 ? rawOwnApproved : targetItems.length;

    setProcessingBatch(true);
    setItems((cur) => cur.filter((it) => !removedUids.has(it.uid)));
    setSelectedUids((prev) => {
      const next = new Set(prev);
      removedUids.forEach((u) => next.delete(u));
      return next;
    });
    if (focusedUid && removedUids.has(focusedUid)) {
      const remaining = prevItems.filter((it) => !removedUids.has(it.uid));
      const prevIdx = prevItems.findIndex((it) => it.uid === focusedUid);
      const nextAfter =
        prevIdx >= 0
          ? prevItems.slice(prevIdx + 1).find((it) => !removedUids.has(it.uid))
          : undefined;
      setFocusedUid(nextAfter?.uid ?? remaining[0]?.uid ?? null);
    }
    if (mobileDetailOpen && focusedUid && removedUids.has(focusedUid)) {
      setMobileDetailOpen(false);
    }

    const optimisticLabel = approved
      ? `Aprobados / Firmados ${targetItems.length} trámite(s)`
      : isOnlyCuration
        ? `Conservando ${targetItems.length} obra(s) en perfil del investigador`
        : disposition === 'RECHAZAR'
          ? `Rechazando definitivamente ${targetItems.length} solicitud(es)`
          : `Devolviendo para subsanación ${targetItems.length} trámite(s)`;

    setFeedbackBanner({
      type: 'ok',
      text: `${optimisticLabel} al instante — confirmando en segundo plano...`,
    });

    if (typeof window !== 'undefined' && ownApprovedDelta > 0) {
      window.dispatchEvent(
        new CustomEvent('pubmanager-approvals-updated', {
          detail: { delta: -ownApprovedDelta },
        }),
      );
    }

    const rollbackOptimistic = (errorMessage: string) => {
      setItems(prevItems);
      setSelectedUids(prevSelected);
      setFocusedUid(prevFocused);
      if (typeof window !== 'undefined' && ownApprovedDelta > 0) {
        window.dispatchEvent(
          new CustomEvent('pubmanager-approvals-updated', {
            detail: { delta: ownApprovedDelta },
          }),
        );
      }
      setFeedbackBanner({ type: 'err', text: errorMessage });
      toast.error(errorMessage);
    };

    try {
      const res = await fetch('/api/approvals-inbox', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'batch_decide',
          items: targetItems.map((it) =>
            approved
              ? {
                  kind: it.kind,
                  id: it.id,
                  approved: true,
                  comments:
                    commentText ||
                    'VoBo / Autorización otorgada desde Bandeja Ejecutiva Unificada.',
                }
              : {
                  kind: it.kind,
                  id: it.id,
                  approved: false,
                  disposition:
                    it.kind === 'CURACION_OBRA_DOCENTE' ? 'DEVOLVER' : disposition,
                  comments: commentText,
                },
          ),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        rollbackOptimistic(data.error || 'No fue posible procesar la decisión.');
      } else {
        const confirmedCount =
          typeof data.processedCount === 'number'
            ? data.processedCount
            : targetItems.length;

        const negativeToastMsg = isOnlyCuration
          ? confirmedCount === 1
            ? 'Obra conservada en la ficha del investigador'
            : `Obras conservadas en la ficha del investigador (${confirmedCount})`
          : disposition === 'RECHAZAR'
            ? confirmedCount === 1
              ? 'Solicitud rechazada definitivamente'
              : `Solicitud rechazada definitivamente (${confirmedCount} trámites)`
            : confirmedCount === 1
              ? 'Trámite devuelto con observaciones para subsanación'
              : `Trámite devuelto con observaciones para subsanación (${confirmedCount} trámites)`;

        const confirmedMsg = approved
          ? `Aprobados / Firmados ${confirmedCount} trámite(s) con notificación automática disparada.`
          : `${negativeToastMsg}. Notificación automática disparada.`;

        setFeedbackBanner({
          type: 'ok',
          text: confirmedMsg,
        });
        toast.success(approved ? confirmedMsg : negativeToastMsg);
        setBatchComment('');
        invalidateInstantClientCache();
        void loadInbox(true);
      }
    } catch {
      rollbackOptimistic('Error de red procesando la decisión en lote.');
    } finally {
      setProcessingBatch(false);
    }
  };

  const handleConfirmNegativeDecision = () => {
    if (!decisionDialogTargets || decisionDialogTargets.length === 0) return;
    const cleanReason = decisionReason.trim();
    if (cleanReason.length < 4) return;

    const targets = decisionDialogTargets;
    const chosenDisposition = decisionDisposition;

    closeNegativeDecisionDialog();
    void executeDecision(targets, false, {
      disposition: chosenDisposition,
      comments: cleanReason,
    });
  };

  /* ─── Emparejamiento y Publicación Masiva de PDFs Firmados ─────────────── */

  const handleFilesAdded = (fileList: FileList | File[]) => {
    const arr = Array.from(fileList).filter((f) => f.size > 0);
    if (arr.length === 0) return;
    setBulkUploadResults([]);
    const mapped: StagedSignedPdf[] = arr.map((f) => {
      const match = autoMatchFileToCert(f, signableCertificates);
      return {
        localId: `${f.name}-${f.size}-${Math.random().toString(36).slice(2, 8)}`,
        file: f,
        matchedCertId: match.certId,
        matchReason: match.reason,
      };
    });
    setStagedFiles((prev) => [...prev, ...mapped]);
  };

  const handleBulkUploadSubmit = async () => {
    if (stagedFiles.length === 0) return;
    setUploadingBulk(true);
    setFeedbackBanner(null);
    try {
      const fd = new FormData();
      stagedFiles.forEach((sf, idx) => {
        fd.append('files', sf.file);
        if (sf.matchedCertId) {
          fd.append(`cert_id_${idx}`, sf.matchedCertId);
        }
      });

      const res = await fetch('/api/approvals-inbox', {
        method: 'POST',
        body: fd,
      });
      const data = (await res.json()) as {
        error?: string;
        publishedCount?: number;
        totalFiles?: number;
        results?: BulkUploadResultItem[];
      };
      if (!res.ok) {
        const errMsg = data.error || 'Error subiendo lote de certificados firmados.';
        setFeedbackBanner({ type: 'err', text: errMsg });
        toast.error(errMsg);
      } else {
        const results = data.results || [];
        setBulkUploadResults(results);
        const okMsg = `Publicados ${data.publishedCount ?? 0} de ${data.totalFiles ?? stagedFiles.length} certificado(s) firmado(s) con código QR activo y notificación al docente.`;
        setFeedbackBanner({
          type: 'ok',
          text: okMsg,
        });
        toast.success(okMsg);
        const failedNames = new Set(
          results.filter((r) => !r.matched || Boolean(r.error)).map((r) => r.fileName),
        );
        setStagedFiles((prev) => prev.filter((sf) => failedNames.has(sf.file.name)));
        invalidateInstantClientCache();
        await loadInbox();
      }
    } catch {
      const netMsg = 'Error de conexión durante la carga masiva de PDFs.';
      setFeedbackBanner({ type: 'err', text: netMsg });
      toast.error(netMsg);
    } finally {
      setUploadingBulk(false);
    }
  };

  /* ─── Exportación Dinámica Excel Relación Mentor ───────────────────────── */

  const handleExportMentorExcel = async () => {
    const XLSX = await import('xlsx');
    const sourceRows = filteredItems.filter((it) => it.kind !== 'CERT_EN_FIRMA');
    const data = sourceRows.map((it, idx) => {
      const ms = it.mentorSheet || {};
      return {
        No: idx + 1,
        Radicado: it.code,
        Tramite:
          it.kind === 'ENAGO_VOBO_DIRECCION'
            ? 'Traducción ENAGO (Cotización INQ)'
            : 'Pago APC',
        'Código INQ / Factura': it.secondaryCode || 'S/N',
        'Investigador Solicitante': it.authorName,
        Cédula: it.recipientCedula || '',
        Sede: it.campus || '',
        Facultad: it.faculty || '',
        Programa: it.program || '',
        'Categoría Minciencias': ms.mincienciasCategory || '',
        'Grupo de Investigación': ms.groupNameVerified || '',
        'Cat. Grupo': ms.groupCategory || '',
        'Vinculado CvLAC/GrupLAC': ms.cvlacGruplacLinked || '',
        'Apoyos Previos Docente': ms.priorSupportsSummary || '',
        'Autor Correspondencia USB': ms.correspondingAuthorUsb || '',
        'Afiliación USB Normalizada': ms.institutionalAffiliationOk || '',
        'Título del Manuscrito': it.title,
        'Revista Verificada': ms.verifiedJournal || it.journalOrPublisher || '',
        ISSN: ms.verifiedIssn || '',
        Editorial: ms.verifiedPublisher || '',
        'Vigencia Scopus': ms.scopusCoverageStatus || '',
        'Cuartil Scopus': ms.quartileScopus || it.quartile || '',
        'WoS / Publindex': ms.quartileWosOrPublindex || '',
        'Modalidad Acceso': ms.openAccessModality || '',
        'Veredicto Anti-Depredadoras': ms.predatoryVerdict || '',
        '% Similitud Compilatio':
          ms.similarityPctVerified != null ? `${ms.similarityPctVerified}%` : 'Pendiente',
        'Detalle Servicio': it.serviceDetail || '',
        'Valor Solicitud': it.amountLabel,
        'Fuente / Paquete': ms.paymentSourceLabel || '',
        'Mentor Profesional': ms.completedBy || it.assignedMentorName || '',
        'Recomendación del Mentor': ms.mentorRecommendation || '',
        'Observaciones para Dirección': ms.mentorNotesForDirector || '',
      };
    });
    const ws = XLSX.utils.json_to_sheet(
      data.length
        ? data
        : [{ Mensaje: 'Sin solicitudes pendientes en este filtro' }],
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Relacion_Mentor_VoBo');
    const fileName = `Relacion_Solicitudes_Traduccion_y_APC_${new Date().toISOString().slice(0, 10)}.xlsx`;
    await downloadStyledInstitutionalWorkbook(wb, fileName, {
      reportTitle:
        'Relación Técnica de Solicitudes de Traducción ENAGO (INQ) y Pagos APC — VoBo Ejecutivo',
      subtitle: `Alcance: ${filterScope} · Facultad: ${
        selectedFaculty === 'ALL' ? 'Todas las Facultades' : selectedFaculty
      }`,
      includeBanner: true,
    });
    logExportDownload({
      moduleKey: 'aprobaciones',
      fileName,
      rowCount: data.length,
      exportFormat: 'xlsx',
      filterSummary: `Alcance: ${filterScope} | Facultad: ${selectedFaculty}`,
    });
    toast.success('Relación técnica exportada en formato Excel (.xlsx).');
  };

  const linkedStagedCount = useMemo(
    () => stagedFiles.filter((s) => Boolean(s.matchedCertId)).length,
    [stagedFiles],
  );

  const dialogTargets = decisionDialogTargets ?? [];
  const singleDialogTarget = dialogTargets.length === 1 ? dialogTargets[0] : null;
  const isOnlyCurationDialog =
    dialogTargets.length > 0 &&
    dialogTargets.every((t) => t.kind === 'CURACION_OBRA_DOCENTE');
  const trimmedDecisionReason = decisionReason.trim();
  const isDecisionReasonValid = trimmedDecisionReason.length >= 4;
  const dialogNotificationSummary =
    dialogTargets.length > 0 ? getDecisionNotificationSummary(dialogTargets) : '';

  return (
    <MetrikPageShell>
      {/* ─── CABECERA EJECUTIVA UNIFICADA ─────────────────────────────────── */}
      <MetrikPageHeader
        eyebrow={
          isNatalyDirector
            ? 'Dirección de Investigación · VoBo Ejecutivo'
            : 'Ventanilla Ejecutiva Unificada · 1-Clic'
        }
        badgeText={
          isNatalyDirector
            ? 'Traducciones INQ y Pagos APC'
            : 'Cero descargas manuales'
        }
        badgeTone="primary"
        title={
          isNatalyDirector
            ? 'Aprobación Ejecutiva de Traducciones (INQ) y Pagos APC'
            : 'Bandeja Rápida de Firmas, VoBo en Lote y Carga Masiva PDF'
        }
        description={
          isNatalyDirector
            ? 'Consulta la ficha técnica verificada por el mentor (categoría, grupo, similitud Compilatio, vigencia Scopus y cotización INQ) junto con sus soportes PDF para aprobar u observar en 1 clic.'
            : 'Revisa soportes PDF sin descargas manuales, aprueba cotizaciones ENAGO, facturas APC y pases a firma en 1 clic, o arrastra lotes de certificados firmados para publicarlos y notificar al autor.'
        }
        actions={
          <>
            <MetrikShareViewButton
              title="Bandeja Ejecutiva de Firmas y VoBo — SIGED Unisimón"
              summaryText={`Bandeja Ejecutiva Unisimón: ${kpiStats.myPending} pendientes directos · ${kpiStats.totalQueue} trámites en cola institucional.`}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={loading}
              leftIcon={<RefreshCw aria-hidden="true" />}
              onClick={() => void loadInbox(false)}
            >
              Actualizar
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              leftIcon={<Download aria-hidden="true" />}
              onClick={() => void handleExportMentorExcel()}
            >
              Relación (.xlsx)
            </Button>
            {!isNatalyDirector ? (
              <Button
                asChild
                variant="secondary"
                size="sm"
                leftIcon={<Award aria-hidden="true" />}
              >
                <Link href="/certificates">Certificados</Link>
              </Button>
            ) : null}
          </>
        }
      />

      {/* ─── TIRA DE KPIs INTERACTIVOS (CROSS-FILTERING) ──────────────────── */}
      <MetrikKpiStrip columns={4} items={kpiItems} />

      {/* ─── ALERTA DE RETROALIMENTACIÓN OPERATIVA ────────────────────────── */}
      {feedbackBanner ? (
        <Alert tone={feedbackBanner.type === 'ok' ? 'success' : 'danger'}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <AlertTitle>
                {feedbackBanner.type === 'ok'
                  ? 'Operación registrada'
                  : 'Atención en la operación'}
              </AlertTitle>
              <AlertDescription>{feedbackBanner.text}</AlertDescription>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Cerrar notificación"
              onClick={() => setFeedbackBanner(null)}
              className="size-7 shrink-0 -mt-1 -mr-1"
            >
              <X aria-hidden="true" className="size-4" />
            </Button>
          </div>
        </Alert>
      ) : null}

      {/* ─── PESTAÑAS PRINCIPALES (COLA 1-CLIC & CARGA MASIVA PDF) ────────── */}
      <Tabs
        value={effectiveTab}
        onValueChange={(next) => setActiveTab(next as AprobacionesTab)}
      >
        <MetrikScrollableTabsList>
          <TabsTrigger value="cola" className="gap-2">
            <Sparkles aria-hidden="true" className="size-4 text-primary" />
            <span>Cola de VoBo y Firmas 1-Clic</span>
            <Badge tone="neutral" size="sm" className="tabular-nums">
              {items.length}
            </Badge>
          </TabsTrigger>

          {canUploadCerts ? (
            <TabsTrigger value="carga-masiva" className="gap-2">
              <UploadCloud aria-hidden="true" className="size-4 text-primary" />
              <span>Carga Masiva Drag &amp; Drop de Certificados Firmados</span>
              {stagedFiles.length > 0 ? (
                <Badge tone="primary" size="sm" className="tabular-nums">
                  {stagedFiles.length}
                </Badge>
              ) : null}
            </TabsTrigger>
          ) : null}
        </MetrikScrollableTabsList>

        {/* ─── PESTAÑA 1: COLA UNIFICADA DE VOBO Y FIRMAS ─────────────────── */}
        <TabsContent value="cola" className="space-y-4">
          <Card className="w-full max-w-full min-w-0 rounded-xl">
            <CardContent className="p-3.5 sm:p-4 space-y-3.5">
              <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3 min-w-0">
                <MetrikChipFilterBar
                  items={chipFilterItems}
                  value={filterScope}
                  onChange={setFilterScope}
                  ariaLabel="Filtrar por tipo de trámite"
                  className="xl:flex-1"
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 xl:flex xl:items-center gap-2.5 shrink-0 min-w-0">
                  <div className="min-w-0 sm:w-full xl:w-56">
                    <Label htmlFor="aprobaciones-faculty-filter" className="sr-only">
                      Filtrar por facultad
                    </Label>
                    <Select
                      value={selectedFaculty}
                      onValueChange={setSelectedFaculty}
                    >
                      <SelectTrigger
                        id="aprobaciones-faculty-filter"
                        aria-label="Filtrar por facultad"
                        className="w-full min-w-0"
                      >
                        <div className="flex items-center gap-2 truncate">
                          <Building2
                            aria-hidden="true"
                            className="size-3.5 text-fg-subtle shrink-0"
                          />
                          <SelectValue placeholder="Todas las Facultades" />
                        </div>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">Todas las Facultades</SelectItem>
                        {faculties.map((f) => (
                          <SelectItem key={f} value={f}>
                            {f}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <MetrikSearchInput
                    value={searchQuery}
                    onChange={setSearchQuery}
                    placeholder="Buscar código, docente, obra..."
                    ariaLabel="Buscar trámites por código, investigador u obra"
                    className="w-full xl:w-64 min-w-0"
                  />
                </div>
              </div>

              <MetrikActiveFilterBar
                visible={hasSubFilters}
                summary={
                  <span>
                    Mostrando <strong className="tabular-nums">{filteredItems.length}</strong>{' '}
                    de <strong className="tabular-nums">{items.length}</strong> trámites
                    {selectedFaculty !== 'ALL' ? ` · Facultad: ${selectedFaculty}` : ''}
                    {searchQuery.trim() ? ` · Búsqueda: "${searchQuery.trim()}"` : ''}
                  </span>
                }
                onReset={handleResetFilters}
              />

              {/* Barra de aprobación u observación en lote */}
              {approvableVisibleUids.length > 0 ? (
                <div className="pt-3.5 border-t border-border flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 min-w-0">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Checkbox
                      id="batch-select-all-approvable"
                      checked={
                        allVisibleSelected
                          ? true
                          : someVisibleSelected
                            ? 'indeterminate'
                            : false
                      }
                      onCheckedChange={toggleSelectAllVisible}
                    />
                    <Label
                      htmlFor="batch-select-all-approvable"
                      className="cursor-pointer select-none text-xs sm:text-sm font-medium text-fg"
                    >
                      Seleccionar todos mis aprobables (
                      <span className="font-mono tabular-nums">
                        {selectedApprovableItems.length}/{approvableVisibleUids.length}
                      </span>
                      )
                    </Label>
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1 lg:max-w-2xl lg:justify-end min-w-0">
                    <Label htmlFor="batch-audit-observation" className="sr-only">
                      Observación o aval opcional para el acta de auditoría
                    </Label>
                    <Input
                      id="batch-audit-observation"
                      size="sm"
                      value={batchComment}
                      onChange={(e) => setBatchComment(e.target.value)}
                      placeholder="Observación o aval opcional para el acta de auditoría..."
                      className="w-full sm:flex-1 min-w-0"
                    />
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        disabled={selectedApprovableItems.length === 0 || processingBatch}
                        loading={processingBatch}
                        leftIcon={<CheckCircle2 aria-hidden="true" />}
                        onClick={() =>
                          void executeDecision(selectedApprovableItems, true)
                        }
                        className="flex-1 sm:flex-initial tabular-nums"
                      >
                        Aprobar ({selectedApprovableItems.length})
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={selectedApprovableItems.length === 0 || processingBatch}
                        leftIcon={<XCircle aria-hidden="true" />}
                        onClick={() =>
                          openNegativeDecisionDialog(selectedApprovableItems)
                        }
                        className="flex-1 sm:flex-initial border-danger/40 text-danger hover:bg-danger-soft"
                      >
                        {selectedApprovableItems.length > 0 &&
                        selectedApprovableItems.every(
                          (i) => i.kind === 'CURACION_OBRA_DOCENTE',
                        )
                          ? 'Conservar Obra'
                          : 'Observar / Devolver'}
                      </Button>
                    </div>
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>

          {/* Listado Operativo + Visor Split-Screen en Escritorio */}
          {loading && items.length === 0 ? (
            <div
              role="status"
              aria-busy="true"
              className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-start min-w-0"
            >
              <span className="sr-only">Cargando cola unificada de firmas y VoBo...</span>
              <div className="lg:col-span-6 space-y-3 min-w-0">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <Card key={idx} className="rounded-xl p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <Skeleton className="h-5 w-36" />
                      <Skeleton className="h-4 w-20" />
                    </div>
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-3.5 w-2/3" />
                    <div className="flex items-center justify-between pt-2">
                      <Skeleton className="h-7 w-28" />
                      <Skeleton className="h-7 w-28" />
                    </div>
                  </Card>
                ))}
              </div>
              <Card className="hidden lg:block lg:col-span-6 rounded-xl p-5 space-y-3">
                <Skeleton className="h-4 w-44" />
                <Skeleton className="h-6 w-3/4" />
                <Skeleton className="h-32 w-full rounded-lg" />
                <Skeleton className="h-80 w-full rounded-xl" />
              </Card>
            </div>
          ) : filteredItems.length === 0 ? (
            <Card className="rounded-xl">
              <CardContent className="py-10">
                <EmptyState
                  icon={<Inbox aria-hidden="true" />}
                  title="Bandeja al día"
                  description={
                    hasSubFilters
                      ? 'No se encontraron trámites pendientes con los criterios actuales.'
                      : 'No hay trámites pendientes en tu cola actual. Si cuentas con certificados firmados por el Vicerrector listos en tu equipo, utiliza la pestaña de Carga Masiva.'
                  }
                  action={
                    hasSubFilters ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleResetFilters}
                      >
                        Restablecer filtros
                      </Button>
                    ) : canUploadCerts ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        leftIcon={<UploadCloud aria-hidden="true" />}
                        onClick={() => setActiveTab('carga-masiva')}
                      >
                        Ir a Carga Masiva PDF
                      </Button>
                    ) : undefined
                  }
                />
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-start min-w-0">
              {/* Columna Izquierda: Cola de Tarjetas Operativas */}
              <div className="lg:col-span-6 space-y-3 min-w-0">
                {filteredItems.map((it) => {
                  const isFocused = isDesktopSplit && focusedItem?.uid === it.uid;
                  const isChecked = selectedUids.has(it.uid);
                  const KindIcon =
                    it.kind === 'ENAGO_VOBO_DIRECCION'
                      ? Languages
                      : it.kind === 'CERT_EN_FIRMA'
                        ? Award
                        : Receipt;

                  return (
                    <Card
                      key={it.uid}
                      onClick={() => {
                        setFocusedUid(it.uid);
                        if (!isDesktopSplit) {
                          setMobileDetailOpen(true);
                        }
                      }}
                      className={cn(
                        'w-full max-w-full min-w-0 rounded-xl cursor-pointer transition-colors duration-fast',
                        isFocused
                          ? 'border-primary ring-1 ring-primary/30 bg-primary-soft/20'
                          : 'border-border bg-surface hover:bg-surface-muted/40',
                      )}
                    >
                      <CardContent className="p-3.5 sm:p-4">
                        <div className="flex items-start gap-3 min-w-0">
                          {it.canApprove ? (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="pt-0.5 shrink-0"
                            >
                              <Checkbox
                                checked={isChecked}
                                onCheckedChange={() => toggleSelect(it.uid)}
                                aria-label={`Seleccionar trámite ${it.code}`}
                              />
                            </div>
                          ) : null}

                          <div className="flex-1 min-w-0 space-y-2">
                            {/* Metadatos superiores y monto */}
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                              <Badge tone={getKindBadgeTone(it.kind)} size="sm">
                                <KindIcon
                                  aria-hidden="true"
                                  className="size-3 mr-1 shrink-0"
                                />
                                <span>{it.kindLabel}</span>
                              </Badge>
                              <span className="font-mono text-xs font-semibold text-fg">
                                {it.code}
                              </span>
                              {(it.resubmissionCount ?? 0) > 0 ? (
                                <Badge tone="info" size="sm" className="tabular-nums">
                                  Subsanado · Reenvío #{it.resubmissionCount}
                                </Badge>
                              ) : null}
                              {it.quartile ? (
                                <Badge tone="info" size="sm">
                                  {it.quartile}
                                </Badge>
                              ) : null}
                              {it.kind !== 'CERT_EN_FIRMA' && it.journalShield ? (
                                <Badge
                                  tone={
                                    it.journalShield.shieldTier === 'ROJO_BLOQUEO'
                                      ? 'danger'
                                      : it.journalShield.shieldTier === 'AMARILLO_OBSERVACION'
                                        ? 'warning'
                                        : 'success'
                                  }
                                  size="sm"
                                >
                                  {it.journalShield.shieldTier === 'ROJO_BLOQUEO' ? (
                                    <ShieldAlert
                                      aria-hidden="true"
                                      className="size-3 mr-1 shrink-0"
                                    />
                                  ) : it.journalShield.shieldTier === 'AMARILLO_OBSERVACION' ? (
                                    <AlertTriangle
                                      aria-hidden="true"
                                      className="size-3 mr-1 shrink-0"
                                    />
                                  ) : (
                                    <ShieldCheck
                                      aria-hidden="true"
                                      className="size-3 mr-1 shrink-0"
                                    />
                                  )}
                                  <span>
                                    {it.journalShield.shieldTier === 'ROJO_BLOQUEO'
                                      ? 'Escudo: Bloqueo'
                                      : it.journalShield.shieldTier === 'AMARILLO_OBSERVACION'
                                        ? 'Escudo: Observación'
                                        : 'Escudo: Scopus OK'}
                                  </span>
                                </Badge>
                              ) : null}
                              <span className="ml-auto font-mono text-xs font-semibold text-primary tabular-nums">
                                {it.amountLabel}
                              </span>
                            </div>

                            {/* Título del manuscrito o certificado */}
                            <h3 className="font-display text-sm sm:text-[15px] font-semibold text-fg leading-snug break-words">
                              {it.title}
                            </h3>

                            {/* Autor, facultad y revista */}
                            <p className="text-xs text-fg-muted break-words">
                              <strong className="font-semibold text-fg">
                                {it.authorName}
                              </strong>
                              {it.faculty ? ` · ${it.faculty}` : ''}
                              {it.journalOrPublisher ? ` · ${it.journalOrPublisher}` : ''}
                            </p>

                            {/* Alerta preventiva compacta */}
                            {it.policyAlerts.length > 0 ? (
                              <div className="rounded-lg border border-warning/40 bg-warning-soft px-2.5 py-1.5 text-xs text-fg flex items-start gap-2">
                                <AlertTriangle
                                  aria-hidden="true"
                                  className="size-3.5 text-warning shrink-0 mt-0.5"
                                />
                                <span className="break-words">{it.policyAlerts[0]}</span>
                              </div>
                            ) : null}

                            {/* Pie de tarjeta: Ver Soporte (Móvil) + Decisión 1-Clic */}
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="pt-2 border-t border-border/70 flex flex-wrap items-center justify-between gap-2"
                            >
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                leftIcon={<Eye aria-hidden="true" />}
                                onClick={() => {
                                  setFocusedUid(it.uid);
                                  setMobileDetailOpen(true);
                                }}
                                className="lg:hidden tabular-nums"
                              >
                                Ver Soporte / Gestionar ({it.supports.length})
                              </Button>

                              <span className="hidden lg:inline-flex items-center gap-1.5 text-xs text-fg-muted tabular-nums">
                                <Eye
                                  aria-hidden="true"
                                  className="size-3.5 text-fg-subtle"
                                />
                                {it.supports.length} soporte(s) adjunto(s)
                              </span>

                              <div className="flex flex-wrap items-center gap-1.5 ml-auto">
                                {it.kind === 'CERT_EN_FIRMA' &&
                                it.certStatus === 'en_firma' &&
                                canUploadCerts ? (
                                  <Button
                                    type="button"
                                    variant="primary"
                                    size="sm"
                                    leftIcon={<UploadCloud aria-hidden="true" />}
                                    onClick={() => setActiveTab('carga-masiva')}
                                  >
                                    Subir PDF Firmado
                                  </Button>
                                ) : it.canApprove ? (
                                  <>
                                    <Button
                                      type="button"
                                      variant="primary"
                                      size="sm"
                                      disabled={processingBatch}
                                      leftIcon={<CheckCircle2 aria-hidden="true" />}
                                      onClick={() => void executeDecision([it], true)}
                                    >
                                      {it.kind === 'CERT_EN_FIRMA'
                                        ? 'Pasar a Firma'
                                        : it.kind === 'CURACION_OBRA_DOCENTE'
                                          ? 'Aprobar Retiro'
                                          : 'Aprobar 1-Clic'}
                                    </Button>
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      disabled={processingBatch}
                                      leftIcon={<XCircle aria-hidden="true" />}
                                      onClick={() => openNegativeDecisionDialog([it])}
                                      className="border-danger/40 text-danger hover:bg-danger-soft"
                                    >
                                      {it.kind === 'CURACION_OBRA_DOCENTE'
                                        ? 'Conservar Obra'
                                        : 'Observar / Devolver'}
                                    </Button>
                                  </>
                                ) : (
                                  <Badge tone="neutral" size="sm">
                                    Solo lectura
                                  </Badge>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>

              {/* Columna Derecha Sticky (Solo Escritorio >= 1024px) */}
              {isDesktopSplit ? (
                <div className="hidden lg:block lg:col-span-6 lg:sticky lg:top-4 min-w-0">
                  <Card className="w-full max-w-full min-w-0 rounded-xl">
                    {focusedItem ? (
                      <>
                        <CardHeader className="px-4 pt-4 pb-3 sm:px-5 sm:pt-5 border-b border-border space-y-1">
                          <div className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                            Ficha del Mentor &amp; Soportes · {focusedItem.code}
                            {focusedItem.secondaryCode
                              ? ` · ${focusedItem.secondaryCode}`
                              : ''}
                          </div>
                          <CardTitle className="font-display text-base font-semibold text-fg leading-snug break-words">
                            {focusedItem.title}
                          </CardTitle>
                        </CardHeader>
                        <CardContent className="p-4 sm:p-5">
                          <FocusedApprovalDetail
                            item={focusedItem}
                            activeSupportIdx={activeSupportIdx}
                            onSelectSupport={(idx) =>
                              setSupportSelection({ uid: focusedItem.uid, index: idx })
                            }
                            canUploadCerts={canUploadCerts}
                            processingBatch={processingBatch}
                            onDecide={(target, approved) => {
                              if (approved) {
                                void executeDecision([target], true);
                              } else {
                                openNegativeDecisionDialog([target]);
                              }
                            }}
                            onGoToBulkUpload={() => setActiveTab('carga-masiva')}
                          />
                        </CardContent>
                      </>
                    ) : null}
                  </Card>
                </div>
              ) : null}
            </div>
          )}
        </TabsContent>

        {/* ─── PESTAÑA 2: CARGA MASIVA DRAG & DROP DE PDFS FIRMADOS ───────── */}
        {canUploadCerts ? (
          <TabsContent value="carga-masiva">
            <MetrikSectionCard
              eyebrow="Expedición en Lote · Código QR Activo"
              title="Emparejamiento Inteligente Drag & Drop de Certificados Firmados (PDF)"
              description="Arrastra simultáneamente todos los PDFs firmados por el Vicerrector. El motor detecta automáticamente a qué certificado corresponde cada archivo por código QR (USB-...), radicado (CERT-...), número consecutivo, cédula o nombre del docente antes de publicar en 1 clic."
            >
              <div className="space-y-5 min-w-0">
                <label
                  htmlFor="bulk-signed-pdfs-dropzone"
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    if (e.dataTransfer.files?.length) {
                      handleFilesAdded(e.dataTransfer.files);
                    }
                  }}
                  className={cn(
                    'flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-8 sm:px-8 sm:py-10 text-center cursor-pointer transition-colors duration-fast',
                    isDragging
                      ? 'border-primary bg-primary-soft/40'
                      : 'border-border-strong bg-bg/70 hover:border-primary/60 hover:bg-surface-muted/50',
                  )}
                >
                  <div className="mb-3 inline-flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary">
                    <UploadCloud aria-hidden="true" className="size-6" />
                  </div>
                  <div className="font-display text-sm sm:text-base font-semibold text-fg">
                    Arrastra aquí tus PDFs firmados o haz clic para seleccionarlos en lote
                  </div>
                  <p className="mt-1 text-xs text-fg-muted max-w-xl">
                    Soporta múltiples archivos <span className="font-mono">.pdf</span> al
                    mismo tiempo · Actualiza el estado a{' '}
                    <span className="font-mono">Expedido</span> y notifica por correo al
                    autor.
                  </p>
                  <input
                    id="bulk-signed-pdfs-dropzone"
                    type="file"
                    accept="application/pdf,.pdf"
                    multiple
                    className="sr-only"
                    onChange={(e) => {
                      if (e.target.files?.length) {
                        handleFilesAdded(e.target.files);
                        e.target.value = '';
                      }
                    }}
                  />
                </label>

                {stagedFiles.length > 0 ? (
                  <div className="space-y-3 min-w-0">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                      <div className="font-display text-sm font-semibold text-fg tabular-nums">
                        Archivos listos para publicar ({stagedFiles.length}) · Vinculados (
                        {linkedStagedCount})
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setStagedFiles([])}
                        >
                          Limpiar lista
                        </Button>
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          disabled={uploadingBulk || linkedStagedCount === 0}
                          loading={uploadingBulk}
                          leftIcon={<CheckCircle2 aria-hidden="true" />}
                          onClick={() => void handleBulkUploadSubmit()}
                          className="tabular-nums"
                        >
                          {uploadingBulk
                            ? 'Publicando y notificando...'
                            : `Publicar Certificados Vinculados (${linkedStagedCount})`}
                        </Button>
                      </div>
                    </div>

                    <div className="space-y-2.5 min-w-0">
                      {stagedFiles.map((sf) => (
                        <div
                          key={sf.localId}
                          className={cn(
                            'grid grid-cols-1 md:grid-cols-12 gap-3 items-center rounded-xl border p-3 sm:px-4 min-w-0 transition-colors duration-fast',
                            sf.matchedCertId
                              ? 'border-success/40 bg-success-soft/35'
                              : 'border-warning/40 bg-warning-soft/40',
                          )}
                        >
                          <div className="md:col-span-5 min-w-0 space-y-1">
                            <div className="flex items-center gap-2 min-w-0">
                              <FileText
                                aria-hidden="true"
                                className={cn(
                                  'size-4 shrink-0',
                                  sf.matchedCertId ? 'text-success' : 'text-warning',
                                )}
                              />
                              <span className="text-xs sm:text-sm font-semibold text-fg truncate">
                                {sf.file.name}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge
                                tone={sf.matchedCertId ? 'success' : 'warning'}
                                size="sm"
                              >
                                {sf.matchedCertId ? 'Vinculado' : 'Asignar destino'}
                              </Badge>
                              <span className="text-xs text-fg-muted break-words">
                                {sf.matchReason}
                              </span>
                            </div>
                          </div>

                          <div className="md:col-span-6 min-w-0">
                            <Label
                              htmlFor={`cert-select-${sf.localId}`}
                              className="sr-only"
                            >
                              Certificado destino para {sf.file.name}
                            </Label>
                            <Select
                              value={sf.matchedCertId || UNASSIGNED_CERT_VALUE}
                              onValueChange={(val) => {
                                const nextId = val === UNASSIGNED_CERT_VALUE ? '' : val;
                                setStagedFiles((prev) =>
                                  prev.map((item) =>
                                    item.localId === sf.localId
                                      ? {
                                          ...item,
                                          matchedCertId: nextId,
                                          matchReason: nextId
                                            ? 'Asignado manualmente'
                                            : 'Sin asignar',
                                        }
                                      : item,
                                  ),
                                );
                              }}
                            >
                              <SelectTrigger
                                id={`cert-select-${sf.localId}`}
                                aria-label={`Seleccionar certificado destino para ${sf.file.name}`}
                                className="w-full bg-surface min-w-0"
                              >
                                <SelectValue placeholder="Seleccionar certificado destino..." />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value={UNASSIGNED_CERT_VALUE}>
                                  Sin asignar — seleccionar certificado destino
                                </SelectItem>
                                {signableCertificates.map((c) => (
                                  <SelectItem key={c.id} value={c.id}>
                                    #{c.consecutiveNumber} · [{c.status.toUpperCase()}]{' '}
                                    {c.recipientName} — {(c.titleReference || '').slice(0, 55)}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>

                          <div className="md:col-span-1 flex items-center justify-end">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={`Quitar archivo ${sf.file.name}`}
                              onClick={() =>
                                setStagedFiles((prev) =>
                                  prev.filter((x) => x.localId !== sf.localId),
                                )
                              }
                              className="size-8 text-danger hover:bg-danger-soft hover:text-danger"
                            >
                              <Trash2 aria-hidden="true" className="size-4" />
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}

                {bulkUploadResults.length > 0 ? (
                  <div className="pt-4 border-t border-border space-y-2.5 min-w-0">
                    <h3 className="font-display text-sm font-semibold text-fg">
                      Resultado del Lote Procesado
                    </h3>
                    <div className="space-y-2">
                      {bulkUploadResults.map((r, idx) => {
                        const ok = r.matched && !r.error;
                        return (
                          <div
                            key={`${r.fileName}-${idx}`}
                            className={cn(
                              'flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-xs min-w-0',
                              ok
                                ? 'border-success/40 bg-success-soft/40 text-fg'
                                : 'border-danger/40 bg-danger-soft/40 text-fg',
                            )}
                          >
                            <div className="flex items-start sm:items-center gap-2 min-w-0 flex-wrap">
                              {ok ? (
                                <CheckCircle2
                                  aria-hidden="true"
                                  className="size-4 text-success shrink-0 mt-0.5 sm:mt-0"
                                />
                              ) : (
                                <AlertTriangle
                                  aria-hidden="true"
                                  className="size-4 text-danger shrink-0 mt-0.5 sm:mt-0"
                                />
                              )}
                              <strong className="truncate">{r.fileName}</strong>
                              <ArrowRight
                                aria-hidden="true"
                                className="size-3.5 text-fg-subtle shrink-0"
                              />
                              <span className="break-words">
                                {ok
                                  ? `Expedido Consecutivo #${r.consecutiveNumber} (${r.recipientName})`
                                  : r.error || 'No vinculado'}
                              </span>
                            </div>

                            {r.publicUrl ? (
                              <Button
                                asChild
                                variant="outline"
                                size="sm"
                                rightIcon={<ExternalLink aria-hidden="true" />}
                                className="bg-surface shrink-0"
                              >
                                <a
                                  href={r.publicUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  Ver PDF Firmado
                                </a>
                              </Button>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </div>
            </MetrikSectionCard>
          </TabsContent>
        ) : null}
      </Tabs>

      {/* ─── SHEET RESPONSIVO MÓVIL / TABLET (< 1024px) PARA SOPORTE Y DECISIÓN ── */}
      <MetrikResponsiveSheet
        open={!isDesktopSplit && mobileDetailOpen && focusedItem !== null}
        onOpenChange={setMobileDetailOpen}
        eyebrow={
          focusedItem
            ? `Ficha & Soportes · ${focusedItem.code}${focusedItem.secondaryCode ? ` · ${focusedItem.secondaryCode}` : ''}`
            : undefined
        }
        title={focusedItem ? focusedItem.title : 'Detalle de trámite'}
        description={
          focusedItem
            ? `${focusedItem.authorName}${focusedItem.faculty ? ` · ${focusedItem.faculty}` : ''}`
            : undefined
        }
        desktopClassName="sm:max-w-2xl"
        footer={
          focusedItem ? (
            <div className="w-full space-y-2.5 pt-2 border-t border-border">
              {focusedItem.canApprove ? (
                <div className="space-y-2">
                  <Label htmlFor="sheet-decision-comment" className="sr-only">
                    Observación o aval opcional
                  </Label>
                  <Input
                    id="sheet-decision-comment"
                    size="sm"
                    value={batchComment}
                    onChange={(e) => setBatchComment(e.target.value)}
                    placeholder="Observación o aval opcional..."
                    className="w-full"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      disabled={processingBatch}
                      loading={processingBatch}
                      leftIcon={<CheckCircle2 aria-hidden="true" />}
                      onClick={() => void executeDecision([focusedItem], true)}
                      className="flex-1"
                    >
                      {focusedItem.kind === 'CERT_EN_FIRMA'
                        ? 'Pasar a Firma'
                        : focusedItem.kind === 'CURACION_OBRA_DOCENTE'
                          ? 'Aprobar Retiro'
                          : 'Aprobar 1-Clic'}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={processingBatch}
                      leftIcon={<XCircle aria-hidden="true" />}
                      onClick={() => openNegativeDecisionDialog([focusedItem])}
                      className="flex-1 border-danger/40 text-danger hover:bg-danger-soft"
                    >
                      {focusedItem.kind === 'CURACION_OBRA_DOCENTE'
                        ? 'Conservar Obra'
                        : 'Observar / Devolver'}
                    </Button>
                  </div>
                </div>
              ) : focusedItem.kind === 'CERT_EN_FIRMA' &&
                focusedItem.certStatus === 'en_firma' &&
                canUploadCerts ? (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  fullWidth
                  leftIcon={<UploadCloud aria-hidden="true" />}
                  onClick={() => {
                    setMobileDetailOpen(false);
                    setActiveTab('carga-masiva');
                  }}
                >
                  Ir a Subir PDF Firmado
                </Button>
              ) : null}
            </div>
          ) : undefined
        }
      >
        {focusedItem ? (
          <FocusedApprovalDetail
            item={focusedItem}
            activeSupportIdx={activeSupportIdx}
            onSelectSupport={(idx) =>
              setSupportSelection({ uid: focusedItem.uid, index: idx })
            }
            canUploadCerts={canUploadCerts}
            processingBatch={processingBatch}
            onDecide={(target, approved) => {
              if (approved) {
                void executeDecision([target], true);
              } else {
                openNegativeDecisionDialog([target]);
              }
            }}
            onGoToBulkUpload={() => {
              setMobileDetailOpen(false);
              setActiveTab('carga-masiva');
            }}
            inSheet
          />
        ) : null}
      </MetrikResponsiveSheet>

      {/* ─── DIÁLOGO INSTITUCIONAL DE DEVOLUCIÓN SUBSANABLE / RECHAZO MOTIVADO ── */}
      <Dialog
        open={decisionDialogTargets !== null}
        onOpenChange={(open) => {
          if (!open && !processingBatch) {
            closeNegativeDecisionDialog();
          }
        }}
      >
        <DialogContent className="w-[94vw] sm:max-w-lg max-h-[90dvh] overflow-y-auto p-4 sm:p-6">
          <DialogHeader>
            <div className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
              {isOnlyCurationDialog
                ? 'Curación de Producción Docente'
                : singleDialogTarget
                  ? `${singleDialogTarget.kindLabel} · ${singleDialogTarget.code}`
                  : `Decisión Motivada en Lote · ${dialogTargets.length} trámites`}
            </div>
            <DialogTitle className="font-display text-base sm:text-lg font-semibold text-fg">
              {isOnlyCurationDialog
                ? 'Conservar obra en ficha del investigador'
                : 'Devolución o Rechazo Motivado de Trámite'}
            </DialogTitle>
            <DialogDescription className="text-xs sm:text-sm text-fg-muted">
              {isOnlyCurationDialog
                ? singleDialogTarget
                  ? `Explica por qué "${singleDialogTarget.title}" sí pertenece al perfil científico de ${singleDialogTarget.authorName} (ej. filiación institucional verificada en PDF).`
                  : `Explica por qué las ${dialogTargets.length} obras seleccionadas sí pertenecen al perfil científico del investigador.`
                : singleDialogTarget
                  ? `Define si "${singleDialogTarget.title}" (${singleDialogTarget.authorName}) regresa para subsanación o se cierra de forma definitiva.`
                  : `Define si los ${dialogTargets.length} trámites seleccionados regresan para subsanación o se cierran de forma definitiva.`}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-1 min-w-0">
            {/* Resumen compacto de radicados afectados */}
            {singleDialogTarget ? (
              <div className="rounded-lg border border-border bg-surface-muted/50 px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2 min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                  <span className="font-mono font-semibold text-fg">
                    {singleDialogTarget.code}
                  </span>
                  {singleDialogTarget.secondaryCode ? (
                    <span className="font-mono text-fg-muted">
                      · {singleDialogTarget.secondaryCode}
                    </span>
                  ) : null}
                  <span className="text-fg-muted truncate">
                    · {singleDialogTarget.authorName}
                  </span>
                </div>
                <span className="font-mono font-semibold text-primary tabular-nums">
                  {singleDialogTarget.amountLabel}
                </span>
              </div>
            ) : dialogTargets.length > 1 ? (
              <div className="rounded-lg border border-border bg-surface-muted/50 px-3 py-2 text-xs space-y-1.5 min-w-0">
                <div className="font-medium text-fg tabular-nums">
                  Radicados seleccionados ({dialogTargets.length}):
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {dialogTargets.slice(0, 5).map((t) => (
                    <Badge key={t.uid} tone="neutral" size="sm" className="font-mono">
                      {t.code}
                    </Badge>
                  ))}
                  {dialogTargets.length > 5 ? (
                    <Badge tone="neutral" size="sm" className="tabular-nums">
                      +{dialogTargets.length - 5} más
                    </Badge>
                  ) : null}
                </div>
              </div>
            ) : null}

            {/* Selector de 2 opciones para Certificados, ENAGO y APC */}
            {!isOnlyCurationDialog ? (
              <div
                role="radiogroup"
                aria-label="Tipo de decisión motivada"
                className="grid grid-cols-1 gap-2.5 min-w-0"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={decisionDisposition === 'DEVOLVER'}
                  onClick={() => setDecisionDisposition('DEVOLVER')}
                  className={cn(
                    'w-full min-w-0 rounded-xl border p-3 text-left transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    decisionDisposition === 'DEVOLVER'
                      ? 'border-warning bg-warning-soft/30'
                      : 'border-border bg-surface hover:bg-surface-muted/50',
                  )}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <RotateCcw
                      aria-hidden="true"
                      className={cn(
                        'size-4 shrink-0 mt-0.5',
                        decisionDisposition === 'DEVOLVER'
                          ? 'text-warning'
                          : 'text-fg-subtle',
                      )}
                    />
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-sm font-semibold text-fg">
                          Devolver para subsanar / corregir
                        </span>
                        {decisionDisposition === 'DEVOLVER' ? (
                          <Badge tone="warning" size="sm">
                            Subsanable
                          </Badge>
                        ) : null}
                      </div>
                      <p className="text-xs text-fg-muted leading-relaxed">
                        El trámite regresa a Publicaciones / Proyectos / Docente para
                        ajustar lo observado y volver a enviarse sobre el mismo radicado.
                      </p>
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  role="radio"
                  aria-checked={decisionDisposition === 'RECHAZAR'}
                  onClick={() => setDecisionDisposition('RECHAZAR')}
                  className={cn(
                    'w-full min-w-0 rounded-xl border p-3 text-left transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    decisionDisposition === 'RECHAZAR'
                      ? 'border-danger bg-danger-soft/30'
                      : 'border-border bg-surface hover:bg-surface-muted/50',
                  )}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <XCircle
                      aria-hidden="true"
                      className={cn(
                        'size-4 shrink-0 mt-0.5',
                        decisionDisposition === 'RECHAZAR'
                          ? 'text-danger'
                          : 'text-fg-subtle',
                      )}
                    />
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-sm font-semibold text-fg">
                          Rechazar definitivamente
                        </span>
                        {decisionDisposition === 'RECHAZAR' ? (
                          <Badge tone="danger" size="sm">
                            Definitivo
                          </Badge>
                        ) : null}
                      </div>
                      <p className="text-xs text-fg-muted leading-relaxed">
                        Cierra la solicitud de manera definitiva por incumplimiento
                        normativo o presupuestal.
                      </p>
                    </div>
                  </div>
                </button>
              </div>
            ) : null}

            {/* Campo obligatorio de motivo u observación */}
            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="approval-return-reason" required>
                Motivo u observación detallada
              </Label>
              <Textarea
                id="approval-return-reason"
                rows={4}
                value={decisionReason}
                invalid={trimmedDecisionReason.length > 0 && !isDecisionReasonValid}
                onChange={(e) => setDecisionReason(e.target.value)}
                placeholder={
                  isOnlyCurationDialog
                    ? 'Ej.: Filiación Universidad Simón Bolívar verificada en el PDF publicado y coincidencia de autoría confirmada...'
                    : decisionDisposition === 'RECHAZAR'
                      ? 'Indica el incumplimiento normativo, editorial o presupuestal que motiva el rechazo definitivo...'
                      : 'Indica con precisión qué soporte, metadato o valor debe ajustarse para volver a radicar...'
                }
              />
              <p className="text-xs text-fg-muted">
                Obligatorio (mínimo 4 caracteres). Se registrará en la bitácora de
                auditoría institucional.
              </p>
            </div>

            {/* Resumen automático de destinatarios de notificación */}
            {dialogNotificationSummary ? (
              <div className="rounded-lg border border-border bg-bg/70 px-3 py-2.5 text-xs text-fg flex items-start gap-2 min-w-0">
                <Bell
                  aria-hidden="true"
                  className="size-3.5 text-primary shrink-0 mt-0.5"
                />
                <div className="min-w-0 break-words">
                  <span className="font-semibold text-fg">
                    Notificación automática a:{' '}
                  </span>
                  <span className="text-fg-muted">{dialogNotificationSummary}</span>
                </div>
              </div>
            ) : null}
          </div>

          <DialogFooter className="gap-2 pt-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={processingBatch}
              onClick={closeNegativeDecisionDialog}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant={
                !isOnlyCurationDialog && decisionDisposition === 'RECHAZAR'
                  ? 'danger'
                  : 'primary'
              }
              size="sm"
              loading={processingBatch}
              disabled={!isDecisionReasonValid || processingBatch}
              leftIcon={
                isOnlyCurationDialog ? (
                  <ShieldCheck aria-hidden="true" />
                ) : decisionDisposition === 'RECHAZAR' ? (
                  <XCircle aria-hidden="true" />
                ) : (
                  <RotateCcw aria-hidden="true" />
                )
              }
              onClick={handleConfirmNegativeDecision}
            >
              {isOnlyCurationDialog
                ? 'Conservar en perfil'
                : decisionDisposition === 'RECHAZAR'
                  ? 'Rechazar definitivamente'
                  : 'Devolver para subsanar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </MetrikPageShell>
  );
}

export default function AprobacionesPage() {
  return (
    <Suspense
      fallback={
        <MetrikPageShell>
          <MetrikLoadingState kpiCount={4} rows={5} />
        </MetrikPageShell>
      }
    >
      <AprobacionesInner />
    </Suspense>
  );
}
