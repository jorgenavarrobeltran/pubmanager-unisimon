'use client';

import { useState, useEffect, useCallback, type FormEvent } from 'react';
import {
  Sparkles,
  Search,
  CheckCircle2,
  ExternalLink,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  MetrikKpiStrip,
  MetrikLoadingState,
  MetrikSearchInput,
  MetrikSectionCard,
  cn,
  toast,
} from '@/components/ui/metrik-patterns';

export interface ReadAndPublishAdvisorProps {
  mode: 'inline_alert' | 'manager';
  journalQuery?: string;
  publisherQuery?: string;
  canEdit?: boolean;
}

interface RnPAgreement {
  id: string;
  publisher_name: string;
  agreement_name?: string | null;
  discount_pct: number;
  eligible_journal_types?: string | null;
  instructions?: string | null;
  verification_url?: string | null;
  active: boolean;
}

interface RnPCheckResult {
  matched: boolean;
  agreement: RnPAgreement | null;
  journalInfo?: {
    title?: string | null;
    publisher?: string | null;
    quartile?: string | null;
    isPureOpenAccess?: boolean;
  };
}

interface RnPAudit2026 {
  totalPayments2026?: number;
  publisherMatchedCount?: number;
  publisherMatchedCOP?: number;
  estimatedHybridSavingsPotentialCOP?: number;
}

interface RnPManagerData {
  agreements?: RnPAgreement[];
  audit2026?: RnPAudit2026;
}

const fmtCOP = (n: number) =>
  new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(n || 0);

