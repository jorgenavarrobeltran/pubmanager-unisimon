'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileSearch,
  FileText,
  History,
  Inbox,
  Landmark,
  Languages,
  Plus,
  Receipt,
  RefreshCw,
  RotateCcw,
  Users,
  XCircle,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import {
  canViewProfessorFinancialInvestment,
  isUnitLockedOperationalRole,
  scrubMonetaryMentions,
} from '@/lib/roleAccessMatrix';
import {
  extractArticleServiceActionRequired,
  normalizeCanonicalFaculty,
  type ApcStatus,
  type MentorEnrichmentSheet,
  type QuartileType,
  type ScientificArticle,
  type TranslationStatus,
} from '@/lib/articlesTypesAndConstants';
import {
  formatVigenciaSelectionLabel,
  matchesVigenciaYear,
} from '@/lib/vigenciaMultiSelect';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  Input,
  Label,
  MetrikChipFilterBar,
  MetrikKpiStrip,
  MetrikLoadingState,
  MetrikResponsiveSheet,
  MetrikSectionCard,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
  cn,
  toast,
  type MetrikBadgeTone,
  type MetrikChipFilterItem,
  type MetrikKpiItem,
} from '@/components/ui/metrik-patterns';

export interface OperationalServiceInboxPanelProps {
  service: 'TRADUCCION' | 'APC';
  selectedYears: readonly string[];
  externalFacultyFilter?: string;
}

type InboxScope = 'mine' | 'all';
type InboxStageFilter =
  | 'all'
  | 'por_responder'
  | 'devueltas'
  | 'en_curso'
  | 'finalizadas'
  | 'rechazadas';

const QUARTILE_OPTIONS: readonly QuartileType[] = ['Q1', 'Q2', 'Q3', 'Q4', 'S/C'];

const MINCIENCIAS_CATEGORIES = [
  'Investigador Emérito (IE)',
  'Investigador Senior (IS)',
  'Investigador Asociado (IAs)',
  'Investigador Junior (IJ)',
  'Integrante vinculado sin categoría vigente',
  'Por verificar en Scienti',
] as const;

const SCOPUS_COVERAGE_OPTIONS = [
  'Vigente Activa en Scopus',
  'En revisión editorial Scopus',
  'Indexada en WoS (Sin Scopus)',
  'Descontinuada / No elegible',
] as const;

const MENTOR_RECOMMENDATION_OPTIONS = [
  'FAVORABLE — Cumple criterios editoriales y de impacto',
  'FAVORABLE CONDICIONADO — Sujeto a verificación complementaria',
  'NO FAVORABLE — Incumple lineamientos vigentes',
] as const;

const TRANSLATION_STATUS_LABELS: Record<
  TranslationStatus,
  { label: string; tone: MetrikBadgeTone }
> = {
  NO_SOLICITADO: { label: 'No solicitado', tone: 'neutral' },
  SOLICITADO: { label: 'Por responder (Mentor)', tone: 'warning' },
  COTIZANDO_ENAGO: { label: 'Avalada Mentor · En cotización Proyectos', tone: 'info' },
  PENDIENTE_VOBO_DIRECCION: { label: 'En VoBo Dirección', tone: 'info' },
  DEVUELTA_CORRECCION: { label: 'Devuelta al docente por subsanar', tone: 'warning' },
  APROBADA_DIRECCION: { label: 'VoBo Dirección aprobado', tone: 'primary' },
  RECHAZADA_PUBLICACIONES: { label: 'Rechazada en Publicaciones', tone: 'danger' },
  RECHAZADA_DIRECCION: { label: 'Rechazada en Dirección', tone: 'danger' },
  EN_TRADUCCION_PROVEEDOR: { label: 'Confirmada UNISIL · En ENAGO', tone: 'primary' },
  ENTREGADA_AUTOR: { label: 'Entregada al investigador', tone: 'success' },
  REQUIERE_AJUSTE_PROVEEDOR: { label: 'Ajuste de calidad ENAGO', tone: 'warning' },
  FINALIZADA: { label: 'Finalizada', tone: 'success' },
};

const APC_STATUS_LABELS: Record<ApcStatus, { label: string; tone: MetrikBadgeTone }> = {
  NO_SOLICITADO: { label: 'No solicitado', tone: 'neutral' },
  SOLICITADO: { label: 'Por responder (Mentor)', tone: 'warning' },
  EN_REVISION_PUBLICACIONES: { label: 'En revisión Mentor', tone: 'warning' },
  EN_REVISION_PROYECTOS: { label: 'Avalada Mentor · En Proyectos', tone: 'info' },
  PENDIENTE_VOBO_DIRECCION: { label: 'En VoBo Dirección', tone: 'info' },
  PENDIENTE_AUTORIZACION_VICERRECTORIA: {
    label: 'En Autorización Vicerrectoría',
    tone: 'primary',
  },
  EN_GESTION_PAGO_TESORERIA: { label: 'Autorizada · En giro Tesorería', tone: 'primary' },
  PAGADO: { label: 'Pago ejecutado', tone: 'success' },
  DEVUELTO_CORRECCION: { label: 'Devuelta al docente por subsanar', tone: 'warning' },
  RECHAZADO: { label: 'Rechazada', tone: 'danger' },
};

