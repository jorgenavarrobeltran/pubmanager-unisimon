'use client';

import { useCallback, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileSpreadsheet,
  Languages,
  Layers,
  Link2Off,
  Save,
  Sparkles,
  Target,
} from 'lucide-react';
import { OFFICIAL_UNISIMON_FACULTIES } from '@/lib/unisimonFaculties';
import { logExportDownload } from '@/lib/exportAuditClient';
import { downloadStyledInstitutionalWorkbook } from '@/lib/institutionalExcelStyler';
import {
  formatVigenciaSelectionLabel,
  serializeVigenciaYears,
} from '@/lib/vigenciaMultiSelect';
import type {
  BilingualCandidateMatch,
  TranslationAuditScope,
} from '@/lib/translationBilingualMatcher';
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
  MetrikActiveFilterBar,
  MetrikChipFilterBar,
  MetrikKpiStrip,
  MetrikNativeShareButton,
  MetrikResponsiveSheet,
  MetrikSectionCard,
  MetrikSegmentedBar,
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
  type MetrikSegmentItem,
} from '@/components/ui/metrik-patterns';

/* ─── Exported Types (Aligned 100% with /api/auditoria-retorno) ──────────── */

export type TranslationReconciliationStatus =
  | 'CONCILIADO_SCOPUS'
  | 'SUGERENCIA_BILINGUE'
  | 'EN_TRANSITO'
  | 'REZAGADO_12M'
  | 'EXENTO_INSTITUCIONAL'
  | 'HISTORICO_SIN_TITULO';

export interface ConfirmedScopusMatch {
  eid: string;
  doi: string | null;
  title: string;
  journal: string;
  year: number;
  quartile: string;
  citations: number;
}

export interface TranslationAiSuggestion {
  matchedEid: string;
  confidence: number;
  reason: string;
}

export interface DimensionsAuditInfo {
  found: boolean;
  dimensionsId: string | null;
  doi: string | null;
  title: string | null;
  journalTitle: string | null;
  year: number | null;
  docType: string | null;
  citations: number;
  altmetric: number;
  fcr: number | null;
  hasUnisimonGrid: boolean;
  matchScore: number;
  matchedBy: 'doi' | 'title_author' | 'bilingual_author' | 'none';
  checkedAt: string;
}

export interface TranslationAuditItem {
  id: string;
  assignmentNumber: string;
  year: number;
  authorName: string;
  cedula: string | null;
  faculty: string;
  title: string | null;
  journal: string | null;
  quartile: string;
  service: string;
  status: string;
  wordCount: number;
  feeUSD: number;
  feeCOP: number;
  confirmedOn: string | null;
  deliveredOn: string | null;
  monthsElapsed: number;
  scope: TranslationAuditScope;
  alsoHasApc: boolean;
  apcPaidCOP: number;
  reconciliationStatus: TranslationReconciliationStatus;
  trackingStatus: string;
  confirmedScopus: ConfirmedScopusMatch | null;
  bestSuggestion: BilingualCandidateMatch | null;
  candidateMatches: BilingualCandidateMatch[];
  notes: string | null;
  reportedDoi: string | null;
  aiSuggestion: TranslationAiSuggestion | null;
  reminderCount?: number;
  lastReminderAt?: string | null;
  dimensionsAudit?: DimensionsAuditInfo | null;
}

export interface GlobalSummary {
  totalPortfolioCOP: number;
  apcExecutedCount: number;
  apcExecutedCOP: number;
  translationsTotalCount: number;
  translationsTotalUSD: number;
  translationsTotalCOP: number;
  consolidatedApcCount: number;
  consolidatedApcCOP: number;
  consolidatedApcCitations: number;
  consolidatedTranslationsCount: number;
  consolidatedTranslationsCOP: number;
  doubleInvestedCount: number;
  doubleInvestedCOP: number;
  exemptTranslationsCount: number;
  exemptTranslationsCOP: number;
  historicPreNominalTranslationsCount: number;
  historicPreNominalTranslationsCOP: number;
  recoverableTotalCOP: number;
  translationsRecoverableCount: number;
  translationsRecoverableCOP: number;
  missingAfidCount: number;
  missingAfidCOP: number;
  missingAfidCitations: number;
  recoveredVerifiedAfidCount: number;
  recoveredVerifiedAfidCOP: number;
  generalNonApcAfidCount?: number;
  generalNonApcAfidCitations?: number;
  totalInstitutionalMissingAfidCount?: number;
  totalInstitutionalMissingAfidCitations?: number;
  apcWatchlistTotalCount: number;
  apcWatchlistTotalCOP: number;
  apcWatchlistActiveCount: number;
  apcWatchlistActiveCOP: number;
  apcDiscontinuedCount: number;
  apcDiscontinuedCOP: number;
  apcNonScopusCount: number;
  apcNonScopusCOP: number;
  apcWatchlistDimensionsFoundCount?: number;
  translationsNominal2024_2026Count: number;
  translationsNominal2024_2026COP: number;
  translationsSuggestedMatchCount: number;
  translationsSuggestedMatchCOP: number;
  translationsInTransitCount: number;
  translationsInTransitCOP: number;
  translationsOverdueCount: number;
  translationsOverdueCOP: number;
  translationsDimensionsFoundCount?: number;
}

export interface TranslationsBilingualAuditTabProps {
  items: TranslationAuditItem[];
  globalSummary: GlobalSummary;
  canEdit: boolean;
  facultyFilter: string;
  onFacultyFilterChange: (fac: string) => void;
  onMutated: () => void;
  selectedYears?: readonly string[];
  onClearYears?: () => void;
}

type TranslationSegmentKey =
  | 'NOMINALES'
  | 'SUGERENCIA_BILINGUE'
  | 'EN_DIMENSIONS'
  | 'CONCILIADO_SCOPUS'
  | 'REZAGADO_12M'
  | 'EN_TRANSITO'
  | 'EXENTO_INSTITUCIONAL'
  | 'HISTORICO_SIN_TITULO'
  | 'TODOS';

type ScopeSelectValue =
  | 'AUTO'
  | 'MANUSCRITO_DOCENTE'
  | 'PROPIA_REVISTA_OJS'
  | 'DOCUMENTO_INSTITUCIONAL';

/* ─── Pure Formatting & Semantic Helpers ─────────────────────────────────── */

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

const normalizeSearch = (raw?: string | null) =>
  String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const SCOPE_LABELS: Record<TranslationAuditScope, string> = {
  MANUSCRITO_DOCENTE: 'Manuscrito Docente (Meta Scopus)',
  PROPIA_REVISTA_OJS: 'Revista Propia Unisimón OJS (Exento)',
  DOCUMENTO_INSTITUCIONAL: 'Documento / Proyecto Institucional (Exento)',
  HISTORICO_SIN_TITULO: 'Histórico Pre-Nominal 2021–2023',
};

const TRACKING_STATUS_LABELS: Record<string, string> = {
  SIN_GESTION: 'Sin gestión registrada',
  PUBLICADO_SCOPUS: 'Publicado e indexado en Scopus',
  EN_EVALUACION_PARES: 'En evaluación por pares',
  RECHAZADO_RESOMETIDO: 'Rechazado / En resometimiento',
  REQUERIDO_DOCENTE: 'Requerido soporte al docente',
  PUBLICADO_FUERA_SCOPUS: 'Publicado fuera de Scopus',
  ENGAVETADO_ABANDONADO: 'Manuscrito desistido / abandonado',
};

const SEGMENT_LABELS: Record<TranslationSegmentKey, string> = {
  NOMINALES: 'Manuscritos docentes 2024–2026',
  SUGERENCIA_BILINGUE: 'Sugerencias bilingües ES ↔ EN',
  EN_DIMENSIONS: 'Publicados en Dimensions (Pre-Scopus)',
  CONCILIADO_SCOPUS: 'Confirmados en Scopus',
  REZAGADO_12M: 'Rezagados ≥ 12 meses',
  EN_TRANSITO: 'En tránsito < 12 meses',
  EXENTO_INSTITUCIONAL: 'Exentos OJS / Institucional',
  HISTORICO_SIN_TITULO: 'Histórico 2021–2023',
  TODOS: 'Todas las órdenes',
};

