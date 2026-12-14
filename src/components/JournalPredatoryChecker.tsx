'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Compass,
  ExternalLink,
  FileCheck2,
  Printer,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  OFFICIAL_UNISIMON_FACULTIES,
  normalizeUnisimonFaculty,
} from '@/lib/unisimonFaculties';
import { useAuth } from '@/contexts/AuthContext';
import { canViewPredictiveJournalRadar } from '@/lib/roleAccessMatrix';
import {
  PREDATORY_QUESTIONS,
  RESPONSIBILITY_CLAUSE_POINTS,
  TRIANGULATION_LINKS,
  VERIFICATION_ROUTE_STEPS,
  evaluateJournalSuitability,
  type QuartileType,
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
  MetrikKpiStrip,
  MetrikNativeShareButton,
  MetrikSectionCard,
  Progress,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Separator,
  cn,
  type MetrikBadgeTone,
  type MetrikKpiItem,
} from '@/components/ui/metrik-patterns';

interface ScimagoCategoryItem {
  name: string;
  quartile: string;
}

export interface PredictiveRiskFactor {
  key:
    | 'coverage_tracker'
    | 'volume_surge'
    | 'peer_performance'
    | 'scope_coherence'
    | 'governance_concentration';
  label: string;
  methodologyRef: string;
  status: 'ok' | 'warning' | 'danger' | 'neutral';
  pointsAdded: number;
  maxPoints: number;
  metricValue: string;
  explanation: string;
}

export interface JournalPredictiveRiskResult {
  score: number; // 0..100
  tier: 'VERDE_SEGURA' | 'NIVEL_X_OBSERVACION' | 'ROJO_CRITICO_O_DESCONTINUADA';
  tierLabel: string;
  summaryVerdict: string;
  volumeSurgeRatio: number | null;
  scopeMismatch: boolean;
  factors: PredictiveRiskFactor[];
}

interface LiveJournalLookupResult {
  found?: boolean;
  title?: string;
  publisher?: string;
  issnOnline?: string;
  issnPrint?: string;
  quartile?: string;
  inScopus?: boolean;
  scopusActive?: boolean;
  inDoaj?: boolean;
  openAccessDiamond?: boolean;
  scopusDiscontinuedWarning?: string | null;
  scimagoQuartile?: string | null;
  scimagoYear?: number | string | null;
  scimagoUrl?: string | null;
  scopusUrl?: string | null;
  coverageYears?: string | null;
  citeScoreCurrent?: number | string | null;
  citeScoreCurrentYear?: number | string | null;
  citeScoreTracker?: number | string | null;
  citeScoreTrackerYear?: number | string | null;
  sjr?: number | string | null;
  snip?: number | string | null;
  totalDocsYear?: number | null;
  totalDocs3Years?: number | null;
  volumeInflationAlert?: boolean;
  volumeSurgeRatio?: number | null;
  hIndex?: number | null;
  scimagoCategories?: ScimagoCategoryItem[];
  predictiveRisk?: JournalPredictiveRiskResult | null;
}

export interface Props {
  initialJournalName?: string;
  initialPublisher?: string;
  initialIssn?: string;
  initialQuartile?: QuartileType;
  initialFaculty?: string;
  autoRunOnMount?: boolean;
  autoRunTrigger?: number;
  initialAnswers?: Record<string, 'SI' | 'NO'>;
  initialResponsibilityAccepted?: boolean;
  onSaveResult?: (payload: {
    journalName: string;
    publisher: string;
    issn: string;
    quartile: QuartileType;
    answers: Record<string, 'SI' | 'NO'>;
    responsibilityAccepted: boolean;
  }) => Promise<void> | void;
  compact?: boolean;
}

function resolveInitialFaculty(raw?: string): string {
  if (!raw || raw === 'all') return 'all';
  const normalized = normalizeUnisimonFaculty(raw);
  if ((OFFICIAL_UNISIMON_FACULTIES as readonly string[]).includes(normalized)) {
    return normalized;
  }
  return 'all';
}

function resolveFactorTone(status: PredictiveRiskFactor['status']): MetrikBadgeTone {
  if (status === 'ok') return 'success';
  if (status === 'warning') return 'warning';
  if (status === 'danger') return 'danger';
  return 'neutral';
}

function resolvePredictiveTierMeta(
  tier: JournalPredictiveRiskResult['tier'],
  score: number,
): {
  badgeTone: MetrikBadgeTone;
  progressTone: 'success' | 'warning' | 'danger';
  borderClass: string;
  badgeLabel: string;
  icon: ReactNode;
} {
  if (tier === 'VERDE_SEGURA') {
    return {
      badgeTone: 'success',
      progressTone: 'success',
      borderClass: 'border-success/45 bg-surface',
      badgeLabel: `Score ${score}/100 · Nivel Verde — Cobertura Sólida`,
      icon: <ShieldCheck className="size-4 text-success shrink-0" aria-hidden="true" />,
    };
  }
  if (tier === 'NIVEL_X_OBSERVACION') {
    return {
      badgeTone: 'warning',
      progressTone: 'warning',
      borderClass: 'border-warning/50 bg-surface',
      badgeLabel: `Score ${score}/100 · Nivel X — En Observación Preventiva CSAB`,
      icon: <AlertTriangle className="size-4 text-warning shrink-0" aria-hidden="true" />,
    };
  }
  return {
    badgeTone: 'danger',
    progressTone: 'danger',
    borderClass: 'border-danger/50 bg-surface',
    badgeLabel: `Score ${score}/100 · Riesgo Crítico / Descontinuada`,
    icon: <ShieldAlert className="size-4 text-danger shrink-0" aria-hidden="true" />,
  };
}

function resolveTagTone(tag: string): MetrikBadgeTone {
  const lower = tag.toLowerCase();
  if (lower.includes('lista blanca')) return 'success';
  if (lower.includes('lista negra') || lower.includes('clonación')) return 'danger';
  if (lower.includes('acceso abierto') || lower.includes('vía verde')) return 'primary';
  return 'info';
}