export default function ReadAndPublishAdvisor({
  mode,
  journalQuery = '',
  publisherQuery = '',
  canEdit = false,
}: ReadAndPublishAdvisorProps) {
  const [inlineState, setInlineState] = useState<{
    key: string;
    result: RnPCheckResult | null;
  } | null>(null);
  const [managerData, setManagerData] = useState<RnPManagerData | null>(null);
  const [loadingManager, setLoadingManager] = useState<boolean>(mode === 'manager');
  const [testInput, setTestInput] = useState<string>('');
  const [testResult, setTestResult] = useState<RnPCheckResult | null>(null);
  const [checking, setChecking] = useState<boolean>(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const trimmedJournal = journalQuery.trim();
  const trimmedPublisher = publisherQuery.trim();
  const inlineKey = `${trimmedJournal}::${trimmedPublisher}`;
  const shouldQueryInline =
    mode === 'inline_alert' &&
    (trimmedJournal.length >= 4 || trimmedPublisher.length >= 3);

  // Auto-detector inline para /solicitar y /apc al escribir ISSN, revista o editorial
  useEffect(() => {
    if (!shouldQueryInline) return;
    let cancelled = false;

    const timer = setTimeout(async () => {
      const res = await fetch(
        `/api/read-and-publish?query=${encodeURIComponent(trimmedJournal)}&publisher=${encodeURIComponent(trimmedPublisher)}`,
        { cache: 'no-store' },
      ).catch(() => null);

      if (!cancelled && res && res.ok) {
        const json = (await res.json()) as RnPCheckResult;
        setInlineState({
          key: inlineKey,
          result: json.matched ? json : null,
        });
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [shouldQueryInline, trimmedJournal, trimmedPublisher, inlineKey]);

  const loadManager = useCallback(async () => {
    try {
      const res = await fetch('/api/read-and-publish', { cache: 'no-store' }).catch(
        () => null,
      );
      if (res && res.ok) {
        const json = (await res.json()) as RnPManagerData;
        setManagerData(json);
      }
    } finally {
      setLoadingManager(false);
    }
  }, []);

  useEffect(() => {
    if (mode === 'manager') {
      void loadManager();
    }
  }, [mode, loadManager]);

  if (mode === 'inline_alert') {
    const activeMatch =
      shouldQueryInline && inlineState?.key === inlineKey
        ? inlineState.result
        : null;
    if (!activeMatch?.agreement) return null;

    const ag = activeMatch.agreement;
    return (
      <div className="metrik-scope min-w-0">
        <Alert
          tone="success"
          icon={<Sparkles className="size-4" aria-hidden="true" />}
        >
          <AlertTitle className="font-display text-sm font-semibold">
            Convenio Read &amp; Publish detectado ({ag.publisher_name} · Cobertura hasta{' '}
            <span className="tabular-nums">{ag.discount_pct}%</span>)
          </AlertTitle>
          <AlertDescription className="space-y-1.5 text-xs sm:text-sm">
            <div>
              {ag.agreement_name ? (
                <strong className="font-semibold text-fg">
                  {ag.agreement_name}:{' '}
                </strong>
              ) : null}
              <span>{ag.instructions}</span>
            </div>
            {ag.verification_url ? (
              <a
                href={ag.verification_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-primary underline-offset-4 hover:underline"
              >
                <span>Consultar listado oficial de revistas elegibles</span>
                <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
              </a>
            ) : null}
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  if (loadingManager && !managerData) {
    return <MetrikLoadingState kpiCount={3} rows={3} />;
  }

  if (!managerData) return null;

  const agreements = managerData.agreements ?? [];
  const activeAgreementsCount = agreements.filter((a) => a.active).length;
  const audit = managerData.audit2026 ?? {};

  const runLiveCheck = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!testInput.trim()) return;
    setChecking(true);
    try {
      const res = await fetch(
        `/api/read-and-publish?query=${encodeURIComponent(testInput.trim())}`,
        { cache: 'no-store' },
      );
      if (res.ok) {
        setTestResult((await res.json()) as RnPCheckResult);
      }
    } finally {
      setChecking(false);
    }
  };

  const handleToggleAgreement = async (ag: RnPAgreement) => {
    setTogglingId(ag.id);
    try {
      const res = await fetch('/api/read-and-publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'toggle_agreement',
          id: ag.id,
          active: !ag.active,
        }),
      });
      if (res.ok) {
        toast.success(
          `Convenio ${ag.publisher_name} ${!ag.active ? 'activado' : 'desactivado'}.`,
        );
        await loadManager();
      } else {
        toast.error('No se pudo actualizar el estado del convenio.');
      }
    } catch {
      toast.error('Error de red al actualizar el convenio.');
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <div className="metrik-scope min-w-0">
      <MetrikSectionCard
        eyebrow="OPTIMIZACIÓN DE BOLSA APC · CONSORCIO COLOMBIA"
        title={
          <span className="inline-flex items-center gap-2">
            <ShieldCheck
              className="size-4 text-primary shrink-0"
              aria-hidden="true"
            />
            <span>Detector de Exenciones Read &amp; Publish (@unisimon.edu.co)</span>
          </span>
        }
        description="Verifica convenios transformativos vigentes antes de autorizar recursos de la bolsa institucional APC."
        contentClassName="space-y-4"
      >
        <MetrikKpiStrip
          columns={3}
          items={[
            {
              id: 'rnp-active',
              label: 'Convenios Vigentes',
              value: `${activeAgreementsCount} / ${agreements.length}`,
              hint: 'Editoriales con cobertura Consorcio Colombia',
              icon: <ShieldCheck aria-hidden="true" />,
            },
            {
              id: 'rnp-matched-2026',
              label: 'Pagos 2026 en Editoriales R&P',
              value: audit.publisherMatchedCount ?? 0,
              hint: `Sobre ${audit.totalPayments2026 ?? 0} registros de vigencia 2026`,
              badge: { text: 'Auditoría 2026', tone: 'info' },
            },
            {
              id: 'rnp-savings-2026',
              label: 'Potencial de Ahorro Híbrido',
              value: fmtCOP(audit.estimatedHybridSavingsPotentialCOP ?? 0),
              hint: 'Estimación sobre revistas elegibles en convenio',
              icon: <TrendingUp aria-hidden="true" />,
            },
          ]}
        />

        {/* Verificador instantáneo por ISSN, título o editorial */}
        <form
          onSubmit={runLiveCheck}
          className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 min-w-0"
        >
          <MetrikSearchInput
            value={testInput}
            onChange={setTestInput}
            ariaLabel="Verificar ISSN, título de revista o editorial en convenios Read and Publish"
            placeholder="Verifica antes de girar APC: ingresa ISSN (ej. 0018-2133), título de revista o editorial..."
            className="flex-1 min-w-0"
          />
          <Button
            type="submit"
            variant="secondary"
            size="md"
            loading={checking}
            leftIcon={<Search className="size-4" aria-hidden="true" />}
            className="shrink-0"
          >
            {checking
              ? 'Consultando SCImago + Convenios...'
              : 'Verificar Elegibilidad'}
          </Button>
        </form>

        {testResult ? (
          <Alert
            tone={testResult.matched ? 'success' : 'info'}
            icon={
              testResult.matched ? (
                <CheckCircle2 className="size-4" aria-hidden="true" />
              ) : (
                <Search className="size-4" aria-hidden="true" />
              )
            }
          >
            <AlertTitle className="font-display text-sm font-semibold">
              {testResult.matched && testResult.agreement
                ? `Editorial cubierta: ${testResult.agreement.publisher_name} (hasta ${testResult.agreement.discount_pct}% descuento/exención)`
                : `Sin convenio Read & Publish activo para "${testInput}"`}
            </AlertTitle>
            <AlertDescription className="text-xs sm:text-sm space-y-1">
              {testResult.matched && testResult.agreement ? (
                <div>
                  {testResult.journalInfo?.title ? (
                    <span>
                      Revista detectada:{' '}
                      <em className="font-medium text-fg">
                        {testResult.journalInfo.title}
                      </em>{' '}
                      ({testResult.journalInfo.quartile || 'S/C'}).{' '}
                    </span>
                  ) : null}
                  <span>{testResult.agreement.instructions}</span>
                </div>
              ) : (
                <div>
                  No se detectó acuerdo transformativo vigente
                  {testResult.journalInfo?.publisher
                    ? ` (Editorial: ${testResult.journalInfo.publisher})`
                    : ''}
                  . Procede evaluación ordinaria contra la bolsa presupuestal APC.
                </div>
              )}
            </AlertDescription>
          </Alert>
        ) : null}

        {/* Matriz de convenios en grilla limpia */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 min-w-0">
          {agreements.map((ag) => (
            <Card
              key={ag.id}
              className={cn(
                'rounded-xl border border-border bg-surface transition-colors duration-fast min-w-0',
                !ag.active && 'opacity-60 bg-surface-muted/40',
              )}
            >
              <CardContent className="p-4 flex flex-col justify-between gap-3 h-full min-w-0">
                <div className="space-y-2 min-w-0">
                  <div className="flex items-start justify-between gap-2 min-w-0">
                    <span className="font-display text-sm font-semibold text-fg truncate">
                      {ag.publisher_name}
                    </span>
                    <Badge
                      tone={ag.active ? 'success' : 'neutral'}
                      size="sm"
                      className="shrink-0 tabular-nums"
                    >
                      {ag.discount_pct === 100
                        ? 'Exención 100%'
                        : `Desc. ${ag.discount_pct}%`}
                    </Badge>
                  </div>

                  {ag.eligible_journal_types ? (
                    <p className="text-xs text-fg-muted leading-relaxed">
                      {ag.eligible_journal_types}
                    </p>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-border">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-primary truncate">
                      <CheckCircle2
                        className="size-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>@unisimon.edu.co</span>
                    </span>
                    {ag.verification_url ? (
                      <a
                        href={ag.verification_url}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Ver revistas elegibles de ${ag.publisher_name}`}
                        className="inline-flex items-center text-info hover:text-primary transition-colors duration-fast"
                      >
                        <ExternalLink className="size-3.5" aria-hidden="true" />
                      </a>
                    ) : null}
                  </div>

                  {canEdit ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      loading={togglingId === ag.id}
                      onClick={() => handleToggleAgreement(ag)}
                    >
                      {ag.active ? 'Activo' : 'Activar'}
                    </Button>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </MetrikSectionCard>
    </div>
  );
}