function normText(v?: string | null): string {
  return String(v || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function getQuartileTone(q?: string | null): MetrikBadgeTone {
  if (q === 'Q1') return 'success';
  if (q === 'Q2') return 'info';
  if (q === 'Q3') return 'warning';
  return 'neutral';
}

function getRequestYear(a: ScientificArticle, service: 'TRADUCCION' | 'APC'): number {
  const rawDate =
    service === 'TRADUCCION'
      ? a.translationService?.requestedAt || a.createdAt
      : a.apcService?.requestedAt || a.createdAt;
  const parsed = rawDate ? Number(rawDate.slice(0, 4)) : NaN;
  return Number.isFinite(parsed) && parsed > 2000 ? parsed : a.year || 2026;
}

function classifyInboxStage(
  a: ScientificArticle,
  service: 'TRADUCCION' | 'APC',
): Exclude<InboxStageFilter, 'all'> {
  if (service === 'TRADUCCION') {
    const st = a.translationService.status;
    if (st === 'SOLICITADO') return 'por_responder';
    if (st === 'DEVUELTA_CORRECCION') return 'devueltas';
    if (st === 'RECHAZADA_PUBLICACIONES' || st === 'RECHAZADA_DIRECCION') {
      return 'rechazadas';
    }
    if (st === 'ENTREGADA_AUTOR' || st === 'FINALIZADA') return 'finalizadas';
    return 'en_curso';
  }
  const st = a.apcService.status;
  if (st === 'SOLICITADO' || st === 'EN_REVISION_PUBLICACIONES') return 'por_responder';
  if (st === 'DEVUELTO_CORRECCION') return 'devueltas';
  if (st === 'RECHAZADO') return 'rechazadas';
  if (st === 'PAGADO') return 'finalizadas';
  return 'en_curso';
}

function buildInitialMentorSheetState(
  article: ScientificArticle,
  service: 'TRADUCCION' | 'APC',
): MentorEnrichmentSheet {
  const saved =
    service === 'TRADUCCION'
      ? article.translationService?.mentorSheet
      : article.apcService?.mentorSheet;
  return {
    mincienciasCategory:
      saved?.mincienciasCategory ||
      article.mincienciasCategory ||
      'Por verificar en Scienti',
    groupNameVerified: saved?.groupNameVerified || article.groupName || '',
    groupCategory: saved?.groupCategory || 'Reconocido',
    cvlacGruplacLinked: saved?.cvlacGruplacLinked || 'Sí',
    priorSupportsSummary: saved?.priorSupportsSummary || '',
    correspondingAuthorUsb:
      saved?.correspondingAuthorUsb || (article.correspondingAuthorIsUSB ? 'Sí' : 'No'),
    institutionalAffiliationOk: saved?.institutionalAffiliationOk || 'Sí',
    verifiedJournal: saved?.verifiedJournal || article.journalName || '',
    verifiedIssn: saved?.verifiedIssn || article.issn || '',
    verifiedPublisher:
      saved?.verifiedPublisher ||
      article.publisher ||
      article.apcService?.beneficiaryPublisher ||
      '',
    scopusCoverageStatus: saved?.scopusCoverageStatus || 'Vigente Activa en Scopus',
    quartileScopus: saved?.quartileScopus || article.quartile || 'Q1',
    quartileWosOrPublindex: saved?.quartileWosOrPublindex || article.indexing || 'Scopus',
    openAccessModality:
      saved?.openAccessModality ||
      (article.isOpenAccess ? 'Open Access Gold' : 'Híbrida / Vía Verde Bonga'),
    predatoryVerdict:
      saved?.predatoryVerdict ||
      (article.predatoryCheck?.completed
        ? `EVALUADA (${article.predatoryCheck.verdict})`
        : 'IDÓNEA — Lista Blanca Scopus'),
    similarityPctVerified:
      saved?.similarityPctVerified ?? article.similarityService?.latestPercentage ?? null,
    mentorRecommendation:
      saved?.mentorRecommendation ||
      'FAVORABLE — Cumple criterios editoriales y de impacto',
    mentorNotesForDirector: saved?.mentorNotesForDirector || '',
  };
}

export default function OperationalServiceInboxPanel({
  service,
  selectedYears,
  externalFacultyFilter = 'all',
}: OperationalServiceInboxPanelProps) {
  const { profile } = useAuth();
  const role = profile?.role || 'investigador';
  const myEmail = (profile?.email || '').toLowerCase().trim();
  const canSeeMoney = canViewProfessorFinancialInvestment(profile?.role);
  const isUnitLocked = isUnitLockedOperationalRole(profile?.role);
  const canRespond = [
    'admin',
    'coord_proyectos',
    'gestor_mentoria',
    'editor_libros',
    'editor_revista',
    'admin_ojs',
    'asistente',
  ].includes(role);

  const hasPersonalFacultyScope = Boolean(
    !isUnitLocked &&
      (role === 'editor_revista' || role === 'editor_libros') &&
      (profile?.canonical_faculty || myEmail),
  );

  const [scope, setScope] = useState<InboxScope>(() =>
    hasPersonalFacultyScope ? 'mine' : 'all',
  );
  const [stageFilter, setStageFilter] = useState<InboxStageFilter>('all');
  const [articles, setArticles] = useState<ScientificArticle[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);

  // Estado del formulario de respuesta del mentor para el expediente abierto
  const [mentorForm, setMentorForm] = useState<MentorEnrichmentSheet | null>(null);
  const [wordCountInput, setWordCountInput] = useState('');
  const [enagoServiceType, setEnagoServiceType] = useState('Traducción + Edición');
  const [returnOrRejectReason, setReturnOrRejectReason] = useState('');
  const [unisilCodeInput, setUnisilCodeInput] = useState('');
  const [deliveryStatusInput, setDeliveryStatusInput] = useState('ENTREGADA_AUTOR');
  const [deliveredFile, setDeliveredFile] = useState<{
    url: string;
    fileName: string;
  } | null>(null);

  const loadInboxArticles = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await fetch('/api/articles', { cache: 'no-store' });
      if (!res.ok) {
        toast.error('No se pudo cargar la bandeja operativa de solicitudes.');
        return;
      }
      const data = (await res.json()) as { articles?: ScientificArticle[] };
      setArticles(Array.isArray(data.articles) ? data.articles : []);
    } catch {
      toast.error('Error de conexión al consultar las solicitudes.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadInboxArticles(false);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadInboxArticles]);

  const openRequestSheet = useCallback(
    (art: ScientificArticle) => {
      setSelectedId(art.id);
      setMentorForm(buildInitialMentorSheetState(art, service));
      setWordCountInput(
        art.translationService?.wordCount ? String(art.translationService.wordCount) : '',
      );
      setEnagoServiceType(art.translationService?.serviceType || 'Traducción + Edición');
      setReturnOrRejectReason('');
      setUnisilCodeInput(art.translationService?.unisilCode || '');
      setDeliveryStatusInput(
        art.translationService?.status === 'FINALIZADA' ? 'FINALIZADA' : 'ENTREGADA_AUTOR',
      );
      setDeliveredFile(null);
    },
    [service],
  );

  const selectedArticle = useMemo(
    () => articles.find((a) => a.id === selectedId) || null,
    [articles, selectedId],
  );

  const myCanonicalFaculty = profile?.canonical_faculty ?? '';

  const matchesMyUnit = useCallback(
    (a: ScientificArticle): boolean => {
      if (myEmail && a.assignedProfessionalEmail?.toLowerCase() === myEmail) {
        return true;
      }
      if (myCanonicalFaculty) {
        const myFac = normText(normalizeCanonicalFaculty(myCanonicalFaculty)).replace(
          /^facultad de /,
          '',
        );
        const artFac = normText(normalizeCanonicalFaculty(a.faculty)).replace(
          /^facultad de /,
          '',
        );
        if (myFac && artFac === myFac) return true;
      }
      return false;
    },
    [myEmail, myCanonicalFaculty],
  );

  const { serviceRequestsAll, myUnitCount, scopedByUnitAndYear, counts, filteredRows } =
    useMemo(() => {
      const baseService = articles.filter((a) =>
        service === 'TRADUCCION'
          ? Boolean(a.translationService?.active)
          : Boolean(a.apcService?.active),
      );

      let mineCounter = 0;
      const afterUnitAndYear: ScientificArticle[] = [];
      const extFacNorm =
        externalFacultyFilter && externalFacultyFilter !== 'all' && externalFacultyFilter !== 'none'
          ? normText(normalizeCanonicalFaculty(externalFacultyFilter)).replace(
              /^facultad de /,
              '',
            )
          : '';

      for (const a of baseService) {
        const yr = getRequestYear(a, service);
        if (selectedYears.length > 0 && !matchesVigenciaYear(yr, selectedYears)) {
          continue;
        }
        const isMine = matchesMyUnit(a);
        if (isMine) mineCounter += 1;

        if (isUnitLocked) {
          if (myCanonicalFaculty && !isMine) continue;
        } else if (scope === 'mine' && hasPersonalFacultyScope) {
          if (!isMine) continue;
        } else if (extFacNorm) {
          const artFac = normText(normalizeCanonicalFaculty(a.faculty)).replace(
            /^facultad de /,
            '',
          );
          if (artFac !== extFacNorm) continue;
        }
        afterUnitAndYear.push(a);
      }

      let porResponder = 0;
      let devueltas = 0;
      let enCurso = 0;
      let finalizadas = 0;
      let rechazadas = 0;
      const rows: ScientificArticle[] = [];

      for (const a of afterUnitAndYear) {
        const stg = classifyInboxStage(a, service);
        if (stg === 'por_responder') porResponder += 1;
        else if (stg === 'devueltas') devueltas += 1;
        else if (stg === 'en_curso') enCurso += 1;
        else if (stg === 'finalizadas') finalizadas += 1;
        else if (stg === 'rechazadas') rechazadas += 1;

        if (stageFilter === 'all' || stageFilter === stg) {
          rows.push(a);
        }
      }

      return {
        serviceRequestsAll: baseService,
        myUnitCount: mineCounter,
        scopedByUnitAndYear: afterUnitAndYear,
        counts: {
          total: afterUnitAndYear.length,
          porResponder,
          devueltas,
          enCursoYFinalizadas: enCurso + finalizadas,
          enCurso,
          finalizadas,
          rechazadas,
        },
        filteredRows: rows,
      };
    }, [
      articles,
      externalFacultyFilter,
      hasPersonalFacultyScope,
      isUnitLocked,
      matchesMyUnit,
      myCanonicalFaculty,
      scope,
      selectedYears,
      service,
      stageFilter,
    ]);

  const kpiItems = useMemo<MetrikKpiItem[]>(
    () => [
      {
        id: 'inbox-total',
        label:
          isUnitLocked || (scope === 'mine' && hasPersonalFacultyScope)
            ? 'Solicitudes de Mi Unidad'
            : 'Solicitudes en Bandeja',
        value: counts.total.toLocaleString('es-CO'),
        hint:
          selectedYears.length > 0
            ? `Vigencia: ${formatVigenciaSelectionLabel(selectedYears)}`
            : service === 'TRADUCCION'
              ? 'Traducción y estilo ENAGO'
              : 'Apoyo institucional Pago APC',
        icon: <Inbox aria-hidden="true" />,
        active: stageFilter === 'all',
        onClick: () => setStageFilter('all'),
      },
      {
        id: 'inbox-pending',
        label: canSeeMoney ? 'Por Responder (Equipo)' : 'Por Responder (Mentor)',
        value: counts.porResponder.toLocaleString('es-CO'),
        hint: 'Requieren revisión técnica o devolución',
        icon: <Clock aria-hidden="true" />,
        active: stageFilter === 'por_responder',
        onClick: () =>
          setStageFilter((prev) => (prev === 'por_responder' ? 'all' : 'por_responder')),
      },
      {
        id: 'inbox-returned',
        label: 'Devueltas por Subsanar',
        value: counts.devueltas.toLocaleString('es-CO'),
        hint: 'En ajuste por parte del investigador',
        icon: <RotateCcw aria-hidden="true" />,
        active: stageFilter === 'devueltas',
        onClick: () =>
          setStageFilter((prev) => (prev === 'devueltas' ? 'all' : 'devueltas')),
      },
      {
        id: 'inbox-progress',
        label: 'Avaladas / En Curso o Cierre',
        value: counts.enCursoYFinalizadas.toLocaleString('es-CO'),
        hint: `${counts.enCurso} en trámite · ${counts.finalizadas} cerradas`,
        icon: <CheckCircle2 aria-hidden="true" />,
        active: stageFilter === 'en_curso',
        onClick: () =>
          setStageFilter((prev) => (prev === 'en_curso' ? 'all' : 'en_curso')),
      },
    ],
    [canSeeMoney, counts, hasPersonalFacultyScope, isUnitLocked, scope, selectedYears, service, stageFilter],
  );

  const scopeChips = useMemo<MetrikChipFilterItem<InboxScope>[]>(
    () =>
      hasPersonalFacultyScope
        ? [
            {
              value: 'mine',
              label: `Mis solicitudes asignadas (${myUnitCount})`,
              icon: <Users aria-hidden="true" />,
            },
            {
              value: 'all',
              label: `Todas las unidades (${serviceRequestsAll.length})`,
              icon: <Inbox aria-hidden="true" />,
            },
          ]
        : [],
    [hasPersonalFacultyScope, myUnitCount, serviceRequestsAll.length],
  );

  const runAction = async (payload: Record<string, unknown>, successMsg: string) => {
    setBusyAction(true);
    try {
      const res = await fetch('/api/articles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { article?: ScientificArticle; error?: string };
      if (!res.ok || !data.article) {
        toast.error(data.error || 'No se pudo procesar la respuesta sobre la solicitud.');
        return false;
      }
      const updated = data.article;
      setArticles((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      toast.success(successMsg);
      return true;
    } catch {
      toast.error('Error de red al actualizar la solicitud.');
      return false;
    } finally {
      setBusyAction(false);
    }
  };

  const handleUploadTranslatedDoc = async (articleCode: string, file: File) => {
    setUploadingFile(true);
    try {
      const fd = new FormData();
      fd.append('article_code', articleCode);
      fd.append('kind', 'translated_doc');
      fd.append('file', file);
      const res = await fetch('/api/articles', { method: 'POST', body: fd });
      const data = (await res.json()) as {
        url?: string;
        fileName?: string;
        error?: string;
      };
      if (!res.ok || !data.url || !data.fileName) {
        toast.error(data.error || 'No se pudo subir el documento traducido.');
        return;
      }
      setDeliveredFile({ url: data.url, fileName: data.fileName });
      toast.success(`Archivo cargado: ${data.fileName}`);
    } catch {
      toast.error('Error de conexión al cargar el archivo.');
    } finally {
      setUploadingFile(false);
    }
  };

  const searchRequestFn = useCallback(
    (row: ScientificArticle, query: string) => {
      const tokens = normText(query).split(' ').filter(Boolean);
      if (tokens.length === 0) return true;
      const hay = normText(
        [
          row.articleCode,
          row.title,
          row.authorName,
          row.docId,
          row.authorEmail,
          row.groupName,
          row.faculty,
          row.journalName,
          row.issn,
          row.translationService?.inquiryCode,
          row.translationService?.unisilCode,
          row.apcService?.invoiceNumber,
          row.apcService?.purchaseOrder,
        ]
          .filter(Boolean)
          .join(' '),
      );
      return tokens.every((t) => hay.includes(t));
    },
    [],
  );

  const columns = useMemo<ColumnDef<ScientificArticle>[]>(
    () => [
      {
        id: 'radicado',
        header: 'Radicado / Fecha',
        accessorFn: (row) => row.articleCode,
        cell: ({ row }) => {
          const a = row.original;
          const reqAt =
            (service === 'TRADUCCION'
              ? a.translationService?.requestedAt
              : a.apcService?.requestedAt) || a.createdAt;
          return (
            <div className="space-y-0.5 min-w-0 sm:whitespace-nowrap">
              <div className="font-mono text-xs font-bold text-primary">
                {a.articleCode}
              </div>
              <div className="font-mono text-[11px] text-fg-muted tabular-nums">
                {(reqAt || '').slice(0, 10)}
              </div>
              <div className="text-[11px] text-fg-subtle truncate">
                Gestor: {a.assignedProfessionalName.split(' ').slice(0, 2).join(' ')}
              </div>
            </div>
          );
        },
      },
      {
        id: 'investigador',
        header: 'Investigador y Grupo',
        accessorFn: (row) => row.authorName,
        cell: ({ row }) => {
          const a = row.original;
          return (
            <div className="space-y-0.5 min-w-0 max-w-[230px]">
              <div className="text-xs sm:text-sm font-semibold text-fg break-words">
                {a.authorName}
              </div>
              <div className="font-mono text-[11px] text-fg-muted tabular-nums">
                CC {a.docId || '—'} · {a.campus}
              </div>
              <div className="text-xs text-info truncate">
                {a.groupName || normalizeCanonicalFaculty(a.faculty)}
              </div>
            </div>
          );
        },
      },
      {
        id: 'manuscrito',
        header: 'Manuscrito y Revista',
        accessorFn: (row) => row.title,
        cell: ({ row }) => {
          const a = row.original;
          return (
            <div className="space-y-1 min-w-0 max-w-md">
              <div className="text-xs sm:text-sm font-medium text-fg line-clamp-2">
                {a.title}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-fg-muted">
                <span className="truncate max-w-[220px]">{a.journalName}</span>
                <Badge size="sm" tone={getQuartileTone(a.quartile)}>
                  {a.quartile}
                </Badge>
                {a.similarityService?.latestPercentage != null ? (
                  <Badge
                    size="sm"
                    tone={a.similarityService.latestPercentage <= 20 ? 'success' : 'warning'}
                    className="tabular-nums"
                  >
                    Sim: {a.similarityService.latestPercentage}%
                  </Badge>
                ) : null}
              </div>
            </div>
          );
        },
      },
      {
        id: 'estado_servicio',
        header:
          service === 'TRADUCCION'
            ? 'Estado Traducción ENAGO'
            : 'Estado Solicitud APC',
        accessorFn: (row) =>
          service === 'TRADUCCION'
            ? row.translationService.status
            : row.apcService.status,
        cell: ({ row }) => {
          const a = row.original;
          if (service === 'TRADUCCION') {
            const meta =
              TRANSLATION_STATUS_LABELS[a.translationService.status] ??
              TRANSLATION_STATUS_LABELS.SOLICITADO;
            return (
              <div className="space-y-1 min-w-0">
                <Badge size="sm" tone={meta.tone} dot>
                  {meta.label}
                </Badge>
                <div className="text-[11px] text-fg-muted font-mono truncate">
                  {a.translationService.unisilCode ||
                    a.translationService.inquiryCode ||
                    a.translationService.serviceType}
                </div>
              </div>
            );
          }
          const meta =
            APC_STATUS_LABELS[a.apcService.status] ?? APC_STATUS_LABELS.SOLICITADO;
          return (
            <div className="space-y-1 min-w-0">
              <Badge size="sm" tone={meta.tone} dot>
                {meta.label}
              </Badge>
              <div className="text-[11px] text-fg-muted truncate">
                {a.apcService.beneficiaryPublisher || a.publisher || 'Editorial por verificar'}
                {a.apcService.purchaseOrder ? ` · OC ${a.apcService.purchaseOrder}` : ''}
              </div>
            </div>
          );
        },
      },
      {
        id: 'accion',
        header: 'Acción',
        enableSorting: false,
        cell: ({ row }) => {
          const a = row.original;
          const stg = classifyInboxStage(a, service);
          return (
            <div
              data-stack-full="true"
              className="w-full flex flex-wrap items-center justify-end gap-2"
            >
              <Button
                type="button"
                variant={stg === 'por_responder' && canRespond ? 'primary' : 'outline'}
                size="sm"
                rightIcon={<ArrowUpRight aria-hidden="true" />}
                onClick={() => openRequestSheet(a)}
              >
                {stg === 'por_responder' && canRespond
                  ? 'Responder'
                  : 'Seguimiento'}
              </Button>
            </div>
          );
        },
      },
    ],
    [canRespond, openRequestSheet, service],
  );

  const selectedDiagnostics = useMemo(() => {
    if (!selectedArticle) return null;
    const diag = extractArticleServiceActionRequired(selectedArticle);
    return diag.items.find((it) => it.service === service) || null;
  }, [selectedArticle, service]);

  const solicitarHref =
    service === 'TRADUCCION'
      ? '/solicitar?servicio=traduccion'
      : '/solicitar?servicio=apc';

  return (
    <div className="space-y-4 min-w-0">
      <MetrikKpiStrip items={kpiItems} columns={4} />

      <MetrikSectionCard
        eyebrow={
          service === 'TRADUCCION'
            ? 'BANDEJA OPERATIVA · TRADUCCIÓN Y ESTILO ENAGO'
            : 'BANDEJA OPERATIVA · SOLICITUDES DE PAGO APC'
        }
        title={
          service === 'TRADUCCION'
            ? 'Seguimiento y Respuesta a Solicitudes de Traducción'
            : 'Seguimiento y Respuesta a Solicitudes de Pago APC'
        }
        description={
          service === 'TRADUCCION'
            ? 'Revisa los manuscritos radicados por los profesores, avala la ficha técnica editorial para cotización en Proyectos o devuelve con observaciones para subsanación.'
            : 'Revisa los soportes de aceptación editorial, avala la ficha técnica del mentor para trámite en Proyectos o devuelve al investigador con observaciones.'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={refreshing}
              leftIcon={<RefreshCw aria-hidden="true" />}
              onClick={() => void loadInboxArticles(true)}
            >
              Actualizar
            </Button>
            {canRespond ? (
              <Button
                asChild
                variant="secondary"
                size="sm"
                leftIcon={<Plus aria-hidden="true" />}
              >
                <Link href={solicitarHref}>Registrar caso especial</Link>
              </Button>
            ) : null}
          </div>
        }
      >
        <div className="space-y-3.5 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            {scopeChips.length > 0 ? (
              <MetrikChipFilterBar
                items={scopeChips}
                value={scope}
                onChange={setScope}
                ariaLabel="Alcance de solicitudes asignadas"
              />
            ) : (
              <div className="text-xs text-fg-muted tabular-nums">
                Mostrando <strong className="text-fg">{scopedByUnitAndYear.length}</strong>{' '}
                solicitudes activas en el corte seleccionado.
              </div>
            )}

            <div className="w-full sm:w-72 shrink-0">
              <Select
                value={stageFilter}
                onValueChange={(v) => setStageFilter(v as InboxStageFilter)}
              >
                <SelectTrigger aria-label="Filtrar por etapa de solicitud">
                  <SelectValue placeholder="Todos los estados" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">
                    Todos los estados ({counts.total})
                  </SelectItem>
                  <SelectItem value="por_responder">
                    Por responder por Mentor ({counts.porResponder})
                  </SelectItem>
                  <SelectItem value="devueltas">
                    Devueltas al profesor ({counts.devueltas})
                  </SelectItem>
                  <SelectItem value="en_curso">
                    Avaladas · En trámite ({counts.enCurso})
                  </SelectItem>
                  <SelectItem value="finalizadas">
                    Finalizadas / Ejecutadas ({counts.finalizadas})
                  </SelectItem>
                  <SelectItem value="rechazadas">
                    Rechazadas ({counts.rechazadas})
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {loading ? (
            <MetrikLoadingState kpiCount={0} rows={5} />
          ) : (
            <MetrikDataTable
              stackOnMobile
              pageSize={15}
              resetKey={`${service}::${scope}::${stageFilter}::${selectedYears.join(',')}::${externalFacultyFilter}`}
              columns={columns}
              data={filteredRows}
              searchFn={searchRequestFn}
              searchPlaceholder="Buscar por radicado ART, profesor, cédula, grupo, título o revista..."
              searchAriaLabel="Buscar solicitudes en bandeja operativa"
              emptyTitle={
                scope === 'mine' && hasPersonalFacultyScope
                  ? 'No tienes solicitudes pendientes con este filtro en tu unidad'
                  : 'No hay solicitudes registradas para este filtro'
              }
              emptyDescription={
                scope === 'mine' && hasPersonalFacultyScope
                  ? 'Puedes cambiar a "Todas las unidades" para consultar solicitudes de otras facultades o registrar un caso especial.'
                  : 'Las solicitudes creadas por los profesores en Ventanilla de Servicios aparecerán automáticamente aquí.'
              }
            />
          )}
        </div>
      </MetrikSectionCard>

      {/* Sheet lateral / inferior de Respuesta del Mentor y Seguimiento Paso a Paso */}
      <MetrikResponsiveSheet
        open={Boolean(selectedArticle && mentorForm)}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedId(null);
            setMentorForm(null);
          }
        }}
        desktopClassName="sm:max-w-3xl"
        eyebrow={
          selectedArticle
            ? `${selectedArticle.articleCode} · ${
                service === 'TRADUCCION'
                  ? 'SOLICITUD DE TRADUCCIÓN ENAGO'
                  : 'SOLICITUD DE APOYO APC'
              }`
            : undefined
        }
        title={selectedArticle?.title || 'Detalle de Solicitud'}
        description={
          selectedArticle ? (
            <span>
              Investigador(a):{' '}
              <strong className="text-fg">{selectedArticle.authorName}</strong> (CC{' '}
              {selectedArticle.docId || '—'}) ·{' '}
              {selectedArticle.groupName || normalizeCanonicalFaculty(selectedArticle.faculty)}{' '}
              · Revista: <strong className="text-fg">{selectedArticle.journalName}</strong> (
              {selectedArticle.quartile})
            </span>
          ) : undefined
        }
        footer={
          selectedArticle ? (
            <div className="w-full flex flex-wrap items-center justify-between gap-2">
              <Button
                asChild
                variant="outline"
                size="sm"
                rightIcon={<ExternalLink aria-hidden="true" />}
              >
                <Link
                  href={`/articulos?tab=expedientes&q=${encodeURIComponent(selectedArticle.articleCode)}`}
                >
                  Ver Expediente 360° Completo
                </Link>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSelectedId(null);
                  setMentorForm(null);
                }}
              >
                Cerrar
              </Button>
            </div>
          ) : undefined
        }
      >
        {selectedArticle && mentorForm ? (
          <div className="space-y-4">
            {/* 1. Estado actual y soportes adjuntos del profesor */}
            <Card className="rounded-xl border border-border bg-surface-muted/40">
              <CardContent className="p-3.5 sm:p-4 space-y-2.5 text-xs sm:text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {service === 'TRADUCCION' ? (
                      <Badge
                        tone={
                          TRANSLATION_STATUS_LABELS[selectedArticle.translationService.status]
                            ?.tone ?? 'info'
                        }
                        size="sm"
                        dot
                      >
                        {TRANSLATION_STATUS_LABELS[selectedArticle.translationService.status]
                          ?.label ?? selectedArticle.translationService.status}
                      </Badge>
                    ) : (
                      <Badge
                        tone={
                          APC_STATUS_LABELS[selectedArticle.apcService.status]?.tone ?? 'info'
                        }
                        size="sm"
                        dot
                      >
                        {APC_STATUS_LABELS[selectedArticle.apcService.status]?.label ??
                          selectedArticle.apcService.status}
                      </Badge>
                    )}
                    {selectedArticle.similarityService?.latestPercentage != null ? (
                      <Badge
                        tone={
                          selectedArticle.similarityService.latestPercentage <= 20
                            ? 'success'
                            : 'warning'
                        }
                        size="sm"
                        className="tabular-nums"
                      >
                        Compilatio: {selectedArticle.similarityService.latestPercentage}%
                      </Badge>
                    ) : (
                      <Badge tone="neutral" size="sm">
                        Sin dictamen Compilatio previo
                      </Badge>
                    )}
                  </div>
                  <span className="font-mono text-xs text-fg-muted">
                    Gestor asignado: {selectedArticle.assignedProfessionalName}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-fg-muted pt-1">
                  <div>
                    Correo docente:{' '}
                    <strong className="text-fg break-all">
                      {selectedArticle.authorEmail || '—'}
                    </strong>
                  </div>
                  <div>
                    Facultad / Sede:{' '}
                    <strong className="text-fg">
                      {normalizeCanonicalFaculty(selectedArticle.faculty)} (
                      {selectedArticle.campus})
                    </strong>
                  </div>
                </div>

                {/* Soportes descargables */}
                <div className="flex flex-wrap items-center gap-3 pt-1.5 border-t border-border">
                  {service === 'TRADUCCION' ? (
                    <>
                      {selectedArticle.translationService.manuscriptUrl ? (
                        <a
                          href={selectedArticle.translationService.manuscriptUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
                        >
                          <FileText className="size-3.5" aria-hidden="true" />
                          <span>
                            Manuscrito del autor (
                            {selectedArticle.translationService.manuscriptName || 'Descargar'})
                          </span>
                        </a>
                      ) : (
                        <span className="text-xs text-fg-subtle">
                          Sin archivo de manuscrito adjunto aún
                        </span>
                      )}
                      {selectedArticle.translationService.translatedFileUrl ? (
                        <a
                          href={selectedArticle.translationService.translatedFileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-info hover:underline"
                        >
                          <Languages className="size-3.5" aria-hidden="true" />
                          <span>Versión traducida ENAGO</span>
                        </a>
                      ) : null}
                    </>
                  ) : (
                    <>
                      {selectedArticle.apcService.acceptanceLetterUrl ? (
                        <a
                          href={selectedArticle.apcService.acceptanceLetterUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
                        >
                          <FileText className="size-3.5" aria-hidden="true" />
                          <span>Carta de Aceptación</span>
                        </a>
                      ) : null}
                      {selectedArticle.apcService.invoiceFileUrl ? (
                        <a
                          href={selectedArticle.apcService.invoiceFileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
                        >
                          <Receipt className="size-3.5" aria-hidden="true" />
                          <span>Factura / Invoice APC</span>
                        </a>
                      ) : null}
                      {selectedArticle.apcService.pg01TransferFileUrl ? (
                        <a
                          href={selectedArticle.apcService.pg01TransferFileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
                        >
                          <Landmark className="size-3.5" aria-hidden="true" />
                          <span>Formato PG01 / Banco</span>
                        </a>
                      ) : null}
                      {selectedArticle.apcService.paymentSupportUrl ? (
                        <a
                          href={selectedArticle.apcService.paymentSupportUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-success hover:underline"
                        >
                          <CheckCircle2 className="size-3.5" aria-hidden="true" />
                          <span>Comprobante de Pago</span>
                        </a>
                      ) : null}
                      {!selectedArticle.apcService.acceptanceLetterUrl &&
                      !selectedArticle.apcService.invoiceFileUrl &&
                      !selectedArticle.apcService.pg01TransferFileUrl ? (
                        <span className="text-xs text-fg-subtle">
                          Sin soportes PDF adjuntos aún
                        </span>
                      ) : null}
                    </>
                  )}
                  {selectedArticle.similarityService?.attempts?.[
                    selectedArticle.similarityService.attempts.length - 1
                  ]?.reportPdfUrl ? (
                    <a
                      href={
                        selectedArticle.similarityService.attempts[
                          selectedArticle.similarityService.attempts.length - 1
                        ].reportPdfUrl
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-info hover:underline"
                    >
                      <FileSearch className="size-3.5" aria-hidden="true" />
                      <span>Reporte Compilatio PDF</span>
                    </a>
                  ) : null}
                </div>
              </CardContent>
            </Card>

            {/* 2. Alerta de devolución o rechazo previo si existe */}
            {selectedDiagnostics ? (
              <Alert
                tone={selectedDiagnostics.kind === 'RECHAZADO' ? 'danger' : 'warning'}
              >
                <AlertTitle>
                  {selectedDiagnostics.kind === 'RECHAZADO'
                    ? 'Solicitud rechazada'
                    : 'Solicitud devuelta al investigador para subsanar'}{' '}
                  · {selectedDiagnostics.stageLabel}
                </AlertTitle>
                <AlertDescription>
                  {canSeeMoney
                    ? selectedDiagnostics.reason
                    : scrubMonetaryMentions(selectedDiagnostics.reason)}
                </AlertDescription>
              </Alert>
            ) : null}

            {/* 3. Formulario de Respuesta y Aval del Mentor (Publicaciones / Danilo) */}
            {canRespond ? (
              <Card className="rounded-xl border border-border bg-surface">
                <CardContent className="p-4 space-y-4">
                  <div className="space-y-0.5">
                    <div className="font-mono text-[10.5px] uppercase tracking-widest text-primary font-semibold">
                      Respuesta Técnica del Mentor / Gestor Asignado
                    </div>
                    <h4 className="font-display text-sm sm:text-base font-semibold text-fg">
                      {service === 'TRADUCCION'
                        ? 'Verificar Lineamientos y Remitir a Cotización ENAGO (Proyectos)'
                        : 'Verificar Lineamientos APC y Remitir a Revisión de Proyectos'}
                    </h4>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label>Categoría Minciencias</Label>
                      <Select
                        value={
                          mentorForm.mincienciasCategory || 'Por verificar en Scienti'
                        }
                        onValueChange={(v) =>
                          setMentorForm((prev) =>
                            prev ? { ...prev, mincienciasCategory: v } : prev,
                          )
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
                          {mentorForm.mincienciasCategory &&
                          !(MINCIENCIAS_CATEGORIES as readonly string[]).includes(
                            mentorForm.mincienciasCategory,
                          ) ? (
                            <SelectItem value={mentorForm.mincienciasCategory}>
                              {mentorForm.mincienciasCategory}
                            </SelectItem>
                          ) : null}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="inbox-group-input">Grupo de Investigación</Label>
                      <Input
                        id="inbox-group-input"
                        value={mentorForm.groupNameVerified || ''}
                        onChange={(e) =>
                          setMentorForm((prev) =>
                            prev ? { ...prev, groupNameVerified: e.target.value } : prev,
                          )
                        }
                        placeholder="Grupo de investigación avalado"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="inbox-issn-input">ISSN Verificado</Label>
                      <Input
                        id="inbox-issn-input"
                        value={mentorForm.verifiedIssn || ''}
                        onChange={(e) =>
                          setMentorForm((prev) =>
                            prev ? { ...prev, verifiedIssn: e.target.value } : prev,
                          )
                        }
                        placeholder="Ej: 1872-8286"
                        className="font-mono"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="inbox-pub-input">Editorial Revista</Label>
                      <Input
                        id="inbox-pub-input"
                        value={mentorForm.verifiedPublisher || ''}
                        onChange={(e) =>
                          setMentorForm((prev) =>
                            prev ? { ...prev, verifiedPublisher: e.target.value } : prev,
                          )
                        }
                        placeholder="Ej: Elsevier, Springer, Taylor & Francis..."
                      />
                    </div>

                    <div className="space-y-1">
                      <Label>Vigencia en Scopus</Label>
                      <Select
                        value={
                          mentorForm.scopusCoverageStatus || 'Vigente Activa en Scopus'
                        }
                        onValueChange={(v) =>
                          setMentorForm((prev) =>
                            prev ? { ...prev, scopusCoverageStatus: v } : prev,
                          )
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
                          {mentorForm.scopusCoverageStatus &&
                          !(SCOPUS_COVERAGE_OPTIONS as readonly string[]).includes(
                            mentorForm.scopusCoverageStatus,
                          ) ? (
                            <SelectItem value={mentorForm.scopusCoverageStatus}>
                              {mentorForm.scopusCoverageStatus}
                            </SelectItem>
                          ) : null}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label>Cuartil Verificado</Label>
                      <Select
                        value={mentorForm.quartileScopus || 'Q1'}
                        onValueChange={(v) =>
                          setMentorForm((prev) =>
                            prev ? { ...prev, quartileScopus: v } : prev,
                          )
                        }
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
                      <Label htmlFor="inbox-sim-pct">% Similitud Compilatio</Label>
                      <Input
                        id="inbox-sim-pct"
                        type="number"
                        min={0}
                        max={100}
                        value={mentorForm.similarityPctVerified ?? ''}
                        onChange={(e) =>
                          setMentorForm((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  similarityPctVerified:
                                    e.target.value === '' ? null : Number(e.target.value),
                                }
                              : prev,
                          )
                        }
                        placeholder="Ej: 12"
                        className="tabular-nums"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label>Recomendación del Mentor</Label>
                      <Select
                        value={
                          mentorForm.mentorRecommendation ||
                          MENTOR_RECOMMENDATION_OPTIONS[0]
                        }
                        onValueChange={(v) =>
                          setMentorForm((prev) =>
                            prev ? { ...prev, mentorRecommendation: v } : prev,
                          )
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

                    {service === 'TRADUCCION' ? (
                      <>
                        <div className="space-y-1">
                          <Label>Modalidad ENAGO</Label>
                          <Select
                            value={enagoServiceType}
                            onValueChange={setEnagoServiceType}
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
                              <SelectItem value="Servicios varios">
                                Servicios varios
                              </SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="inbox-words-input">
                            N.º de Palabras del Manuscrito
                          </Label>
                          <Input
                            id="inbox-words-input"
                            type="number"
                            value={wordCountInput}
                            onChange={(e) => setWordCountInput(e.target.value)}
                            placeholder="Ej: 6400"
                            className="tabular-nums"
                          />
                        </div>
                      </>
                    ) : null}

                    <div className="sm:col-span-2 space-y-1">
                      <Label htmlFor="inbox-mentor-notes">
                        Concepto Técnico para Proyectos y Dirección
                      </Label>
                      <Textarea
                        id="inbox-mentor-notes"
                        rows={2}
                        value={mentorForm.mentorNotesForDirector || ''}
                        onChange={(e) =>
                          setMentorForm((prev) =>
                            prev
                              ? { ...prev, mentorNotesForDirector: e.target.value }
                              : prev,
                          )
                        }
                        placeholder="Observaciones editoriales verificadas sobre el manuscrito, filiación Unisimón y revista destino..."
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      leftIcon={<CheckCircle2 aria-hidden="true" />}
                      loading={busyAction}
                      onClick={async () => {
                        if (service === 'TRADUCCION') {
                          await runAction(
                            {
                              articleId: selectedArticle.id,
                              action: 'save_translation_mentor_sheet',
                              wordCount: wordCountInput,
                              serviceType: enagoServiceType,
                              mentorSheet: mentorForm,
                            },
                            'Ficha técnica avalada y remitida a Coordinación de Proyectos (Fernando)',
                          );
                        } else {
                          await runAction(
                            {
                              articleId: selectedArticle.id,
                              action: 'apc_publications_review',
                              approved: true,
                              comments:
                                (mentorForm.mentorNotesForDirector || '').trim() ||
                                'Cumple verificación editorial del mentor en Publicaciones.',
                              mentorSheet: mentorForm,
                            },
                            'Ficha APC avalada y remitida a Coordinación de Proyectos (Fernando)',
                          );
                        }
                      }}
                    >
                      Avalar Ficha y Remitir a Proyectos (Fernando)
                    </Button>
                  </div>

                  {/* Bloque de Devolución al Profesor para Subsanar o Rechazo */}
                  <div className="rounded-lg border border-warning/40 bg-warning-soft/25 p-3.5 space-y-2.5">
                    <div className="font-mono text-[10.5px] uppercase tracking-widest text-fg font-semibold">
                      ¿Falta algún soporte o ajuste del profesor? Devolver o Rechazar
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="inbox-return-reason" required>
                        Motivo u observación para el investigador (mínimo 4 caracteres)
                      </Label>
                      <Textarea
                        id="inbox-return-reason"
                        rows={2}
                        value={returnOrRejectReason}
                        onChange={(e) => setReturnOrRejectReason(e.target.value)}
                        placeholder={
                          service === 'TRADUCCION'
                            ? 'Ej: Adjuntar versión editable en Word (.docx) sin control de cambios o bajar similitud ≤ 20%...'
                            : 'Ej: Adjuntar carta oficial de aceptación de la revista o corregir filiación institucional en el PDF...'
                        }
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        leftIcon={<RotateCcw aria-hidden="true" />}
                        loading={busyAction}
                        disabled={busyAction || returnOrRejectReason.trim().length < 4}
                        onClick={async () => {
                          const reason = returnOrRejectReason.trim();
                          if (reason.length < 4) return;
                          const ok =
                            service === 'TRADUCCION'
                              ? await runAction(
                                  {
                                    articleId: selectedArticle.id,
                                    action: 'translation_publications_review',
                                    disposition: 'DEVOLVER',
                                    comments: reason,
                                  },
                                  'Solicitud devuelta al profesor para subsanación',
                                )
                              : await runAction(
                                  {
                                    articleId: selectedArticle.id,
                                    action: 'apc_publications_review',
                                    approved: false,
                                    disposition: 'DEVOLVER',
                                    comments: reason,
                                    mentorSheet: mentorForm,
                                  },
                                  'Solicitud APC devuelta al profesor para subsanación',
                                );
                          if (ok) setReturnOrRejectReason('');
                        }}
                      >
                        Devolver al profesor para subsanar
                      </Button>
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        leftIcon={<XCircle aria-hidden="true" />}
                        loading={busyAction}
                        disabled={busyAction || returnOrRejectReason.trim().length < 4}
                        onClick={async () => {
                          const reason = returnOrRejectReason.trim();
                          if (reason.length < 4) return;
                          const ok =
                            service === 'TRADUCCION'
                              ? await runAction(
                                  {
                                    articleId: selectedArticle.id,
                                    action: 'translation_publications_review',
                                    disposition: 'RECHAZAR',
                                    comments: reason,
                                  },
                                  'Solicitud de traducción rechazada motivadamente',
                                )
                              : await runAction(
                                  {
                                    articleId: selectedArticle.id,
                                    action: 'apc_publications_review',
                                    approved: false,
                                    disposition: 'RECHAZAR',
                                    comments: reason,
                                    mentorSheet: mentorForm,
                                  },
                                  'Solicitud APC rechazada por inelegibilidad',
                                );
                          if (ok) setReturnOrRejectReason('');
                        }}
                      >
                        Rechazar solicitud
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ) : null}

            {/* 4. Entrega al Autor (Post-VoBo Dirección en Traducción ENAGO) */}
            {service === 'TRADUCCION' &&
            canRespond &&
            (selectedArticle.translationService.directorDecision?.approved ||
              role === 'admin') ? (
              <Card className="rounded-xl border border-primary/35 bg-primary-soft/20">
                <CardContent className="p-4 space-y-3">
                  <h4 className="font-display text-sm font-semibold text-fg">
                    Entrega Post-VoBo: Código UNISIL y Manuscrito Traducido para el Autor
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label htmlFor="inbox-unisil-code">Código Asignación UNISIL</Label>
                      <Input
                        id="inbox-unisil-code"
                        value={unisilCodeInput}
                        onChange={(e) => setUnisilCodeInput(e.target.value)}
                        placeholder="Ej: UNISIL-420"
                        className="font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>Estado de Entrega</Label>
                      <Select
                        value={deliveryStatusInput}
                        onValueChange={setDeliveryStatusInput}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="EN_TRADUCCION_PROVEEDOR">
                            Confirmado UNISIL · En traducción ENAGO
                          </SelectItem>
                          <SelectItem value="ENTREGADA_AUTOR">
                            Entregada al investigador
                          </SelectItem>
                          <SelectItem value="FINALIZADA">Finalizada</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="sm:col-span-2 space-y-1">
                      <Label htmlFor="inbox-translated-file">
                        Cargar Manuscrito Traducido / Certificado ENAGO
                      </Label>
                      <Input
                        id="inbox-translated-file"
                        type="file"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            void handleUploadTranslatedDoc(
                              selectedArticle.articleCode,
                              f,
                            );
                          }
                        }}
                        className="cursor-pointer file:mr-2.5 file:rounded-md file:border-0 file:bg-primary-soft file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-fg"
                      />
                      {deliveredFile ? (
                        <div className="text-xs font-semibold text-primary truncate">
                          Cargado: {deliveredFile.fileName}
                        </div>
                      ) : null}
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    loading={busyAction || uploadingFile}
                    disabled={uploadingFile}
                    onClick={() => {
                      void runAction(
                        {
                          articleId: selectedArticle.id,
                          action: 'complete_or_update_translation',
                          unisilCode: unisilCodeInput,
                          status: deliveryStatusInput,
                          wordCount:
                            wordCountInput || selectedArticle.translationService.wordCount,
                          translatedFileUrl: deliveredFile?.url,
                          translatedFileName: deliveredFile?.fileName,
                        },
                        'Estado de entrega UNISIL actualizado y notificado al investigador',
                      );
                    }}
                  >
                    Guardar Entrega UNISIL
                  </Button>
                </CardContent>
              </Card>
            ) : null}

            {/* 5. Bitácora cronológica de seguimiento (sin montos para perfiles no financieros) */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                <History className="size-3.5" aria-hidden="true" />
                <span>Bitácora de Seguimiento del Trámite ({selectedArticle.auditTrail.length})</span>
              </div>
              {selectedArticle.auditTrail.length === 0 ? (
                <EmptyState
                  icon={<History aria-hidden="true" />}
                  title="Sin movimientos registrados"
                  description="Las respuestas y cambios de etapa quedarán trazados aquí."
                />
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {selectedArticle.auditTrail.map((log) => (
                    <div
                      key={log.id}
                      className={cn(
                        'rounded-lg border border-border bg-surface-muted/35 px-3 py-2 space-y-0.5',
                      )}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-fg-muted">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <strong className="text-fg">{log.actorName}</strong>
                          <Badge size="sm" tone="neutral">
                            {log.service}
                          </Badge>
                        </div>
                        <span className="font-mono tabular-nums">
                          {new Date(log.at).toLocaleString('es-CO')}
                        </span>
                      </div>
                      <div className="text-xs font-semibold text-fg">
                        {canSeeMoney ? log.action : scrubMonetaryMentions(log.action)}
                      </div>
                      {log.detail ? (
                        <div className="text-xs text-fg-muted">
                          {canSeeMoney ? log.detail : scrubMonetaryMentions(log.detail)}
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </MetrikResponsiveSheet>
    </div>
  );
}