export default function JournalPredatoryChecker({
  initialJournalName = '',
  initialPublisher = '',
  initialIssn = '',
  initialQuartile = 'Q1',
  initialFaculty,
  autoRunOnMount = false,
  autoRunTrigger,
  initialAnswers = {},
  initialResponsibilityAccepted = false,
  onSaveResult,
  compact = false,
}: Props) {
  const { profile } = useAuth();
  const canSeePredictiveRadar = canViewPredictiveJournalRadar(profile?.role);
  const [journalName, setJournalName] = useState(initialJournalName);
  const [publisher, setPublisher] = useState(initialPublisher);
  const [issn, setIssn] = useState(initialIssn);
  const [quartile, setQuartile] = useState<QuartileType>(initialQuartile);
  const [targetFaculty, setTargetFaculty] = useState<string>(() =>
    resolveInitialFaculty(initialFaculty),
  );
  const [answers, setAnswers] = useState<Record<string, 'SI' | 'NO'>>(initialAnswers);
  const [responsibilityAccepted, setResponsibilityAccepted] = useState(
    initialResponsibilityAccepted,
  );
  const [showProtocolGuide, setShowProtocolGuide] = useState(!compact);
  const [saving, setSaving] = useState(false);

  const initialSeedQuery = (initialIssn || initialJournalName || '').trim();
  const [liveLookupQuery, setLiveLookupQuery] = useState(
    initialIssn || initialJournalName || '',
  );
  const [liveLookupBusy, setLiveLookupBusy] = useState<boolean>(() =>
    Boolean(
      (autoRunOnMount || (typeof autoRunTrigger === 'number' && autoRunTrigger > 0)) &&
        initialSeedQuery,
    ),
  );
  const [liveJournalInfo, setLiveJournalInfo] =
    useState<LiveJournalLookupResult | null>(null);
  const [liveLookupError, setLiveLookupError] = useState<string | null>(null);
  const requestSeqRef = useRef(0);

  const totalQuestions = PREDATORY_QUESTIONS.length;
  const answeredCount = Object.keys(answers).length;
  const completionPct =
    totalQuestions > 0 ? Math.round((answeredCount / totalQuestions) * 100) : 0;

  const applyLookupResult = useCallback((data: LiveJournalLookupResult) => {
    setLiveJournalInfo(data);
    if (data.title) setJournalName(data.title);
    if (data.publisher) setPublisher(data.publisher);
    if (data.issnOnline || data.issnPrint) {
      setIssn(data.issnOnline || data.issnPrint || '');
    }
    if (data.quartile) setQuartile(data.quartile as QuartileType);

    // Autocompletar Q6 (Cobertura Activa en Scopus / Listas Blancas), Q11 (Inflación de Volumen SCImago)
    // y criterio de pertinencia temática / alcance editorial si está definido en PREDATORY_QUESTIONS
    const hasCoverageQuestion = PREDATORY_QUESTIONS.some((item) => item.id === 'Q6');
    const isScopusDiscontinuedOrAbsent =
      Boolean(data.scopusDiscontinuedWarning) ||
      (Boolean(data.inScopus) && data.scopusActive === false) ||
      data.inScopus === false;

    const surgeRatio =
      data.predictiveRisk?.volumeSurgeRatio ?? data.volumeSurgeRatio ?? null;
    const hasVolumeData = data.totalDocsYear != null || surgeRatio != null;
    const isVolumeInflated =
      Boolean(data.volumeInflationAlert) || (surgeRatio != null && surgeRatio >= 2.3);

    const scopeQuestion = PREDATORY_QUESTIONS.find(
      (item) =>
        item.idealAnswer === 'SI' &&
        /pertinencia|alcance\s+tem[aá]tico|alcance\s+editorial|coherencia\s+tem[aá]tica|asjc/i.test(
          item.question,
        ),
    );

    setAnswers((prev) => {
      const next: Record<string, 'SI' | 'NO'> = { ...prev };
      if (hasCoverageQuestion) {
        if (isScopusDiscontinuedOrAbsent) {
          next.Q6 = 'NO';
        } else if (data.inScopus && data.scopusActive) {
          next.Q6 = 'SI';
        }
      }
      if (hasVolumeData) {
        next.Q11 = isVolumeInflated ? 'SI' : 'NO';
      }
      if (scopeQuestion && data.predictiveRisk?.scopeMismatch === true) {
        next[scopeQuestion.id] = 'NO';
      }
      return next;
    });
  }, []);

  const executeLiveScopusLookup = async (
    queryOverride?: string,
    facultyOverride?: string,
  ) => {
    const q = (queryOverride ?? (liveLookupQuery || issn || journalName)).trim();
    if (!q) return;
    const activeFaculty = facultyOverride ?? targetFaculty;
    const facultyParam = activeFaculty === 'all' ? '' : activeFaculty;
    const reqId = ++requestSeqRef.current;

    setLiveLookupBusy(true);
    setLiveLookupError(null);
    try {
      const res = await fetch(
        `/api/live-sync?action=lookup-journal&query=${encodeURIComponent(q)}&faculty=${encodeURIComponent(facultyParam)}`,
      );
      const data = (await res.json()) as LiveJournalLookupResult;
      if (reqId !== requestSeqRef.current) return;
      if (!res.ok || !data.found) {
        setLiveJournalInfo(null);
        setLiveLookupError(
          'No se encontraron registros en Scopus, DOAJ ni OpenAlex para ese ISSN o título. Revise la ortografía o verifique posible revista no indexada.',
        );
        return;
      }
      applyLookupResult(data);
    } catch {
      if (reqId === requestSeqRef.current) {
        setLiveLookupError('Error de conexión al consultar Elsevier Scopus / DOAJ.');
      }
    } finally {
      if (reqId === requestSeqRef.current) {
        setLiveLookupBusy(false);
      }
    }
  };

  const handleLiveScopusCheck = () => {
    void executeLiveScopusLookup();
  };

  const handleFacultyChange = (nextFaculty: string) => {
    setTargetFaculty(nextFaculty);
    if (liveJournalInfo) {
      const q = (
        liveLookupQuery ||
        liveJournalInfo.issnOnline ||
        liveJournalInfo.issnPrint ||
        issn ||
        liveJournalInfo.title ||
        journalName
      ).trim();
      if (q) {
        void executeLiveScopusLookup(q, nextFaculty);
      }
    }
  };

  useEffect(() => {
    const seedQuery = (initialIssn || initialJournalName || '').trim();
    const shouldAutoRun = Boolean(
      (autoRunOnMount || (typeof autoRunTrigger === 'number' && autoRunTrigger > 0)) &&
        seedQuery,
    );
    if (!shouldAutoRun) return;

    let cancelled = false;
    const resolvedFaculty = resolveInitialFaculty(initialFaculty);
    const facultyParam = resolvedFaculty === 'all' ? '' : resolvedFaculty;
    const reqId = ++requestSeqRef.current;

    const runInitialLookup = async () => {
      try {
        const res = await fetch(
          `/api/live-sync?action=lookup-journal&query=${encodeURIComponent(seedQuery)}&faculty=${encodeURIComponent(facultyParam)}`,
        );
        const data = (await res.json()) as LiveJournalLookupResult;
        if (cancelled || reqId !== requestSeqRef.current) return;
        setLiveLookupQuery(seedQuery);
        setTargetFaculty(resolvedFaculty);
        if (!res.ok || !data.found) {
          setLiveJournalInfo(null);
          setLiveLookupError(
            'No se encontraron registros en Scopus, DOAJ ni OpenAlex para ese ISSN o título. Revise la ortografía o verifique posible revista no indexada.',
          );
          return;
        }
        setLiveLookupError(null);
        applyLookupResult(data);
      } catch {
        if (!cancelled && reqId === requestSeqRef.current) {
          setLiveLookupError('Error de conexión al consultar Elsevier Scopus / DOAJ.');
        }
      } finally {
        if (!cancelled && reqId === requestSeqRef.current) {
          setLiveLookupBusy(false);
        }
      }
    };

    void runInitialLookup();

    return () => {
      cancelled = true;
    };
  }, [
    applyLookupResult,
    autoRunOnMount,
    autoRunTrigger,
    initialFaculty,
    initialIssn,
    initialJournalName,
  ]);

  const evaluation = useMemo(
    () => evaluateJournalSuitability(answers, publisher, quartile),
    [answers, publisher, quartile],
  );

  const groupedQuestions = useMemo(() => {
    const map = new Map<string, typeof PREDATORY_QUESTIONS>();
    for (const q of PREDATORY_QUESTIONS) {
      const arr = map.get(q.category) || [];
      arr.push(q);
      map.set(q.category, arr);
    }
    return Array.from(map.entries());
  }, []);

  const verdictMeta = useMemo(() => {
    if (answeredCount < totalQuestions) {
      return {
        tone: 'info' as const,
        shortLabel: 'En diligenciamiento',
        badgeTone: 'info' as MetrikBadgeTone,
        title: `En diligenciamiento (${answeredCount}/${totalQuestions} criterios respondidos)`,
        desc: `Responda las ${totalQuestions} preguntas dicotómicas del protocolo institucional para emitir el dictamen definitivo de idoneidad editorial.`,
        icon: <BookOpen className="size-5 text-info" aria-hidden="true" />,
      };
    }
    if (evaluation.verdict === 'IDONEA') {
      return {
        tone: 'success' as const,
        shortLabel: 'Revista Idónea',
        badgeTone: 'success' as MetrikBadgeTone,
        title: 'REVISTA IDÓNEA — Apta para Postulación Científica',
        desc: 'La revista supera los filtros críticos de autenticidad web, cobertura activa en listas blancas, transparencia editorial y Ciencia Abierta.',
        icon: <ShieldCheck className="size-5 text-success" aria-hidden="true" />,
      };
    }
    if (evaluation.verdict === 'SEGUNDA_VERIFICACION') {
      return {
        tone: 'warning' as const,
        shortLabel: '2ª Verificación',
        badgeTone: 'warning' as MetrikBadgeTone,
        title: 'REQUIERE SEGUNDA VERIFICACIÓN — Consultar con Publicaciones',
        desc: 'No presenta banderas rojas críticas de clonación o listas negras, pero registra alertas preventivas que deben validarse con el Profesional de Publicaciones asignado a su Facultad.',
        icon: <AlertTriangle className="size-5 text-warning" aria-hidden="true" />,
      };
    }
    return {
      tone: 'danger' as const,
      shortLabel: 'No Idónea',
      badgeTone: 'danger' as MetrikBadgeTone,
      title: 'REVISTA NO IDÓNEA — Alto Riesgo Depredador o Clonación',
      desc: 'Presenta fallos críticos de indexación, listas negras, métricas apócrifas o múltiples alertas editoriales. Se recomienda NO postular ni comprometer recursos institucionales.',
      icon: <ShieldAlert className="size-5 text-danger" aria-hidden="true" />,
    };
  }, [answeredCount, evaluation.verdict, totalQuestions]);

  const kpiItems = useMemo<MetrikKpiItem[]>(
    () => [
      {
        id: 'progress',
        label: 'Criterios Evaluados',
        value: `${answeredCount} / ${totalQuestions}`,
        hint: `${completionPct}% del protocolo completado`,
        icon: <FileCheck2 aria-hidden="true" />,
      },
      {
        id: 'favorable',
        label: 'Respuestas Favorables',
        value: `${evaluation.favorableCount} / ${totalQuestions}`,
        hint: 'Alineadas al estándar institucional',
        icon: <CheckCircle2 aria-hidden="true" />,
      },
      {
        id: 'warnings',
        label: 'Alertas Preventivas',
        value: evaluation.warnings.length.toLocaleString('es-CO'),
        hint:
          evaluation.criticalFailures.length > 0
            ? `${evaluation.criticalFailures.length} fallo(s) crítico(s) detectado(s)`
            : 'Sin fallos críticos registrados',
        icon: <AlertTriangle aria-hidden="true" />,
      },
      {
        id: 'verdict',
        label: 'Dictamen Editorial',
        value: verdictMeta.shortLabel,
        hint: journalName ? `${journalName} (${quartile})` : `Cuartil objetivo ${quartile}`,
        badge: {
          text: quartile,
          tone:
            quartile === 'Q1'
              ? 'success'
              : quartile === 'Q2'
                ? 'info'
                : 'neutral',
        },
      },
    ],
    [
      answeredCount,
      completionPct,
      evaluation.criticalFailures.length,
      evaluation.favorableCount,
      evaluation.warnings.length,
      journalName,
      quartile,
      totalQuestions,
      verdictMeta.shortLabel,
    ],
  );

  const shareVerdictText = useMemo(() => {
    const statusLine =
      answeredCount < totalQuestions
        ? `En diligenciamiento (${answeredCount}/${totalQuestions})`
        : verdictMeta.title;
    const alertsSummary = [
      ...evaluation.criticalFailures.map((f) => `- [CRÍTICO] ${f}`),
      ...evaluation.warnings.map((w) => `- [ALERTA] ${w}`),
    ];
    const predictiveSummaryLine =
      canSeePredictiveRadar && liveJournalInfo?.predictiveRisk
        ? `Riesgo Predictivo CSAB: ${liveJournalInfo.predictiveRisk.score}/100 (${liveJournalInfo.predictiveRisk.tierLabel})`
        : null;
    return [
      'Dictamen Institucional de Idoneidad de Revista — Unisimón',
      `Revista: ${journalName || 'Por especificar'}${issn ? ` (ISSN ${issn})` : ''}`,
      `Editorial: ${publisher || 'Por especificar'} · Cuartil: ${quartile}${targetFaculty !== 'all' ? ` · Facultad: ${targetFaculty}` : ''}`,
      ...(predictiveSummaryLine ? [predictiveSummaryLine] : []),
      `Resultado: ${statusLine}`,
      `Criterios favorables: ${evaluation.favorableCount}/${totalQuestions} · Cláusula aceptada: ${responsibilityAccepted ? 'Sí' : 'Pendiente'}`,
      ...(alertsSummary.length > 0 ? ['Observaciones:', ...alertsSummary] : []),
      'Generado desde SIGED — Universidad Simón Bolívar',
    ].join('\n');
  }, [
    answeredCount,
    canSeePredictiveRadar,
    evaluation.criticalFailures,
    evaluation.favorableCount,
    evaluation.warnings,
    issn,
    journalName,
    liveJournalInfo,
    publisher,
    quartile,
    responsibilityAccepted,
    targetFaculty,
    totalQuestions,
    verdictMeta.title,
  ]);

  const effectiveVolumeSurgeRatio =
    liveJournalInfo?.predictiveRisk?.volumeSurgeRatio ??
    liveJournalInfo?.volumeSurgeRatio ??
    null;
  const hasVolumeSurgeAlert =
    effectiveVolumeSurgeRatio != null && effectiveVolumeSurgeRatio >= 2.3;
  const predictiveRisk = liveJournalInfo?.predictiveRisk ?? null;
  const predictiveTierMeta = predictiveRisk
    ? resolvePredictiveTierMeta(predictiveRisk.tier, predictiveRisk.score)
    : null;

  const handleSave = async () => {
    if (!onSaveResult) return;
    setSaving(true);
    try {
      await onSaveResult({
        journalName,
        publisher,
        issn,
        quartile,
        answers,
        responsibilityAccepted,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="metrik-scope w-full max-w-full min-w-0 space-y-4 sm:space-y-5">
      {/* 1. Buscador Automático SCImago / DOAJ / Scopus + Datos de la Revista */}
      <MetrikSectionCard
        eyebrow="CONSULTA AUTOMÁTICA EN TIEMPO REAL"
        title="Autoverificación en Elsevier Scopus, SCImago y DOAJ"
        description={
          canSeePredictiveRadar
            ? 'Ingrese el ISSN (ej. 0959-6526) o el nombre exacto de la revista y seleccione opcionalmente la facultad del manuscrito para verificar cobertura activa, cuartil oficial, riesgo predictivo CSAB y coherencia temática ASJC.'
            : 'Ingrese el ISSN (ej. 0959-6526) o el nombre exacto de la revista y seleccione opcionalmente la facultad del manuscrito para verificar cobertura activa en Scopus, cuartil oficial SCImago, registro DOAJ y coherencia temática ASJC.'
        }
      >
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-2.5 min-w-0">
          <div className="flex-1 min-w-0">
            <Label htmlFor="predatory-live-lookup" className="sr-only">
              ISSN o título exacto de la revista
            </Label>
            <Input
              id="predatory-live-lookup"
              value={liveLookupQuery}
              onChange={(e) => setLiveLookupQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleLiveScopusCheck();
                }
              }}
              placeholder="ISSN (ej. 2045-2322) o título exacto de la revista..."
            />
          </div>
          <div className="w-full lg:w-80 xl:w-96 min-w-0 shrink-0">
            <Label htmlFor="predatory-target-faculty-select" className="sr-only">
              Facultad del manuscrito
            </Label>
            <Select value={targetFaculty} onValueChange={handleFacultyChange}>
              <SelectTrigger
                id="predatory-target-faculty-select"
                className="w-full min-w-0"
              >
                <SelectValue placeholder="Facultad del manuscrito (opcional · valida coherencia ASJC)" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">
                  Facultad del manuscrito (opcional · valida coherencia ASJC)
                </SelectItem>
                {OFFICIAL_UNISIMON_FACULTIES.map((fac) => (
                  <SelectItem key={fac} value={fac}>
                    {fac}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button
            type="button"
            variant="primary"
            size="sm"
            loading={liveLookupBusy}
            leftIcon={<Search aria-hidden="true" />}
            onClick={handleLiveScopusCheck}
            className="shrink-0 min-h-9"
          >
            Autoverificar ISSN / Revista
          </Button>
        </div>

        {liveLookupError ? (
          <Alert tone="danger" className="mt-3">
            <AlertTitle>Revista no localizada en bases primarias</AlertTitle>
            <AlertDescription>{liveLookupError}</AlertDescription>
          </Alert>
        ) : null}

        {liveJournalInfo ? (
          <div className="mt-3 space-y-3 min-w-0">
            {liveJournalInfo.scopusDiscontinuedWarning ? (
              <Alert
                tone="danger"
                icon={<ShieldAlert className="size-5 text-danger" aria-hidden="true" />}
              >
                <div className="space-y-1.5 min-w-0">
                  <AlertTitle className="font-display text-sm sm:text-base font-bold text-fg">
                    Alerta Crítica: Revista Descontinuada o Sin Cobertura Activa en Scopus
                  </AlertTitle>
                  <AlertDescription className="text-xs sm:text-sm leading-relaxed space-y-1.5 text-fg">
                    <p className="font-semibold text-danger break-words">
                      {liveJournalInfo.scopusDiscontinuedWarning}
                    </p>
                    <p>
                      De acuerdo con el Lineamiento Institucional de Publicación de la
                      Universidad Simón Bolívar, esta revista{' '}
                      <strong>no es elegible para pago institucional de APC</strong> ni
                      apoyos de traducción. Se recomienda descartar su postulación y
                      seleccionar otra fuente indexada vigente en Scopus o Web of Science.
                    </p>
                  </AlertDescription>
                </div>
              </Alert>
            ) : null}

            <Alert
              tone={
                liveJournalInfo.scopusDiscontinuedWarning
                  ? 'danger'
                  : liveJournalInfo.scopusActive
                    ? 'success'
                    : 'warning'
              }
            >
              <div className="space-y-2.5 min-w-0">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <AlertTitle className="font-display text-sm sm:text-base font-semibold text-fg mb-0 break-words">
                      {liveJournalInfo.title}
                    </AlertTitle>
                    <Badge
                      tone={
                        liveJournalInfo.scopusActive
                          ? 'success'
                          : liveJournalInfo.inScopus
                            ? 'danger'
                            : 'neutral'
                      }
                      size="sm"
                    >
                      {liveJournalInfo.scopusActive
                        ? `SCOPUS ACTIVA · ${
                            liveJournalInfo.scimagoQuartile
                              ? `SCImago ${liveJournalInfo.scimagoQuartile}`
                              : `CiteScore ${liveJournalInfo.quartile || 'S/C'}`
                          }`
                        : liveJournalInfo.inScopus
                          ? 'DESCONTINUADA EN SCOPUS'
                          : 'NO INDEXADA EN SCOPUS'}
                    </Badge>
                    {liveJournalInfo.openAccessDiamond ? (
                      <Badge tone="primary" size="sm">
                        Diamante ($0 APC)
                      </Badge>
                    ) : null}
                    {liveJournalInfo.inDoaj ? (
                      <Badge tone="info" size="sm">
                        DOAJ Activa
                      </Badge>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {liveJournalInfo.scimagoUrl ? (
                      <Button
                        asChild
                        variant="outline"
                        size="sm"
                        rightIcon={<ExternalLink aria-hidden="true" />}
                        className="bg-surface"
                      >
                        <a
                          href={liveJournalInfo.scimagoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Ficha SCImago
                        </a>
                      </Button>
                    ) : null}
                    {liveJournalInfo.scopusUrl ? (
                      <Button
                        asChild
                        variant="outline"
                        size="sm"
                        rightIcon={<ExternalLink aria-hidden="true" />}
                        className="bg-surface"
                      >
                        <a
                          href={liveJournalInfo.scopusUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Ficha Scopus
                        </a>
                      </Button>
                    ) : null}
                  </div>
                </div>

                <AlertDescription>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg tabular-nums">
                    {liveJournalInfo.publisher ? (
                      <span>
                        <strong>Editorial:</strong> {liveJournalInfo.publisher}
                      </span>
                    ) : null}
                    {liveJournalInfo.scimagoQuartile ? (
                      <span>
                        <strong>Cuartil SCImago ({liveJournalInfo.scimagoYear}):</strong>{' '}
                        {liveJournalInfo.scimagoQuartile}
                      </span>
                    ) : null}
                    {liveJournalInfo.coverageYears ? (
                      <span>
                        <strong>Cobertura Scopus:</strong> {liveJournalInfo.coverageYears}
                      </span>
                    ) : null}
                    {liveJournalInfo.citeScoreCurrent != null ? (
                      <span>
                        <strong>CiteScore ({liveJournalInfo.citeScoreCurrentYear}):</strong>{' '}
                        {liveJournalInfo.citeScoreCurrent}
                      </span>
                    ) : null}
                    {liveJournalInfo.citeScoreTracker != null ? (
                      <span>
                        <strong>Tracker ({liveJournalInfo.citeScoreTrackerYear}):</strong>{' '}
                        {liveJournalInfo.citeScoreTracker}
                      </span>
                    ) : null}
                    {liveJournalInfo.sjr != null ? (
                      <span>
                        <strong>SJR:</strong> {liveJournalInfo.sjr}
                      </span>
                    ) : null}
                    {liveJournalInfo.snip != null ? (
                      <span>
                        <strong>SNIP:</strong> {liveJournalInfo.snip}
                      </span>
                    ) : null}
                    {liveJournalInfo.totalDocsYear != null ? (
                      <span>
                        <strong>Docs SCImago ({liveJournalInfo.scimagoYear} / 3 años):</strong>{' '}
                        {liveJournalInfo.totalDocsYear} / {liveJournalInfo.totalDocs3Years}
                      </span>
                    ) : null}
                    {liveJournalInfo.hIndex != null ? (
                      <span>
                        <strong>H-Index:</strong> {liveJournalInfo.hIndex}
                      </span>
                    ) : null}
                  </div>
                </AlertDescription>

                {Array.isArray(liveJournalInfo.scimagoCategories) &&
                liveJournalInfo.scimagoCategories.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {liveJournalInfo.scimagoCategories.map((c) => (
                      <Badge
                        key={`${c.name}-${c.quartile}`}
                        tone="neutral"
                        size="sm"
                        className="bg-surface"
                      >
                        {c.name}: <strong className="ml-1 font-mono">{c.quartile}</strong>
                      </Badge>
                    ))}
                  </div>
                ) : null}
              </div>
            </Alert>

            {hasVolumeSurgeAlert && effectiveVolumeSurgeRatio != null ? (
              <Alert
                tone="warning"
                icon={<AlertTriangle className="size-5 text-warning" aria-hidden="true" />}
              >
                <div className="space-y-1 min-w-0">
                  <AlertTitle className="font-display text-xs sm:text-sm font-bold text-fg tabular-nums">
                    Alerta Preventiva de Inflación de Volumen Editorial (
                    {effectiveVolumeSurgeRatio.toFixed(2)}x)
                  </AlertTitle>
                  <AlertDescription className="text-xs leading-relaxed text-fg break-words tabular-nums">
                    La producción anual reciente multiplica por{' '}
                    <strong className="font-mono">
                      {effectiveVolumeSurgeRatio.toFixed(2)}x
                    </strong>{' '}
                    su promedio histórico de referencia (umbral de vigilancia CSAB ≥ 2.30x).
                    Verifique que la convocatoria no corresponda a números especiales masivos
                    sin arbitraje riguroso.
                  </AlertDescription>
                </div>
              </Alert>
            ) : null}

            {canSeePredictiveRadar && predictiveRisk && predictiveTierMeta ? (
              <div
                className={cn(
                  'rounded-xl border p-4 space-y-3.5 min-w-0',
                  predictiveTierMeta.borderClass,
                )}
              >
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5 min-w-0">
                  <div className="space-y-1 min-w-0">
                    <div className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                      AUDITORÍA PREDICTIVA SCOPUS RADAR · 5 FACTORES CIENTÍFICOS
                    </div>
                    <div className="flex items-center gap-2 min-w-0">
                      {predictiveTierMeta.icon}
                      <h3 className="font-display text-sm sm:text-base font-semibold text-fg break-words">
                        Índice Predictivo de Riesgo de Descontinuación CSAB (0–100)
                      </h3>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <Badge
                      tone={predictiveTierMeta.badgeTone}
                      size="md"
                      dot
                      className="tabular-nums font-semibold whitespace-normal h-auto py-1"
                    >
                      {predictiveTierMeta.badgeLabel}
                    </Badge>
                    {targetFaculty !== 'all' ? (
                      <Badge tone="neutral" size="sm" className="max-w-full break-words">
                        {targetFaculty}
                      </Badge>
                    ) : null}
                  </div>
                </div>

                <div className="space-y-2 min-w-0">
                  <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-wider text-fg-subtle tabular-nums">
                    <span>0 · Estabilidad editorial</span>
                    <span>
                      Puntaje calculado: {predictiveRisk.score} / 100
                    </span>
                    <span>100 · Riesgo crítico CSAB</span>
                  </div>
                  <Progress
                    value={Math.min(100, Math.max(0, predictiveRisk.score))}
                    tone={predictiveTierMeta.progressTone}
                  />
                  <p className="text-xs sm:text-sm text-fg leading-relaxed break-words">
                    {predictiveRisk.summaryVerdict}
                  </p>
                </div>

                {predictiveRisk.scopeMismatch ? (
                  <Alert
                    tone="danger"
                    icon={<ShieldAlert className="size-5 text-danger" aria-hidden="true" />}
                  >
                    <div className="space-y-1 min-w-0">
                      <AlertTitle className="font-display text-xs sm:text-sm font-bold text-fg">
                        Incongruencia Temática Detectada (Scope Drift)
                      </AlertTitle>
                      <AlertDescription className="text-xs leading-relaxed text-fg break-words">
                        La facultad seleccionada (
                        <strong>
                          {targetFaculty !== 'all'
                            ? targetFaculty
                            : 'Unidad académica evaluada'}
                        </strong>
                        ) no guarda relación con las áreas temáticas ASJC declaradas por la
                        revista en Scopus. La publicación de manuscritos fuera del alcance
                        disciplinar (<em>Scope Drift</em>) constituye uno de los principales
                        detonantes de reevaluación y expulsión recientes por parte del CSAB.
                      </AlertDescription>
                    </div>
                  </Alert>
                ) : null}

                {Array.isArray(predictiveRisk.factors) &&
                predictiveRisk.factors.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-2.5 min-w-0">
                    {predictiveRisk.factors.map((factor) => (
                      <div
                        key={factor.key}
                        className={cn(
                          'rounded-lg border p-3 space-y-2 min-w-0 flex flex-col justify-between',
                          factor.status === 'danger'
                            ? 'border-danger/40 bg-danger-soft/25'
                            : factor.status === 'warning'
                              ? 'border-warning/45 bg-warning-soft/30'
                              : 'border-border bg-bg/50',
                        )}
                      >
                        <div className="space-y-1.5 min-w-0">
                          <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle break-words">
                            {factor.methodologyRef}
                          </div>
                          <div className="text-xs font-bold text-fg leading-snug break-words">
                            {factor.label}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            <Badge
                              size="sm"
                              tone={resolveFactorTone(factor.status)}
                              className="tabular-nums whitespace-normal text-left h-auto py-0.5 break-words"
                            >
                              {factor.pointsAdded > 0
                                ? `${factor.metricValue} · +${factor.pointsAdded} pts`
                                : factor.metricValue}
                            </Badge>
                          </div>
                        </div>
                        <p className="text-xs text-fg-muted leading-relaxed break-words">
                          {factor.explanation}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}

        <Separator className="my-4" />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 min-w-0">
          <div className="space-y-1.5 min-w-0">
            <Label htmlFor="predatory-journal-name" className="text-xs">
              Nombre de la Revista Evaluada
            </Label>
            <Input
              id="predatory-journal-name"
              value={journalName}
              onChange={(e) => setJournalName(e.target.value)}
              placeholder="Ej: Journal of Cleaner Production"
            />
          </div>

          <div className="space-y-1.5 min-w-0">
            <Label htmlFor="predatory-publisher" className="text-xs">
              Editorial (Publisher)
            </Label>
            <Input
              id="predatory-publisher"
              value={publisher}
              onChange={(e) => setPublisher(e.target.value)}
              placeholder="Ej: Elsevier, Springer, MDPI..."
            />
          </div>

          <div className="space-y-1.5 min-w-0">
            <Label htmlFor="predatory-issn" className="text-xs">
              ISSN / e-ISSN
            </Label>
            <Input
              id="predatory-issn"
              value={issn}
              onChange={(e) => setIssn(e.target.value)}
              placeholder="Ej: 0959-6526"
              className="font-mono"
            />
          </div>

          <div className="space-y-1.5 min-w-0">
            <Label htmlFor="predatory-quartile-select" className="text-xs">
              Cuartil Verificado (SJR / JCR)
            </Label>
            <Select
              value={quartile}
              onValueChange={(v) => setQuartile(v as QuartileType)}
            >
              <SelectTrigger id="predatory-quartile-select" className="w-full">
                <SelectValue placeholder="Seleccione cuartil" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Q1">Q1</SelectItem>
                <SelectItem value="Q2">Q2</SelectItem>
                <SelectItem value="Q3">Q3</SelectItem>
                <SelectItem value="Q4">Q4</SelectItem>
                <SelectItem value="S/C">Sin cuartil / Publindex</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </MetrikSectionCard>

      {/* 2. Fuentes Oficiales de Triangulación y Ruta de 6 Pasos */}
      <MetrikSectionCard
        eyebrow="TRIANGULACIÓN DE REPUTACIÓN EDITORIAL"
        title="Fuentes Primarias Oficiales de Verificación"
        description="Abra la fuente primaria independiente antes de marcar las respuestas; nunca valide una revista únicamente desde su propio sitio web."
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            leftIcon={<Compass aria-hidden="true" />}
            onClick={() => setShowProtocolGuide((v) => !v)}
          >
            {showProtocolGuide
              ? 'Ocultar Ruta de 6 Pasos'
              : 'Ver Ruta Oficial de 6 Pasos'}
          </Button>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 min-w-0">
          {TRIANGULATION_LINKS.map((link) => (
            <a
              key={link.url}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(
                'group flex items-center justify-between gap-2 rounded-lg border border-border bg-bg/60 px-3 py-2.5 min-w-0',
                'transition-colors duration-fast hover:bg-surface-muted/80 hover:border-border-strong',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              )}
            >
              <div className="min-w-0 space-y-1">
                <div className="text-xs font-semibold text-fg truncate group-hover:text-primary transition-colors duration-fast">
                  {link.label}
                </div>
                <Badge tone={resolveTagTone(link.tag)} size="sm">
                  {link.tag}
                </Badge>
              </div>
              <ExternalLink
                className="size-3.5 shrink-0 text-fg-subtle group-hover:text-primary transition-colors duration-fast"
                aria-hidden="true"
              />
            </a>
          ))}
        </div>

        {showProtocolGuide ? (
          <div className="mt-4 pt-4 border-t border-border grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 min-w-0">
            {VERIFICATION_ROUTE_STEPS.map((s) => (
              <div
                key={s.step}
                className="rounded-lg border border-border bg-bg/50 p-3 space-y-1 min-w-0"
              >
                <div className="font-mono text-[11px] uppercase tracking-wider font-semibold text-primary">
                  Paso {s.step} · {s.title}
                </div>
                <p className="text-xs text-fg-muted leading-relaxed">{s.desc}</p>
              </div>
            ))}
          </div>
        ) : null}
      </MetrikSectionCard>

      {/* 3. Resumen en Vivo del Protocolo */}
      <MetrikKpiStrip items={kpiItems} columns={4} />

      <Card className="w-full max-w-full min-w-0 rounded-xl bg-surface px-4 py-3 sm:px-5">
        <div className="flex items-center justify-between gap-2 text-xs mb-2 tabular-nums">
          <span className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
            LISTA DE VERIFICACIÓN · IDONEIDAD EDITORIAL DE REVISTAS
          </span>
          <span className="font-mono font-semibold text-fg">
            {answeredCount} / {totalQuestions} ({completionPct}%)
          </span>
        </div>
        <Progress
          value={completionPct}
          tone={
            evaluation.criticalFailures.length > 0
              ? 'danger'
              : answeredCount === totalQuestions
                ? 'success'
                : 'primary'
          }
        />
      </Card>

      {/* 4. Cuestionario Institucional Agrupado por Dimensión */}
      {groupedQuestions.map(([category, items]) => (
        <MetrikSectionCard
          key={category}
          eyebrow="CRITERIOS DE AUDITORÍA EDITORIAL"
          title={category}
        >
          <div className="space-y-2.5">
            {items.map((q) => {
              const current = answers[q.id];
              const isFavorable = current ? current === q.idealAnswer : null;
              return (
                <div
                  key={q.id}
                  className={cn(
                    'flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 rounded-lg border px-3.5 py-3 transition-colors duration-fast min-w-0',
                    isFavorable === null
                      ? 'border-border bg-bg/50'
                      : isFavorable
                        ? 'border-success/40 bg-success-soft/35'
                        : q.criticalIfWrong
                          ? 'border-danger/45 bg-danger-soft/35'
                          : 'border-warning/45 bg-warning-soft/40',
                  )}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="text-xs sm:text-sm text-fg leading-relaxed">
                      <span className="font-mono font-bold text-primary mr-1.5 tabular-nums">
                        {q.number}.
                      </span>
                      <span className="font-medium">{q.question}</span>
                      {q.criticalIfWrong ? (
                        <Badge tone="danger" size="sm" className="ml-2 align-middle">
                          Criterio Crítico
                        </Badge>
                      ) : null}
                    </div>

                    {isFavorable === false ? (
                      <div
                        className={cn(
                          'flex items-start gap-1.5 text-xs font-medium pt-0.5',
                          q.criticalIfWrong ? 'text-danger' : 'text-fg',
                        )}
                      >
                        <AlertTriangle
                          className={cn(
                            'size-3.5 shrink-0 mt-0.5',
                            q.criticalIfWrong ? 'text-danger' : 'text-warning',
                          )}
                          aria-hidden="true"
                        />
                        <span>{q.warningLabel}</span>
                      </div>
                    ) : null}
                  </div>

                  <div
                    role="group"
                    aria-label={`Respuesta criterio ${q.number}`}
                    className="w-full sm:w-auto grid grid-cols-2 sm:flex items-center gap-2 shrink-0"
                  >
                    {(['SI', 'NO'] as const).map((opt) => {
                      const selected = current === opt;
                      const optIsIdeal = opt === q.idealAnswer;
                      return (
                        <button
                          key={opt}
                          type="button"
                          aria-pressed={selected}
                          onClick={() =>
                            setAnswers((prev) => ({ ...prev, [q.id]: opt }))
                          }
                          className={cn(
                            'min-h-9 px-3.5 py-1.5 rounded-md border font-mono text-xs font-semibold transition-colors duration-fast',
                            'inline-flex items-center justify-center gap-1.5 sm:min-w-[70px]',
                            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            selected
                              ? optIsIdeal
                                ? 'border-success bg-success text-primary-fg'
                                : 'border-danger bg-danger text-accent-fg'
                              : 'border-border-strong bg-surface text-fg hover:bg-surface-muted',
                          )}
                        >
                          {selected ? (
                            optIsIdeal ? (
                              <CheckCircle2
                                className="size-3.5 shrink-0"
                                aria-hidden="true"
                              />
                            ) : (
                              <XCircle
                                className="size-3.5 shrink-0"
                                aria-hidden="true"
                              />
                            )
                          ) : null}
                          <span>{opt === 'SI' ? 'SÍ' : 'NO'}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </MetrikSectionCard>
      ))}

      {/* 5. Cláusula Oficial de Responsabilidad Institucional */}
      <MetrikSectionCard
        eyebrow="DECLARACIÓN DEL INVESTIGADOR(A)"
        title="Cláusula Institucional de Responsabilidad sobre Selección de Revista"
      >
        <div className="space-y-2 mb-4">
          {RESPONSIBILITY_CLAUSE_POINTS.map((pt, i) => (
            <p key={i} className="text-xs text-fg-muted leading-relaxed">
              {pt}
            </p>
          ))}
        </div>

        <div className="flex items-start gap-3 rounded-lg border border-border bg-bg/60 p-3">
          <Checkbox
            id="predatory-responsibility-checkbox"
            checked={responsibilityAccepted}
            onCheckedChange={(checked) =>
              setResponsibilityAccepted(checked === true)
            }
            className="mt-0.5"
          />
          <Label
            htmlFor="predatory-responsibility-checkbox"
            className="cursor-pointer text-xs sm:text-sm font-semibold text-fg leading-snug"
          >
            Acepto y certifico el cumplimiento de los 5 puntos de la Cláusula de
            Responsabilidad Institucional.
          </Label>
        </div>
      </MetrikSectionCard>

      {/* 6. Dictamen Institucional en Vivo y Acciones */}
      <Card className="w-full max-w-full min-w-0 rounded-xl bg-surface">
        <CardContent className="p-4 sm:p-5 space-y-4">
          <Alert tone={verdictMeta.tone} icon={verdictMeta.icon}>
            <div className="space-y-2 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <AlertTitle className="font-display text-sm sm:text-base font-bold text-fg mb-0">
                  {verdictMeta.title}
                </AlertTitle>
                <Badge tone={verdictMeta.badgeTone} size="sm">
                  {verdictMeta.shortLabel}
                </Badge>
              </div>
              <AlertDescription className="text-xs sm:text-sm leading-relaxed">
                {verdictMeta.desc}
              </AlertDescription>

              {evaluation.criticalFailures.length > 0 ? (
                <div className="space-y-1.5 pt-1">
                  {evaluation.criticalFailures.map((f, i) => (
                    <div
                      key={i}
                      className="flex items-start gap-2 text-xs font-semibold text-danger"
                    >
                      <XCircle
                        className="size-4 shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span>{f}</span>
                    </div>
                  ))}
                </div>
              ) : null}

              {evaluation.warnings.length > 0 ? (
                <div className="space-y-1.5 pt-1">
                  {evaluation.warnings.map((w, i) => (
                    <div
                      key={i}
                      className="flex items-start gap-2 text-xs font-medium text-fg"
                    >
                      <AlertTriangle
                        className="size-4 shrink-0 mt-0.5 text-warning"
                        aria-hidden="true"
                      />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          </Alert>

          <div className="flex flex-wrap items-center gap-2.5">
            {onSaveResult ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                loading={saving}
                disabled={
                  saving || answeredCount < totalQuestions || !responsibilityAccepted
                }
                leftIcon={<Save aria-hidden="true" />}
                onClick={handleSave}
              >
                Guardar Dictamen en Expediente
              </Button>
            ) : null}

            <MetrikNativeShareButton
              title={`Dictamen Editorial · ${journalName || 'Revista Científica'}`}
              text={shareVerdictText}
              label="Compartir Dictamen"
            />

            <Button
              type="button"
              variant="outline"
              size="sm"
              leftIcon={<Printer aria-hidden="true" />}
              onClick={() => window.print()}
            >
              Imprimir / PDF
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              leftIcon={<RotateCcw aria-hidden="true" />}
              onClick={() => {
                setAnswers({});
                setResponsibilityAccepted(false);
              }}
            >
              Reiniciar
            </Button>
          </div>

          {onSaveResult &&
          (answeredCount < totalQuestions || !responsibilityAccepted) ? (
            <p className="text-xs text-fg-muted tabular-nums">
              * Para adjuntar el dictamen al expediente debe responder las{' '}
              {totalQuestions} preguntas ({answeredCount}/{totalQuestions}) y marcar la
              Cláusula de Responsabilidad Institucional.
            </p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
