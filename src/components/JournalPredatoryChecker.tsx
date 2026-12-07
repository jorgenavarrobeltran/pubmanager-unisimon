'use client';

import { useMemo, useState } from 'react';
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
  hIndex?: number | null;
  scimagoCategories?: ScimagoCategoryItem[];
}

export interface Props {
  initialJournalName?: string;
  initialPublisher?: string;
  initialIssn?: string;
  initialQuartile?: QuartileType;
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
  initialAnswers = {},
  initialResponsibilityAccepted = false,
  onSaveResult,
  compact = false,
}: Props) {
  const [journalName, setJournalName] = useState(initialJournalName);
  const [publisher, setPublisher] = useState(initialPublisher);
  const [issn, setIssn] = useState(initialIssn);
  const [quartile, setQuartile] = useState<QuartileType>(initialQuartile);
  const [answers, setAnswers] = useState<Record<string, 'SI' | 'NO'>>(initialAnswers);
  const [responsibilityAccepted, setResponsibilityAccepted] = useState(
    initialResponsibilityAccepted,
  );
  const [showProtocolGuide, setShowProtocolGuide] = useState(!compact);
  const [saving, setSaving] = useState(false);

  const [liveLookupQuery, setLiveLookupQuery] = useState(
    initialIssn || initialJournalName || '',
  );
  const [liveLookupBusy, setLiveLookupBusy] = useState(false);
  const [liveJournalInfo, setLiveJournalInfo] =
    useState<LiveJournalLookupResult | null>(null);
  const [liveLookupError, setLiveLookupError] = useState<string | null>(null);

  const totalQuestions = PREDATORY_QUESTIONS.length;
  const answeredCount = Object.keys(answers).length;
  const completionPct =
    totalQuestions > 0 ? Math.round((answeredCount / totalQuestions) * 100) : 0;

  const handleLiveScopusCheck = async () => {
    const q = (liveLookupQuery || issn || journalName).trim();
    if (!q) return;
    setLiveLookupBusy(true);
    setLiveLookupError(null);
    try {
      const res = await fetch(
        `/api/live-sync?action=lookup-journal&query=${encodeURIComponent(q)}`,
      );
      const data = (await res.json()) as LiveJournalLookupResult;
      if (!res.ok || !data.found) {
        setLiveJournalInfo(null);
        setLiveLookupError(
          'No se encontraron registros en Scopus, DOAJ ni OpenAlex para ese ISSN o título. Revise la ortografía o verifique posible revista no indexada.',
        );
        return;
      }
      setLiveJournalInfo(data);
      if (data.title) setJournalName(data.title);
      if (data.publisher) setPublisher(data.publisher);
      if (data.issnOnline || data.issnPrint) {
        setIssn(data.issnOnline || data.issnPrint || '');
      }
      if (data.quartile) setQuartile(data.quartile as QuartileType);

      // Autocompletar Q6 (Cobertura Activa en Scopus / Listas Blancas) y Q11 (Inflación de Volumen SCImago)
      const hasCoverageQuestion = PREDATORY_QUESTIONS.some((item) => item.id === 'Q6');
      const isScopusDiscontinuedOrAbsent =
        Boolean(data.scopusDiscontinuedWarning) ||
        (Boolean(data.inScopus) && data.scopusActive === false) ||
        data.inScopus === false;

      setAnswers((prev) => ({
        ...prev,
        ...(hasCoverageQuestion
          ? {
              Q6: isScopusDiscontinuedOrAbsent
                ? 'NO'
                : data.inScopus && data.scopusActive
                  ? 'SI'
                  : prev.Q6,
            }
          : {}),
        ...(data.totalDocsYear != null
          ? { Q11: data.volumeInflationAlert ? 'SI' : 'NO' }
          : {}),
      }));
    } catch {
      setLiveLookupError('Error de conexión al consultar Elsevier Scopus / DOAJ.');
    } finally {
      setLiveLookupBusy(false);
    }
  };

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
    return [
      'Dictamen Institucional de Idoneidad de Revista — Unisimón',
      `Revista: ${journalName || 'Por especificar'}${issn ? ` (ISSN ${issn})` : ''}`,
      `Editorial: ${publisher || 'Por especificar'} · Cuartil: ${quartile}`,
      `Resultado: ${statusLine}`,
      `Criterios favorables: ${evaluation.favorableCount}/${totalQuestions} · Cláusula aceptada: ${responsibilityAccepted ? 'Sí' : 'Pendiente'}`,
      ...(alertsSummary.length > 0 ? ['Observaciones:', ...alertsSummary] : []),
      'Generado desde SIGED — Universidad Simón Bolívar',
    ].join('\n');
  }, [
    answeredCount,
    evaluation.criticalFailures,
    evaluation.favorableCount,
    evaluation.warnings,
    issn,
    journalName,
    publisher,
    quartile,
    responsibilityAccepted,
    totalQuestions,
    verdictMeta.title,
  ]);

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
        description="Ingrese el ISSN (ej. 0959-6526) o el nombre exacto de la revista para verificar cobertura activa, CiteScore, SJR, cuartil oficial y registro DOAJ."
      >
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 min-w-0">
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
            AVANCE DEL PROTOCOLO ANTI-DEPREDADORAS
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