function getQuartileTone(q?: string | null): MetrikBadgeTone {
  if (q === 'Q1') return 'success';
  if (q === 'Q2') return 'info';
  if (q === 'Q3') return 'warning';
  if (q === 'Q4') return 'primary';
  return 'neutral';
}

function getReconciliationBadge(item: TranslationAuditItem): {
  label: string;
  tone: MetrikBadgeTone;
  dot?: boolean;
} {
  switch (item.reconciliationStatus) {
    case 'CONCILIADO_SCOPUS':
      return { label: 'Conciliado Scopus', tone: 'success', dot: true };
    case 'SUGERENCIA_BILINGUE':
      return { label: 'Match Bilingüe Sugerido', tone: 'primary', dot: true };
    case 'EN_TRANSITO':
      return {
        label: `En tránsito (${item.monthsElapsed}m)`,
        tone: 'info',
      };
    case 'REZAGADO_12M':
      return {
        label: `Rezagado (${item.monthsElapsed}m)`,
        tone: 'danger',
        dot: true,
      };
    case 'EXENTO_INSTITUCIONAL':
      return {
        label:
          item.scope === 'PROPIA_REVISTA_OJS'
            ? 'Exento: Revista Propia OJS'
            : 'Exento: Institucional',
        tone: 'neutral',
      };
    case 'HISTORICO_SIN_TITULO':
    default:
      return { label: 'Histórico 2021–2023', tone: 'neutral' };
  }
}

function buildScopusRecordUrl(eid: string): string {
  return `https://www.scopus.com/record/display.uri?eid=${encodeURIComponent(eid)}&origin=resultslist`;
}

function buildDoiUrl(doi: string): string {
  const clean = doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').trim();
  return `https://doi.org/${clean}`;
}

function buildTranslationShareText(item: TranslationAuditItem): string {
  const st = getReconciliationBadge(item).label;
  return [
    `Auditoría Traducción ENAGO — ${item.assignmentNumber} (${item.year})`,
    `Investigador(a): ${item.authorName} (${item.faculty})`,
    `Título radicado: ${item.title || SCOPE_LABELS[item.scope]}`,
    `Inversión: ${formatCOP(item.feeCOP)} (US$ ${formatUSD(item.feeUSD)} · ${formatInt(item.wordCount)} palabras)`,
    `Estado auditoría: ${st}`,
    item.confirmedScopus
      ? `Scopus confirmado: ${item.confirmedScopus.title} — ${item.confirmedScopus.journal} (${item.confirmedScopus.eid})`
      : item.bestSuggestion
        ? `Sugerencia ES↔EN (${item.bestSuggestion.score}%): ${item.bestSuggestion.title} (${item.bestSuggestion.eid})`
        : '',
  ]
    .filter(Boolean)
    .join('\n');
}

/* ─── Component ──────────────────────────────────────────────────────────── */

export default function TranslationsBilingualAuditTab({
  items,
  globalSummary,
  canEdit,
  facultyFilter,
  onFacultyFilterChange,
  onMutated,
  selectedYears,
  onClearYears,
}: TranslationsBilingualAuditTabProps) {
  const [segment, setSegment] = useState<TranslationSegmentKey>('NOMINALES');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  // Action loading states
  const [confirmingOrderId, setConfirmingOrderId] = useState<string | null>(null);
  const [unlinkingOrderId, setUnlinkingOrderId] = useState<string | null>(null);
  const [remindingOrderId, setRemindingOrderId] = useState<string | null>(null);
  const [savingCase, setSavingCase] = useState(false);
  const [runningAiMatch, setRunningAiMatch] = useState(false);
  const [syncingDimensions, setSyncingDimensions] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);

  // Sheet form state (populated directly inside event handler — zero cascading effects)
  const [draftScope, setDraftScope] = useState<ScopeSelectValue>('AUTO');
  const [scopeTouched, setScopeTouched] = useState(false);
  const [draftTracking, setDraftTracking] = useState<string>('SIN_GESTION');
  const [draftReportedDoi, setDraftReportedDoi] = useState<string>('');
  const [draftNotes, setDraftNotes] = useState<string>('');

  const normalizedFaculty = facultyFilter && facultyFilter !== 'ALL' ? facultyFilter : 'all';

  // Single-pass aggregation scoped by facultyFilter
  const scopedStats = useMemo(() => {
    const scoped: TranslationAuditItem[] = [];
    let nominalCount = 0;
    let nominalCOP = 0;
    let suggestedCount = 0;
    let suggestedCOP = 0;
    let confirmedCount = 0;
    let confirmedCOP = 0;
    let overdueCount = 0;
    let overdueCOP = 0;
    let transitCount = 0;
    let transitCOP = 0;
    let dimensionsCount = 0;
    let dimensionsCOP = 0;
    let exemptCount = 0;
    let exemptCOP = 0;
    let historicCount = 0;
    let historicCOP = 0;
    let hasUnassignedFaculty = false;

    for (const item of items) {
      if (item.faculty === 'Sin facultad asignada') {
        hasUnassignedFaculty = true;
      }
      if (normalizedFaculty !== 'all' && item.faculty !== normalizedFaculty) {
        continue;
      }
      scoped.push(item);

      if (item.reconciliationStatus === 'EXENTO_INSTITUCIONAL') {
        exemptCount += 1;
        exemptCOP += item.feeCOP;
        continue;
      }
      if (item.reconciliationStatus === 'HISTORICO_SIN_TITULO') {
        historicCount += 1;
        historicCOP += item.feeCOP;
        continue;
      }

      nominalCount += 1;
      nominalCOP += item.feeCOP;

      if (item.reconciliationStatus === 'CONCILIADO_SCOPUS') {
        confirmedCount += 1;
        confirmedCOP += item.feeCOP;
      } else {
        if (item.dimensionsAudit?.found) {
          dimensionsCount += 1;
          dimensionsCOP += item.feeCOP;
        }
        if (item.reconciliationStatus === 'SUGERENCIA_BILINGUE') {
          suggestedCount += 1;
          suggestedCOP += item.feeCOP;
        } else if (item.reconciliationStatus === 'REZAGADO_12M') {
          overdueCount += 1;
          overdueCOP += item.feeCOP;
        } else {
          transitCount += 1;
          transitCOP += item.feeCOP;
        }
      }
    }

    const hasYearFilter = Boolean(selectedYears && selectedYears.length > 0);
    const useGlobal = normalizedFaculty === 'all' && !hasYearFilter;
    return {
      scopedItems: scoped,
      hasUnassignedFaculty,
      totalCount: useGlobal ? globalSummary.translationsTotalCount : scoped.length,
      nominalCount: useGlobal
        ? globalSummary.translationsNominal2024_2026Count
        : nominalCount,
      nominalCOP: useGlobal
        ? globalSummary.translationsNominal2024_2026COP
        : nominalCOP,
      suggestedCount: useGlobal
        ? globalSummary.translationsSuggestedMatchCount
        : suggestedCount,
      suggestedCOP: useGlobal
        ? globalSummary.translationsSuggestedMatchCOP
        : suggestedCOP,
      confirmedCount: useGlobal
        ? globalSummary.consolidatedTranslationsCount
        : confirmedCount,
      confirmedCOP: useGlobal
        ? globalSummary.consolidatedTranslationsCOP
        : confirmedCOP,
      overdueCount: useGlobal
        ? globalSummary.translationsOverdueCount
        : overdueCount,
      overdueCOP: useGlobal
        ? globalSummary.translationsOverdueCOP
        : overdueCOP,
      transitCount: useGlobal
        ? globalSummary.translationsInTransitCount
        : transitCount,
      transitCOP: useGlobal
        ? globalSummary.translationsInTransitCOP
        : transitCOP,
      dimensionsCount,
      dimensionsCOP,
      exemptCount: useGlobal
        ? globalSummary.exemptTranslationsCount
        : exemptCount,
      exemptCOP: useGlobal ? globalSummary.exemptTranslationsCOP : exemptCOP,
      historicCount: useGlobal
        ? globalSummary.historicPreNominalTranslationsCount
        : historicCount,
      historicCOP: useGlobal
        ? globalSummary.historicPreNominalTranslationsCOP
        : historicCOP,
    };
  }, [items, normalizedFaculty, globalSummary, selectedYears]);

  const effectiveSegment: TranslationSegmentKey =
    segment === 'NOMINALES' &&
    Boolean(selectedYears && selectedYears.length > 0) &&
    scopedStats.nominalCount === 0 &&
    scopedStats.totalCount > 0
      ? 'TODOS'
      : segment;

  const filteredItems = useMemo(() => {
    const base = scopedStats.scopedItems;
    if (effectiveSegment === 'TODOS') return base;
    if (effectiveSegment === 'NOMINALES') {
      return base.filter(
        (x) =>
          x.reconciliationStatus !== 'EXENTO_INSTITUCIONAL' &&
          x.reconciliationStatus !== 'HISTORICO_SIN_TITULO',
      );
    }
    if (effectiveSegment === 'EN_DIMENSIONS') {
      return base.filter(
        (x) =>
          Boolean(x.dimensionsAudit?.found) &&
          x.reconciliationStatus !== 'CONCILIADO_SCOPUS',
      );
    }
    return base.filter((x) => x.reconciliationStatus === effectiveSegment);
  }, [scopedStats.scopedItems, effectiveSegment]);

  const selectedOrder = useMemo(
    () => (selectedOrderId ? items.find((x) => x.id === selectedOrderId) ?? null : null),
    [items, selectedOrderId],
  );

  const openOrderSheet = useCallback((item: TranslationAuditItem) => {
    setSelectedOrderId(item.id);
    setDraftScope('AUTO');
    setScopeTouched(false);
    setDraftTracking(item.trackingStatus || 'SIN_GESTION');
    setDraftReportedDoi(item.reportedDoi || '');
    setDraftNotes(item.notes || '');
  }, []);

  /* ─── Mutations against POST /api/auditoria-retorno ───────────────────── */

  const handleConfirmMatch = useCallback(
    async (orderId: string, scopusEid: string, assignmentLabel?: string) => {
      try {
        setConfirmingOrderId(orderId);
        const res = await fetch('/api/auditoria-retorno', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'confirm_translation_scopus_match',
            orderId,
            scopusEid,
          }),
        });
        const json = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
        };
        if (!res.ok || !json.ok) {
          throw new Error(json.error || 'No fue posible confirmar el vínculo en Scopus.');
        }
        toast.success(
          `Vínculo bilingüe confirmado en Scopus${assignmentLabel ? ` (${assignmentLabel})` : ''}.`,
        );
        onMutated();
      } catch (err: unknown) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Error confirmando la conciliación con Scopus.';
        toast.error(msg);
      } finally {
        setConfirmingOrderId(null);
      }
    },
    [onMutated],
  );

  const handleUnlinkMatch = useCallback(
    async (orderId: string) => {
      try {
        setUnlinkingOrderId(orderId);
        const res = await fetch('/api/auditoria-retorno', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'unlink_translation_scopus_match',
            orderId,
          }),
        });
        const json = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
        };
        if (!res.ok || !json.ok) {
          throw new Error(json.error || 'No fue posible desvincular la publicación Scopus.');
        }
        setDraftTracking('SIN_GESTION');
        toast.success('Publicación Scopus desvinculada de esta orden ENAGO.');
        onMutated();
      } catch (err: unknown) {
        const msg =
          err instanceof Error ? err.message : 'Error al desvincular la orden.';
        toast.error(msg);
      } finally {
        setUnlinkingOrderId(null);
      }
    },
    [onMutated],
  );

  const handleSaveAuditCase = useCallback(async () => {
    if (!selectedOrder) return;
    try {
      setSavingCase(true);
      const payload: Record<string, unknown> = {
        action: 'update_translation_audit_case',
        orderId: selectedOrder.id,
        trackingStatus: draftTracking,
        reportedDoi: draftReportedDoi.trim(),
        notes: draftNotes.trim(),
      };
      if (scopeTouched) {
        payload.scopeOverride = draftScope === 'AUTO' ? '' : draftScope;
      }

      const res = await fetch('/api/auditoria-retorno', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        throw new Error(json.error || 'No fue posible guardar el seguimiento de la orden.');
      }
      toast.success(`Seguimiento guardado para ${selectedOrder.assignmentNumber}.`);
      setScopeTouched(false);
      onMutated();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Error guardando la trazabilidad de la traducción.';
      toast.error(msg);
    } finally {
      setSavingCase(false);
    }
  }, [
    selectedOrder,
    draftTracking,
    draftReportedDoi,
    draftNotes,
    scopeTouched,
    draftScope,
    onMutated,
  ]);

  const handleRunAiMatch = useCallback(async () => {
    try {
      setRunningAiMatch(true);
      const res = await fetch('/api/auditoria-retorno', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'ai_match_translations' }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        evaluatedCount?: number;
        matchedCount?: number;
        message?: string;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        throw new Error(
          json.error || 'No se pudo completar el análisis semántico bilingüe.',
        );
      }
      const matched = Number(json.matchedCount || 0);
      const evaluated = Number(json.evaluatedCount || 0);
      if (evaluated === 0 && json.message) {
        toast.info(json.message);
      } else {
        toast.success(
          `IA Bilingüe completada: ${matched} coincidencia${matched === 1 ? '' : 's'} detectada${matched === 1 ? '' : 's'} sobre ${evaluated} manuscrito${evaluated === 1 ? '' : 's'} evaluado${evaluated === 1 ? '' : 's'}.`,
        );
      }
      if (matched > 0) {
        setSegment('SUGERENCIA_BILINGUE');
      }
      onMutated();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Error ejecutando el análisis semántico con IA Bilingüe.';
      toast.error(msg);
    } finally {
      setRunningAiMatch(false);
    }
  }, [onMutated]);

  const handleSyncDimensionsEnago = useCallback(async () => {
    try {
      setSyncingDimensions(true);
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
      const transFound = Number(json.result?.translationsMatchedInDimensions || 0);
      const apcFound = Number(json.result?.apcMatchedInDimensions || 0);
      toast.success(
        `Dimensions AI: ${transFound} manuscrito${transFound === 1 ? '' : 's'} ENAGO y ${apcFound} artículo${apcFound === 1 ? '' : 's'} APC detectados con DOI publicado.`,
      );
      if (transFound > 0) {
        setSegment('EN_DIMENSIONS');
      }
      onMutated();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Error consultando Dimensions AI.';
      toast.error(msg);
    } finally {
      setSyncingDimensions(false);
    }
  }, [onMutated]);

  const handleSendReminder = useCallback(
    async (item: TranslationAuditItem) => {
      try {
        setRemindingOrderId(item.id);
        const res = await fetch('/api/auditoria-retorno', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'send_return_reminder',
            kind: 'traduccion',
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
            json.error || 'No fue posible enviar el recordatorio al docente.',
          );
        }
        const count = Number(json.reminderCount || 1);
        const msg =
          json.emailStatus === 'sent'
            ? `Recordatorio #${count} enviado a campana SIGED y correo institucional (${item.assignmentNumber}).`
            : `Recordatorio #${count} registrado en campana SIGED (${item.assignmentNumber}).`;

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
        onMutated();
      } catch (err: unknown) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Error enviando recordatorio institucional.';
        toast.error(msg);
      } finally {
        setRemindingOrderId(null);
      }
    },
    [onMutated],
  );

  const handleExportExcel = useCallback(async () => {
    try {
      setExportingExcel(true);
      const XLSX = await import('xlsx');
      const rows = filteredItems.map((item) => ({
        Orden_ENAGO: item.assignmentNumber,
        Anio: item.year,
        Investigador: item.authorName,
        Cedula: item.cedula || '',
        Facultad: item.faculty,
        Alcance: SCOPE_LABELS[item.scope] || item.scope,
        Estado_Auditoria: getReconciliationBadge(item).label,
        Seguimiento_Editorial:
          TRACKING_STATUS_LABELS[item.trackingStatus] || item.trackingStatus,
        Servicio_ENAGO: item.service,
        Palabras: item.wordCount,
        Monto_USD: item.feeUSD,
        Monto_COP: item.feeCOP,
        Doble_Inversion_APC: item.alsoHasApc ? 'SÍ' : 'NO',
        APC_Vinculado_COP: item.apcPaidCOP || 0,
        Meses_Transcurridos: item.monthsElapsed,
        Titulo_Radicado_ENAGO: item.title || '',
        Revista_Destino_ENAGO: item.journal || '',
        Scopus_Confirmado_EID: item.confirmedScopus?.eid || '',
        Scopus_Confirmado_Titulo_EN: item.confirmedScopus?.title || '',
        Scopus_Confirmado_Revista: item.confirmedScopus?.journal || '',
        Scopus_Confirmado_Cuartil: item.confirmedScopus?.quartile || '',
        Sugerencia_Bilingue_Score_Pct: item.bestSuggestion?.score ?? '',
        Sugerencia_Bilingue_EID: item.bestSuggestion?.eid || '',
        Sugerencia_Bilingue_Titulo_EN: item.bestSuggestion?.title || '',
        DOI_Reportado: item.reportedDoi || '',
        Notas_Auditoria: item.notes || '',
      }));

      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, 'Traducciones_Enago');
      const stamp = new Date().toISOString().slice(0, 10);
      const fileName = `Auditoria_Traducciones_ENAGO_${stamp}.xlsx`;
      await downloadStyledInstitutionalWorkbook(wb, fileName, {
        reportTitle: 'Auditoría y Conciliación Bilingüe de Traducciones ENAGO',
        subtitle: `${SEGMENT_LABELS[effectiveSegment]} · Facultad: ${normalizedFaculty === 'all' ? 'Todas las facultades' : normalizedFaculty}`,
        includeBanner: true,
      });
      logExportDownload({
        moduleKey: 'auditoria-retorno',
        fileName,
        rowCount: rows.length,
        exportFormat: 'xlsx',
        filterSummary: `segmento=${effectiveSegment}; facultad=${normalizedFaculty}`,
      });
      toast.success(`Exportadas ${rows.length} órdenes de traducción a Excel.`);
    } catch {
      toast.error('No fue posible generar el archivo Excel de Traducciones.');
    } finally {
      setExportingExcel(false);
    }
  }, [filteredItems, effectiveSegment, normalizedFaculty]);

  /* ─── KPIs, Segments & Chip Bar ────────────────────────────────────────── */

  const kpiItems = useMemo<MetrikKpiItem[]>(
    () => [
      {
        id: 'nominales',
        label: 'Manuscritos Docentes 2024–2026',
        value: formatCOP(scopedStats.nominalCOP),
        badge: {
          text: `${formatInt(scopedStats.nominalCount)} órd.`,
          tone: 'info',
        },
        hint: `${formatInt(scopedStats.nominalCount)} órdenes · Universo auditable principal`,
        icon: <Layers aria-hidden="true" />,
        active: effectiveSegment === 'NOMINALES',
        onClick: () => setSegment('NOMINALES'),
      },
      {
        id: 'sugerencias',
        label: 'Sugerencias Bilingües ES ↔ EN',
        value: formatCOP(scopedStats.suggestedCOP),
        badge: {
          text: `${formatInt(scopedStats.suggestedCount)} casos`,
          tone: 'primary',
        },
        hint: `${formatInt(scopedStats.suggestedCount)} victorias rápidas para confirmar en 1 clic`,
        icon: <Languages aria-hidden="true" />,
        active: effectiveSegment === 'SUGERENCIA_BILINGUE',
        onClick: () => setSegment('SUGERENCIA_BILINGUE'),
      },
      {
        id: 'dimensions',
        label: 'En Dimensions (Pre-Scopus)',
        value: formatCOP(scopedStats.dimensionsCOP),
        badge: {
          text: `${formatInt(scopedStats.dimensionsCount)} con DOI`,
          tone: 'info',
        },
        hint: 'Publicados con DOI en Dimensions antes de ingresar a Scopus',
        icon: <Target aria-hidden="true" />,
        active: effectiveSegment === 'EN_DIMENSIONS',
        onClick: () => setSegment('EN_DIMENSIONS'),
      },
      {
        id: 'conciliados',
        label: 'Conciliados en Scopus',
        value: formatCOP(scopedStats.confirmedCOP),
        badge: {
          text: `${formatInt(scopedStats.confirmedCount)} casos`,
          tone: 'success',
        },
        hint: `${formatInt(scopedStats.confirmedCount)} manuscritos confirmados con retorno Scopus`,
        icon: <CheckCircle2 aria-hidden="true" />,
        active: effectiveSegment === 'CONCILIADO_SCOPUS',
        onClick: () => setSegment('CONCILIADO_SCOPUS'),
      },
      {
        id: 'rezagados',
        label: 'Rezagados ≥ 12 meses',
        value: formatCOP(scopedStats.overdueCOP),
        badge: {
          text: `${formatInt(scopedStats.overdueCount)} casos`,
          tone: 'danger',
        },
        hint: `${formatInt(scopedStats.overdueCount)} órdenes sin evidencia de indexación Scopus`,
        icon: <Clock aria-hidden="true" />,
        active: effectiveSegment === 'REZAGADO_12M',
        onClick: () => setSegment('REZAGADO_12M'),
      },
    ],
    [scopedStats, effectiveSegment],
  );

  const nominalBarSegments = useMemo<MetrikSegmentItem[]>(
    () => [
      {
        id: 'conciliado',
        label: 'Conciliados en Scopus',
        value: scopedStats.confirmedCOP,
        tone: 'success',
        detail: `${scopedStats.confirmedCount} (${formatCompactCOP(scopedStats.confirmedCOP)})`,
      },
      {
        id: 'sugerencia',
        label: 'Sugerencia Bilingüe ES↔EN',
        value: scopedStats.suggestedCOP,
        tone: 'primary',
        detail: `${scopedStats.suggestedCount} (${formatCompactCOP(scopedStats.suggestedCOP)})`,
      },
      {
        id: 'transito',
        label: 'En tránsito < 12m',
        value: scopedStats.transitCOP,
        tone: 'info',
        detail: `${scopedStats.transitCount} (${formatCompactCOP(scopedStats.transitCOP)})`,
      },
      {
        id: 'rezagado',
        label: 'Rezagados ≥ 12m',
        value: scopedStats.overdueCOP,
        tone: 'danger',
        detail: `${scopedStats.overdueCount} (${formatCompactCOP(scopedStats.overdueCOP)})`,
      },
    ],
    [scopedStats],
  );

  const chipItems = useMemo<MetrikChipFilterItem<TranslationSegmentKey>[]>(
    () => [
      {
        value: 'NOMINALES',
        label: 'Manuscritos 2024–2026',
        count: scopedStats.nominalCount,
      },
      {
        value: 'SUGERENCIA_BILINGUE',
        label: 'Coincidencias ES ↔ EN',
        count: scopedStats.suggestedCount,
      },
      {
        value: 'EN_DIMENSIONS',
        label: 'En Dimensions (Pre-Scopus)',
        count: scopedStats.dimensionsCount,
      },
      {
        value: 'CONCILIADO_SCOPUS',
        label: 'Confirmados Scopus',
        count: scopedStats.confirmedCount,
      },
      {
        value: 'REZAGADO_12M',
        label: 'Rezagados ≥ 12m',
        count: scopedStats.overdueCount,
      },
      {
        value: 'EN_TRANSITO',
        label: 'En tránsito < 12m',
        count: scopedStats.transitCount,
      },
      {
        value: 'EXENTO_INSTITUCIONAL',
        label: 'Exentos (OJS + Inst.)',
        count: scopedStats.exemptCount,
      },
      {
        value: 'HISTORICO_SIN_TITULO',
        label: 'Histórico 2021–2023',
        count: scopedStats.historicCount,
      },
      {
        value: 'TODOS',
        label: 'Todas las órdenes',
        count: scopedStats.totalCount,
      },
    ],
    [scopedStats],
  );

  /* ─── Table Columns (Metri-K Mandatory Contract) ───────────────────────── */

  const searchOrderFn = useCallback(
    (row: TranslationAuditItem, q: string) => {
      const haystack = normalizeSearch(
        [
          row.assignmentNumber,
          row.authorName,
          row.cedula,
          row.faculty,
          row.title,
          row.journal,
          row.confirmedScopus?.title,
          row.confirmedScopus?.journal,
          row.confirmedScopus?.eid,
          row.confirmedScopus?.doi,
          row.bestSuggestion?.title,
          row.bestSuggestion?.journal,
          row.bestSuggestion?.eid,
          row.dimensionsAudit?.title,
          row.dimensionsAudit?.journalTitle,
          row.dimensionsAudit?.doi,
          row.reportedDoi,
        ]
          .filter(Boolean)
          .join(' '),
      );
      const tokens = normalizeSearch(q).split(' ').filter(Boolean);
      return tokens.every((tok) => haystack.includes(tok));
    },
    [],
  );

  const columns = useMemo<ColumnDef<TranslationAuditItem>[]>(
    () => [
      {
        id: 'orden',
        header: 'Orden ENAGO',
        accessorFn: (r) => r.assignmentNumber,
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div className="min-w-0 space-y-1">
              <div className="font-mono text-xs font-semibold text-fg">
                {item.assignmentNumber}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-fg-muted tabular-nums">
                <span className="font-mono">{item.year}</span>
                {item.wordCount > 0 ? (
                  <span>· {formatInt(item.wordCount)} pal.</span>
                ) : null}
              </div>
              {item.alsoHasApc ? (
                <div>
                  <Badge tone="accent" size="sm">
                    Doble inversión: +APC
                  </Badge>
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'investigador',
        header: 'Investigador y Facultad',
        accessorFn: (r) => r.authorName,
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div className="min-w-0 space-y-0.5">
              <div className="text-sm font-semibold text-fg break-words">
                {item.authorName}
              </div>
              <div className="text-xs text-fg-muted break-words">{item.faculty}</div>
              {item.cedula ? (
                <div className="font-mono text-[11px] text-fg-subtle tabular-nums">
                  CC {item.cedula}
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'manuscrito',
        header: 'Título Radicado vs Hallazgo Scopus',
        accessorFn: (r) =>
          r.title ||
          r.confirmedScopus?.title ||
          r.bestSuggestion?.title ||
          SCOPE_LABELS[r.scope],
        cell: ({ row }) => {
          const item = row.original;
          const sug = item.bestSuggestion;
          return (
            <div className="min-w-0 max-w-xl space-y-1.5">
              {item.title ? (
                <div className="text-xs sm:text-sm font-medium text-fg leading-snug break-words">
                  {item.title}
                </div>
              ) : (
                <div className="text-xs italic text-fg-muted">
                  {item.scope === 'HISTORICO_SIN_TITULO'
                    ? 'Factura ENAGO pre-nominal (2021–2023) sin título registrado'
                    : SCOPE_LABELS[item.scope]}
                </div>
              )}

              {item.journal ? (
                <div className="text-[11px] text-fg-muted break-words">
                  Destino inicial: <span className="font-medium">{item.journal}</span>
                  {item.quartile && item.quartile !== 'S/C' ? ` (${item.quartile})` : ''}
                </div>
              ) : null}

              {item.confirmedScopus ? (
                <div className="rounded-lg border border-success/35 bg-success-soft/45 px-2.5 py-2 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone="success" size="sm">
                      Publicado en Scopus · {item.confirmedScopus.quartile}
                    </Badge>
                    <span className="font-mono text-[10.5px] text-fg-muted tabular-nums">
                      {item.confirmedScopus.eid}
                    </span>
                    {item.confirmedScopus.citations > 0 ? (
                      <span className="font-mono text-[10.5px] text-fg-subtle tabular-nums">
                        · {item.confirmedScopus.citations} citas
                      </span>
                    ) : null}
                  </div>
                  <div className="text-xs font-semibold text-fg leading-snug break-words">
                    {item.confirmedScopus.title}
                  </div>
                  <div className="text-[11px] text-fg-muted break-words tabular-nums">
                    {item.confirmedScopus.journal} ({item.confirmedScopus.year})
                  </div>
                </div>
              ) : sug ? (
                <div className="rounded-lg border border-primary/35 bg-primary-soft/35 px-2.5 py-2 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5 tabular-nums">
                    <Badge
                      tone={sug.confidenceTier === 'ALTA' ? 'primary' : 'info'}
                      size="sm"
                    >
                      {`Match ES↔EN ${sug.score}% · ${sug.confidenceTier}`}
                    </Badge>
                    {sug.aiConfirmed ? (
                      <Badge tone="accent" size="sm">
                        IA Bilingüe
                      </Badge>
                    ) : null}
                  </div>
                  <div className="text-xs font-semibold text-fg leading-snug break-words">
                    {sug.title}
                  </div>
                  <div className="text-[11px] text-fg-muted break-words tabular-nums">
                    {sug.journal} ({sug.year} · {sug.quartile})
                  </div>
                  {sug.matchedSignals.length > 0 ? (
                    <div className="font-mono text-[10.5px] text-fg-subtle break-words">
                      Señales: {sug.matchedSignals.slice(0, 4).join(' · ')}
                    </div>
                  ) : null}
                </div>
              ) : item.dimensionsAudit?.found ? (
                <div className="rounded-lg border border-info/35 bg-info-soft/35 px-2.5 py-2 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5 tabular-nums">
                    <Badge tone="info" size="sm">
                      {`Publicado en Dimensions (Pre-Scopus) · ${item.dimensionsAudit.matchScore}%`}
                    </Badge>
                    {item.dimensionsAudit.citations > 0 ? (
                      <Badge tone="neutral" size="sm" className="font-mono">
                        {`${item.dimensionsAudit.citations} citas`}
                      </Badge>
                    ) : null}
                    {item.dimensionsAudit.altmetric > 0 ? (
                      <Badge tone="accent" size="sm" className="font-mono">
                        {`Altmetric ${item.dimensionsAudit.altmetric}`}
                      </Badge>
                    ) : null}
                  </div>
                  <div className="text-xs font-semibold text-fg leading-snug break-words">
                    {item.dimensionsAudit.title}
                  </div>
                  <div className="text-[11px] text-fg-muted break-words tabular-nums">
                    {item.dimensionsAudit.journalTitle || 'Revista indexada en Dimensions'}
                    {item.dimensionsAudit.year ? ` (${item.dimensionsAudit.year})` : ''}
                  </div>
                  {item.dimensionsAudit.doi ? (
                    <a
                      href={buildDoiUrl(item.dimensionsAudit.doi)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-[10.5px] text-info hover:underline break-all"
                    >
                      <span>DOI: {item.dimensionsAudit.doi}</span>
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
        id: 'inversion',
        header: 'Inversión',
        accessorFn: (r) => r.feeCOP,
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div className="text-right tabular-nums space-y-0.5">
              <div className="font-mono text-xs sm:text-sm font-semibold text-fg">
                {formatCOP(item.feeCOP)}
              </div>
              <div className="font-mono text-[11px] text-fg-muted">
                US$ {formatUSD(item.feeUSD)}
              </div>
              {item.alsoHasApc && item.apcPaidCOP > 0 ? (
                <div className="font-mono text-[10.5px] text-info">
                  + {formatCompactCOP(item.apcPaidCOP)} APC
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'estado',
        header: 'Estado Auditoría',
        accessorFn: (r) => r.reconciliationStatus,
        cell: ({ row }) => {
          const item = row.original;
          const meta = getReconciliationBadge(item);
          const showTracking =
            Boolean(item.trackingStatus) &&
            item.trackingStatus !== 'SIN_GESTION' &&
            item.trackingStatus !== 'PUBLICADO_SCOPUS';
          return (
            <div className="min-w-0 space-y-1 tabular-nums">
              <Badge tone={meta.tone} size="sm" dot={meta.dot}>
                {meta.label}
              </Badge>
              {showTracking ? (
                <div className="text-[11px] font-medium text-fg-muted">
                  {TRACKING_STATUS_LABELS[item.trackingStatus] || item.trackingStatus}
                </div>
              ) : null}
              {item.reportedDoi ? (
                <div className="font-mono text-[10.5px] text-info break-all">
                  DOI: {item.reportedDoi}
                </div>
              ) : null}
              {(item.reminderCount ?? 0) > 0 && item.lastReminderAt ? (
                <div className="font-mono text-[10.5px] text-fg-subtle tabular-nums">
                  Últ. recordatorio: {String(item.lastReminderAt).slice(0, 10)}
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
          const canQuickConfirm =
            canEdit &&
            item.reconciliationStatus === 'SUGERENCIA_BILINGUE' &&
            Boolean(item.bestSuggestion);
          const canRemind =
            canEdit &&
            item.reconciliationStatus !== 'CONCILIADO_SCOPUS' &&
            item.reconciliationStatus !== 'EXENTO_INSTITUCIONAL';

          return (
            <div
              data-stack-full="true"
              className="w-full flex flex-wrap items-center justify-end gap-1.5"
            >
              {canQuickConfirm && item.bestSuggestion ? (
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  leftIcon={<CheckCircle2 aria-hidden="true" />}
                  loading={confirmingOrderId === item.id}
                  onClick={() =>
                    void handleConfirmMatch(
                      item.id,
                      item.bestSuggestion!.eid,
                      item.assignmentNumber,
                    )
                  }
                >
                  Confirmar vínculo
                </Button>
              ) : null}
              {canRemind ? (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  leftIcon={<Bell aria-hidden="true" />}
                  loading={remindingOrderId === item.id}
                  onClick={() => void handleSendReminder(item)}
                  className="tabular-nums"
                >
                  {(item.reminderCount ?? 0) > 0
                    ? `Recordado (${item.reminderCount})`
                    : 'Recordar'}
                </Button>
              ) : null}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => openOrderSheet(item)}
              >
                Gestionar
              </Button>
            </div>
          );
        },
      },
    ],
    [
      canEdit,
      confirmingOrderId,
      remindingOrderId,
      handleConfirmMatch,
      handleSendReminder,
      openOrderSheet,
    ],
  );

  const hasActiveVigencia = Boolean(selectedYears && selectedYears.length > 0);
  const vigenciaResetToken = serializeVigenciaYears(selectedYears ?? [], 'ALL');
  const hasCustomFilter =
    normalizedFaculty !== 'all' ||
    effectiveSegment !== 'NOMINALES' ||
    hasActiveVigencia;

  const resetFilters = useCallback(() => {
    setSegment('NOMINALES');
    if (normalizedFaculty !== 'all') {
      onFacultyFilterChange('all');
    }
    if (hasActiveVigencia && onClearYears) {
      onClearYears();
    }
  }, [normalizedFaculty, onFacultyFilterChange, hasActiveVigencia, onClearYears]);

  return (
    <div className="w-full max-w-full min-w-0 space-y-4">
      {/* 1. Tira de 5 KPIs interactivos + Barra proporcional nominal */}
      <MetrikKpiStrip columns={5} items={kpiItems} />

      {scopedStats.nominalCOP > 0 ? (
        <Card className="w-full max-w-full min-w-0 rounded-xl bg-surface shadow-xs">
          <CardContent className="px-4 py-3.5 sm:px-5 sm:py-4 space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="font-mono text-[10.5px] uppercase tracking-widest text-fg-subtle">
                  TRAZABILIDAD DE MANUSCRITOS DOCENTES 2024–2026
                </span>
                <Badge tone="neutral" size="sm" className="tabular-nums">
                  {formatCOP(scopedStats.nominalCOP)}
                </Badge>
              </div>
              <span className="text-xs text-fg-muted tabular-nums">
                Exentos OJS/Inst.: {formatCompactCOP(scopedStats.exemptCOP)} · Histórico
                2021–2023: {formatCompactCOP(scopedStats.historicCOP)}
              </span>
            </div>
            <MetrikSegmentedBar
              segments={nominalBarSegments}
              ariaLabel="Distribución de retorno Scopus sobre manuscritos traducidos 2024–2026"
            />
          </CardContent>
        </Card>
      ) : null}

      {/* 2. Chips de segmento + Barra de acciones secundaria */}
      <MetrikSectionCard
        eyebrow="CONCILIACIÓN BILINGÜE ESPAÑOL ↔ INGLÉS"
        title="Órdenes de Traducción y Estilo ENAGO (UNISIL-*)"
        description="Cruce léxico-académico, rescate en resumen/palabras clave y verificación asistida por IA contra el catálogo Scopus del investigador."
        actions={
          <>
            <div className="w-full sm:w-64 min-w-0">
              <Label htmlFor="trans-faculty-filter" className="sr-only">
                Filtrar traducciones por facultad
              </Label>
              <Select
                value={normalizedFaculty}
                onValueChange={(val) => onFacultyFilterChange(val)}
              >
                <SelectTrigger id="trans-faculty-filter" className="w-full">
                  <SelectValue placeholder="Todas las facultades" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas las facultades</SelectItem>
                  {OFFICIAL_UNISIMON_FACULTIES.map((fac) => (
                    <SelectItem key={fac} value={fac}>
                      {fac}
                    </SelectItem>
                  ))}
                  {scopedStats.hasUnassignedFaculty ? (
                    <SelectItem value="Sin facultad asignada">
                      Sin facultad asignada
                    </SelectItem>
                  ) : null}
                </SelectContent>
              </Select>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={exportingExcel}
              leftIcon={<FileSpreadsheet aria-hidden="true" />}
              onClick={() => void handleExportExcel()}
            >
              Exportar Excel
            </Button>

            {canEdit ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={syncingDimensions}
                leftIcon={<Target aria-hidden="true" />}
                onClick={() => void handleSyncDimensionsEnago()}
              >
                Cruzar con Dimensions AI
              </Button>
            ) : null}

            {canEdit ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={runningAiMatch}
                leftIcon={<Sparkles aria-hidden="true" />}
                onClick={() => void handleRunAiMatch()}
              >
                Analizar casos dudosos con IA Bilingüe
              </Button>
            ) : null}
          </>
        }
      >
        <div className="space-y-3.5 min-w-0">
          <MetrikChipFilterBar
            items={chipItems}
            value={effectiveSegment}
            onChange={setSegment}
            ariaLabel="Segmentos de auditoría de traducciones ENAGO"
          />

          <MetrikActiveFilterBar
            visible={hasCustomFilter}
            summary={
              <span>
                Mostrando <strong>{formatInt(filteredItems.length)}</strong> órdenes ·{' '}
                {SEGMENT_LABELS[effectiveSegment]}
                {hasActiveVigencia && selectedYears
                  ? ` · Vigencia: ${formatVigenciaSelectionLabel(selectedYears)}`
                  : ''}
                {normalizedFaculty !== 'all' ? ` · ${normalizedFaculty}` : ''}
              </span>
            }
            onReset={resetFilters}
            resetLabel="Restablecer vista"
          />

          <MetrikDataTable
            columns={columns}
            data={filteredItems}
            resetKey={`${effectiveSegment}::${normalizedFaculty}::${vigenciaResetToken}`}
            searchFn={searchOrderFn}
            searchPlaceholder="Buscar por código UNISIL, docente, título ES/EN o EID..."
            searchAriaLabel="Buscar órdenes de traducción ENAGO"
            pageSize={15}
            emptyTitle="No hay órdenes en este segmento"
            emptyDescription="Prueba seleccionando otro segmento de auditoría o limpiando el filtro de facultad."
            onClearFilters={hasCustomFilter ? resetFilters : undefined}
          />
        </div>
      </MetrikSectionCard>

      {/* 3. Sheet Maestro-Detalle y Gestión de Orden UNISIL-* */}
      <MetrikResponsiveSheet
        open={Boolean(selectedOrder)}
        onOpenChange={(open) => {
          if (!open) setSelectedOrderId(null);
        }}
        eyebrow={
          selectedOrder
            ? `ORDEN ENAGO · ${selectedOrder.assignmentNumber} · VIGENCIA ${selectedOrder.year}`
            : 'ORDEN ENAGO'
        }
        title={selectedOrder?.authorName || 'Detalle de orden'}
        description={
          selectedOrder
            ? `${selectedOrder.faculty}${selectedOrder.cedula ? ` · CC ${selectedOrder.cedula}` : ''}`
            : undefined
        }
        desktopClassName="sm:max-w-2xl"
        footer={
          selectedOrder ? (
            <div className="w-full flex flex-wrap items-center justify-between gap-2">
              <MetrikNativeShareButton
                title={`Orden ENAGO ${selectedOrder.assignmentNumber} — Unisimón`}
                text={buildTranslationShareText(selectedOrder)}
                label="Compartir ficha"
              />
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setSelectedOrderId(null)}
                >
                  Cerrar
                </Button>
                {canEdit ? (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    loading={savingCase}
                    leftIcon={<Save aria-hidden="true" />}
                    onClick={() => void handleSaveAuditCase()}
                  >
                    Guardar auditoría
                  </Button>
                ) : null}
              </div>
            </div>
          ) : undefined
        }
      >
        {selectedOrder ? (
          <div className="space-y-4 min-w-0">
            {/* Ficha técnica de la orden */}
            <div className="rounded-xl border border-border bg-bg/60 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge
                  tone={getReconciliationBadge(selectedOrder).tone}
                  size="sm"
                  dot={getReconciliationBadge(selectedOrder).dot}
                >
                  {getReconciliationBadge(selectedOrder).label}
                </Badge>
                <span className="font-mono text-xs text-fg-muted tabular-nums">
                  {selectedOrder.service} · {selectedOrder.status}
                </span>
              </div>

              <div className="text-sm font-semibold text-fg leading-snug break-words">
                {selectedOrder.title ||
                  'Sin título nominal en factura ENAGO (lote histórico o revista institucional)'}
              </div>

              {selectedOrder.journal ? (
                <div className="text-xs text-fg-muted break-words">
                  Revista objetivo inicial:{' '}
                  <strong className="text-fg">{selectedOrder.journal}</strong>
                  {selectedOrder.quartile && selectedOrder.quartile !== 'S/C'
                    ? ` (${selectedOrder.quartile})`
                    : ''}
                </div>
              ) : null}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 tabular-nums">
                <div className="rounded-lg border border-border bg-surface px-2.5 py-2">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                    Inversión COP
                  </div>
                  <div className="font-mono text-xs font-bold text-fg mt-0.5">
                    {formatCOP(selectedOrder.feeCOP)}
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-surface px-2.5 py-2">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                    Tarifa ENAGO
                  </div>
                  <div className="font-mono text-xs font-bold text-fg mt-0.5">
                    US$ {formatUSD(selectedOrder.feeUSD)}
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-surface px-2.5 py-2">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                    Palabras
                  </div>
                  <div className="font-mono text-xs font-bold text-fg mt-0.5">
                    {selectedOrder.wordCount > 0
                      ? formatInt(selectedOrder.wordCount)
                      : 'N/D'}
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-surface px-2.5 py-2">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                    Tiempo
                  </div>
                  <div className="font-mono text-xs font-bold text-fg mt-0.5">
                    {selectedOrder.monthsElapsed} meses
                  </div>
                </div>
              </div>

              {selectedOrder.alsoHasApc ? (
                <Alert tone="info">
                  <AlertTitle>Expediente con Doble Inversión (ENAGO + APC)</AlertTitle>
                  <AlertDescription>
                    Este manuscrito registra simultáneamente apoyo de traducción y pago de
                    APC ejecutado
                    {selectedOrder.apcPaidCOP > 0
                      ? ` por ${formatCOP(selectedOrder.apcPaidCOP)}`
                      : ''}
                    .
                  </AlertDescription>
                </Alert>
              ) : null}
            </div>

            {/* Publicación Scopus ya confirmada */}
            {selectedOrder.confirmedScopus ? (
              <div className="rounded-xl border border-success/40 bg-success-soft/35 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone="success" size="sm" dot>
                      Conciliado en Scopus
                    </Badge>
                    <Badge
                      tone={getQuartileTone(selectedOrder.confirmedScopus.quartile)}
                      size="sm"
                    >
                      {selectedOrder.confirmedScopus.quartile}
                    </Badge>
                  </div>
                  <span className="font-mono text-xs text-fg-muted tabular-nums">
                    {selectedOrder.confirmedScopus.eid}
                  </span>
                </div>

                <div className="text-sm font-semibold text-fg leading-snug break-words">
                  {selectedOrder.confirmedScopus.title}
                </div>
                <div className="text-xs text-fg-muted tabular-nums">
                  {selectedOrder.confirmedScopus.journal} (
                  {selectedOrder.confirmedScopus.year}) ·{' '}
                  {selectedOrder.confirmedScopus.citations} citas Scopus
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      rightIcon={<ExternalLink aria-hidden="true" />}
                    >
                      <a
                        href={buildScopusRecordUrl(selectedOrder.confirmedScopus.eid)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Abrir en Scopus
                      </a>
                    </Button>
                    {selectedOrder.confirmedScopus.doi ? (
                      <Button
                        asChild
                        variant="outline"
                        size="sm"
                        rightIcon={<ExternalLink aria-hidden="true" />}
                      >
                        <a
                          href={buildDoiUrl(selectedOrder.confirmedScopus.doi)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Ver DOI
                        </a>
                      </Button>
                    ) : null}
                  </div>

                  {canEdit ? (
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      loading={unlinkingOrderId === selectedOrder.id}
                      leftIcon={<Link2Off aria-hidden="true" />}
                      onClick={() => void handleUnlinkMatch(selectedOrder.id)}
                    >
                      Desvincular
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : null}

            {/* Hallazgo en Dimensions AI (publicado con DOI antes de ingresar a Scopus) */}
            {!selectedOrder.confirmedScopus &&
            selectedOrder.dimensionsAudit?.found ? (
              <div className="rounded-xl border border-info/40 bg-info-soft/25 p-3.5 space-y-2.5 tabular-nums">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone="info" size="sm">
                      Publicado en Dimensions AI (Pre-Scopus)
                    </Badge>
                    {selectedOrder.dimensionsAudit.hasUnisimonGrid ? (
                      <Badge tone="success" size="sm">
                        GRID Unisimón verificado
                      </Badge>
                    ) : null}
                  </div>
                  {selectedOrder.dimensionsAudit.dimensionsId ? (
                    <span className="font-mono text-[11px] text-fg-subtle">
                      {selectedOrder.dimensionsAudit.dimensionsId}
                    </span>
                  ) : null}
                </div>

                <div className="text-xs sm:text-sm font-semibold text-fg leading-snug break-words">
                  {selectedOrder.dimensionsAudit.title}
                </div>

                <div className="text-xs text-fg-muted">
                  {selectedOrder.dimensionsAudit.journalTitle ||
                    'Revista indexada en Dimensions'}
                  {selectedOrder.dimensionsAudit.year
                    ? ` (${selectedOrder.dimensionsAudit.year})`
                    : ''}
                  {` · ${selectedOrder.dimensionsAudit.citations} citas`}
                  {selectedOrder.dimensionsAudit.fcr != null
                    ? ` · FCR ${Number(selectedOrder.dimensionsAudit.fcr).toFixed(2)}x`
                    : ''}
                  {selectedOrder.dimensionsAudit.altmetric > 0
                    ? ` · Altmetric ${selectedOrder.dimensionsAudit.altmetric}`
                    : ''}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {selectedOrder.dimensionsAudit.doi ? (
                      <Button
                        asChild
                        variant="outline"
                        size="sm"
                        rightIcon={<ExternalLink aria-hidden="true" />}
                      >
                        <a
                          href={buildDoiUrl(selectedOrder.dimensionsAudit.doi)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Abrir DOI ({selectedOrder.dimensionsAudit.doi})
                        </a>
                      </Button>
                    ) : null}
                    {selectedOrder.dimensionsAudit.dimensionsId ? (
                      <Button
                        asChild
                        variant="ghost"
                        size="sm"
                        rightIcon={<ExternalLink aria-hidden="true" />}
                      >
                        <a
                          href={`https://app.dimensions.ai/details/sources/publication/${encodeURIComponent(selectedOrder.dimensionsAudit.dimensionsId)}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Dimensions
                        </a>
                      </Button>
                    ) : null}
                  </div>

                  {canEdit && selectedOrder.dimensionsAudit.doi ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setDraftReportedDoi(
                          selectedOrder.dimensionsAudit?.doi || '',
                        );
                        toast.success(
                          'DOI detectado en Dimensions copiado al formulario del expediente.',
                        );
                      }}
                    >
                      Usar DOI en expediente
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : null}

            {/* Candidatos bilingües detectados en producción Scopus del autor */}
            {selectedOrder.candidateMatches.length > 0 ? (
              <div className="space-y-2.5">
                <div className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                  Candidatos en Scopus del mismo investigador (Top{' '}
                  {selectedOrder.candidateMatches.length})
                </div>

                {selectedOrder.candidateMatches.map((cand) => {
                  const isAlreadyLinked =
                    selectedOrder.confirmedScopus?.eid === cand.eid;
                  const aiNote =
                    cand.aiReason ||
                    (selectedOrder.aiSuggestion?.matchedEid === cand.eid
                      ? selectedOrder.aiSuggestion.reason
                      : null);

                  return (
                    <div
                      key={cand.eid}
                      className={cn(
                        'rounded-xl border p-3 space-y-2 transition-colors duration-fast',
                        isAlreadyLinked
                          ? 'border-success bg-success-soft/25'
                          : cand.confidenceTier === 'ALTA'
                            ? 'border-primary/45 bg-primary-soft/25'
                            : 'border-border bg-surface',
                      )}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5 tabular-nums">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge
                            tone={
                              cand.confidenceTier === 'ALTA'
                                ? 'primary'
                                : cand.confidenceTier === 'PROBABLE'
                                  ? 'info'
                                  : 'neutral'
                            }
                            size="sm"
                          >
                            {`Score ${cand.score}% · ${cand.confidenceTier}`}
                          </Badge>
                          <Badge tone={getQuartileTone(cand.quartile)} size="sm">
                            {cand.quartile}
                          </Badge>
                          {cand.aiConfirmed ? (
                            <Badge tone="accent" size="sm">
                              Sugerido por IA ({cand.aiConfidence ?? cand.score}%)
                            </Badge>
                          ) : null}
                        </div>
                        <span className="font-mono text-[11px] text-fg-subtle">
                          {cand.eid}
                        </span>
                      </div>

                      <div className="text-xs sm:text-sm font-semibold text-fg leading-snug break-words">
                        {cand.title}
                      </div>

                      <div className="text-xs text-fg-muted tabular-nums">
                        {cand.journal} ({cand.year}) · {cand.citations} citas
                      </div>

                      {cand.matchedSignals.length > 0 ? (
                        <div className="font-mono text-[10.5px] text-fg-subtle break-words">
                          Términos bilingües: {cand.matchedSignals.join(' · ')}
                        </div>
                      ) : null}

                      {aiNote ? (
                        <div className="rounded-lg border border-border bg-bg/70 px-2.5 py-1.5 text-xs text-fg-muted">
                          <span className="font-semibold text-fg">
                            Razonamiento IA:{' '}
                          </span>
                          {aiNote}
                        </div>
                      ) : null}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            asChild
                            variant="ghost"
                            size="sm"
                            rightIcon={<ExternalLink aria-hidden="true" />}
                          >
                            <a
                              href={buildScopusRecordUrl(cand.eid)}
                              target="_blank"
                              rel="noreferrer"
                            >
                              Scopus
                            </a>
                          </Button>
                          {cand.doi ? (
                            <Button
                              asChild
                              variant="ghost"
                              size="sm"
                              rightIcon={<ExternalLink aria-hidden="true" />}
                            >
                              <a
                                href={buildDoiUrl(cand.doi)}
                                target="_blank"
                                rel="noreferrer"
                              >
                                DOI
                              </a>
                            </Button>
                          ) : null}
                        </div>

                        {canEdit && !isAlreadyLinked ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            loading={confirmingOrderId === selectedOrder.id}
                            leftIcon={<CheckCircle2 aria-hidden="true" />}
                            onClick={() =>
                              void handleConfirmMatch(
                                selectedOrder.id,
                                cand.eid,
                                selectedOrder.assignmentNumber,
                              )
                            }
                          >
                            Vincular a este EID
                          </Button>
                        ) : isAlreadyLinked ? (
                          <Badge tone="success" size="sm">
                            Vinculado actualmente
                          </Badge>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : selectedOrder.scope === 'MANUSCRITO_DOCENTE' &&
              !selectedOrder.confirmedScopus ? (
              <div className="rounded-xl border border-border bg-surface-muted/40 p-3 text-xs text-fg-muted flex items-start gap-2">
                <AlertTriangle
                  aria-hidden="true"
                  className="size-4 text-warning shrink-0 mt-0.5"
                />
                <span>
                  Aún no se detectan publicaciones posteriores de este investigador en el
                  catálogo Scopus que coincidan con el manuscrito traducido. Puedes
                  registrar el DOI reportado por el docente o actualizar su estado
                  editorial.
                </span>
              </div>
            ) : null}

            {/* Formulario de clasificación y seguimiento editorial */}
            {canEdit ? (
              <div className="rounded-xl border border-border bg-surface p-3.5 space-y-3.5">
                <div className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                  Clasificación y Seguimiento Operativo
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="trans-scope-override">Clasificación / Alcance</Label>
                  <Select
                    value={draftScope}
                    onValueChange={(val) => {
                      setDraftScope(val as ScopeSelectValue);
                      setScopeTouched(true);
                    }}
                  >
                    <SelectTrigger id="trans-scope-override" className="w-full">
                      <SelectValue placeholder="Seleccionar clasificación" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="AUTO">Automático</SelectItem>
                      <SelectItem value="MANUSCRITO_DOCENTE">
                        Manuscrito Docente (Meta Scopus)
                      </SelectItem>
                      <SelectItem value="PROPIA_REVISTA_OJS">
                        Revista Propia Unisimón OJS (Exento)
                      </SelectItem>
                      <SelectItem value="DOCUMENTO_INSTITUCIONAL">
                        Documento / Proyecto Institucional (Exento)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-[11px] text-fg-muted">
                    Alcance vigente: <strong>{SCOPE_LABELS[selectedOrder.scope]}</strong>
                  </p>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="trans-tracking-status">
                    Estado de Seguimiento Editorial
                  </Label>
                  <Select value={draftTracking} onValueChange={setDraftTracking}>
                    <SelectTrigger id="trans-tracking-status" className="w-full">
                      <SelectValue placeholder="Seleccionar estado" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="SIN_GESTION">
                        SIN_GESTION — Sin gestión registrada
                      </SelectItem>
                      <SelectItem value="EN_EVALUACION_PARES">
                        EN_EVALUACION_PARES — En evaluación por pares
                      </SelectItem>
                      <SelectItem value="RECHAZADO_RESOMETIDO">
                        RECHAZADO_RESOMETIDO — Rechazado / En resometimiento
                      </SelectItem>
                      <SelectItem value="REQUERIDO_DOCENTE">
                        REQUERIDO_DOCENTE — Requerido soporte al docente
                      </SelectItem>
                      <SelectItem value="PUBLICADO_FUERA_SCOPUS">
                        PUBLICADO_FUERA_SCOPUS — Publicado fuera de Scopus
                      </SelectItem>
                      <SelectItem value="ENGAVETADO_ABANDONADO">
                        ENGAVETADO_ABANDONADO — Manuscrito desistido / abandonado
                      </SelectItem>
                      {draftTracking === 'PUBLICADO_SCOPUS' ? (
                        <SelectItem value="PUBLICADO_SCOPUS">
                          PUBLICADO_SCOPUS — Publicado e indexado en Scopus
                        </SelectItem>
                      ) : null}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="trans-reported-doi">
                    DOI reportado por el docente
                  </Label>
                  <Input
                    id="trans-reported-doi"
                    value={draftReportedDoi}
                    onChange={(e) => setDraftReportedDoi(e.target.value)}
                    placeholder="Ej. 10.1016/j.heliyon.2025.e12345"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="trans-audit-notes">Notas de auditoría</Label>
                  <Textarea
                    id="trans-audit-notes"
                    rows={3}
                    value={draftNotes}
                    onChange={(e) => setDraftNotes(e.target.value)}
                    placeholder="Registra radicados editoriales, respuestas del autor o soportes verificados..."
                  />
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-border bg-bg/50 p-3.5 space-y-2 text-xs text-fg-muted">
                <div>
                  <span className="font-semibold text-fg">Seguimiento actual: </span>
                  {TRACKING_STATUS_LABELS[selectedOrder.trackingStatus] ||
                    selectedOrder.trackingStatus}
                </div>
                {selectedOrder.reportedDoi ? (
                  <div className="font-mono">
                    <span className="font-sans font-semibold text-fg">
                      DOI reportado:{' '}
                    </span>
                    {selectedOrder.reportedDoi}
                  </div>
                ) : null}
                {selectedOrder.notes ? (
                  <div>
                    <span className="font-semibold text-fg">Notas: </span>
                    {selectedOrder.notes}
                  </div>
                ) : null}
              </div>
            )}
          </div>
        ) : null}
      </MetrikResponsiveSheet>
    </div>
  );
}
