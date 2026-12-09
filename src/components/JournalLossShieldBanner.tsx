'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowUpRight,
  Globe,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type {
  BatchJournalShieldSummary,
  JournalLossShieldVerdict,
  JournalShieldTier,
} from '@/lib/journalLossShield';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Spinner,
  cn,
  type MetrikBadgeTone,
} from '@/components/ui/metrik-patterns';

export interface JournalLossShieldBannerProps {
  mode: 'form_live' | 'approval_detail';
  issn?: string | null;
  journalName?: string | null;
  journalUrl?: string | null;
  faculty?: string | null;
  service?: 'apc' | 'traduccion' | string;
  initialShield?: BatchJournalShieldSummary | JournalLossShieldVerdict | null;
  onVerdictChange?: (verdict: JournalLossShieldVerdict | null) => void;
}

const PLACEHOLDER_NAMES = new Set([
  'por definir',
  'por definir / en seleccion',
  'por definir en seleccion',
  'por verificar',
  's/n',
  'sn',
  'n/a',
]);

function cleanQueryCandidate(raw?: string | null): string {
  const val = String(raw || '').trim();
  if (!val) return '';
  const norm = val
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  if (PLACEHOLDER_NAMES.has(norm)) return '';
  return val;
}

function getShieldTone(tier: JournalShieldTier): {
  alertTone: 'success' | 'warning' | 'danger';
  badgeTone: MetrikBadgeTone;
  badgeLabel: string;
} {
  if (tier === 'ROJO_BLOQUEO') {
    return {
      alertTone: 'danger',
      badgeTone: 'danger',
      badgeLabel: 'Bloqueo Preventivo',
    };
  }
  if (tier === 'AMARILLO_OBSERVACION') {
    return {
      alertTone: 'warning',
      badgeTone: 'warning',
      badgeLabel: 'En Observación',
    };
  }
  return {
    alertTone: 'success',
    badgeTone: 'success',
    badgeLabel: 'Cobertura Validada',
  };
}

export default function JournalLossShieldBanner({
  mode,
  issn,
  journalName,
  journalUrl,
  faculty,
  service = 'apc',
  initialShield = null,
  onVerdictChange,
}: JournalLossShieldBannerProps) {
  const onVerdictChangeRef = useRef(onVerdictChange);
  useEffect(() => {
    onVerdictChangeRef.current = onVerdictChange;
  }, [onVerdictChange]);

  const cleanIssn = cleanQueryCandidate(issn);
  const cleanJournal = cleanQueryCandidate(journalName);
  const cleanUrl = String(journalUrl || '').trim();
  const cleanFaculty = String(faculty || '').trim();
  const cleanService = String(service || 'apc').trim().toLowerCase();

  const shouldEvaluate =
    cleanIssn.length >= 4 || cleanJournal.length >= 4 || cleanUrl.length >= 6;

  const queryKey = `${cleanIssn}::${cleanJournal}::${cleanUrl}::${cleanFaculty}::${cleanService}`;

  const [fetchState, setFetchState] = useState<{
    key: string;
    verdict: JournalLossShieldVerdict | null;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;

    if (!shouldEvaluate) {
      const clearTimer = window.setTimeout(() => {
        if (!cancelled) {
          onVerdictChangeRef.current?.(null);
        }
      }, 0);
      return () => {
        cancelled = true;
        window.clearTimeout(clearTimer);
      };
    }

    const debounceTimer = window.setTimeout(async () => {
      try {
        const qs = new URLSearchParams();
        if (cleanIssn) qs.set('issn', cleanIssn);
        if (cleanJournal) qs.set('journal', cleanJournal);
        if (cleanUrl) qs.set('url', cleanUrl);
        if (cleanFaculty) qs.set('faculty', cleanFaculty);
        if (cleanService) qs.set('service', cleanService);

        const res = await fetch(`/api/journal-shield?${qs.toString()}`, {
          cache: 'no-store',
        });

        if (cancelled) return;

        if (!res.ok) {
          setFetchState({ key: queryKey, verdict: null });
          onVerdictChangeRef.current?.(null);
          return;
        }

        const data = (await res.json()) as JournalLossShieldVerdict;
        if (cancelled) return;

        const effective = data.evaluated ? data : null;
        setFetchState({ key: queryKey, verdict: effective });
        onVerdictChangeRef.current?.(effective);
      } catch {
        if (!cancelled) {
          setFetchState({ key: queryKey, verdict: null });
          onVerdictChangeRef.current?.(null);
        }
      }
    }, 450);

    return () => {
      cancelled = true;
      window.clearTimeout(debounceTimer);
    };
  }, [
    cleanFaculty,
    cleanIssn,
    cleanJournal,
    cleanService,
    cleanUrl,
    queryKey,
    shouldEvaluate,
  ]);

  const liveVerdict =
    shouldEvaluate && fetchState?.key === queryKey ? fetchState.verdict : null;
  const isRefreshing = shouldEvaluate && fetchState?.key !== queryKey;
  const activeShield: BatchJournalShieldSummary | JournalLossShieldVerdict | null =
    liveVerdict || (mode === 'approval_detail' ? initialShield : null);

  if (!shouldEvaluate && !activeShield) {
    return null;
  }

  if (!activeShield && isRefreshing) {
    return (
      <div className="rounded-xl border border-border bg-surface px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-fg-muted min-w-0">
        <Spinner size="sm" />
        <span className="truncate">
          Verificando Escudo Preventivo Anti-Pérdida en Scopus, SCImago y Dimensions...
        </span>
      </div>
    );
  }

  if (!activeShield) {
    return null;
  }

  const toneMeta = getShieldTone(activeShield.shieldTier);
  const ShieldIcon =
    activeShield.shieldTier === 'ROJO_BLOQUEO'
      ? ShieldAlert
      : activeShield.shieldTier === 'AMARILLO_OBSERVACION'
        ? AlertTriangle
        : ShieldCheck;

  const scopusStatusLabel =
    activeShield.inScopus && activeShield.scopusActive
      ? 'Activa'
      : activeShield.scopusDiscontinuedWarning
        ? 'Descontinuada'
        : activeShield.inScopus
          ? 'Inactiva'
          : activeShield.found
            ? 'No indexada'
            : 'Por verificar';

  const quartileLabel = activeShield.quartile
    ? `${activeShield.quartile}${activeShield.inDoaj ? ' · DOAJ' : ''}`
    : 'S/C';

  const csabLabel =
    activeShield.predictiveScore !== null
      ? `${activeShield.predictiveScore}/100`
      : 'N/D';

  const fcrLabel =
    activeShield.dimensionsFcrAvg !== null
      ? activeShield.dimensionsFcrAvg.toFixed(2)
      : isRefreshing
        ? 'Consultando...'
        : 'N/D';

  const domainLabel = activeShield.extractedDomain
    ? activeShield.urlDomainWarning
      ? `${activeShield.extractedDomain} (Alerta)`
      : `${activeShield.extractedDomain} (TLS)`
    : activeShield.hijackAlert
      ? 'Alerta clonación'
      : 'No indicada';

  return (
    <Alert
      tone={toneMeta.alertTone}
      icon={
        <ShieldIcon
          aria-hidden="true"
          className={cn(
            'size-5 shrink-0',
            activeShield.shieldTier === 'ROJO_BLOQUEO'
              ? 'text-danger'
              : activeShield.shieldTier === 'AMARILLO_OBSERVACION'
                ? 'text-warning'
                : 'text-success'
          )}
        />
      }
      className="min-w-0"
    >
      <div className="space-y-2.5 min-w-0">
        {/* Encabezado compacto: título + estado + enlace a verificador */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <AlertTitle className="font-display text-xs sm:text-sm font-bold text-fg mb-0">
              {activeShield.shieldTitle}
            </AlertTitle>
            <Badge tone={toneMeta.badgeTone} size="sm">
              {toneMeta.badgeLabel}
            </Badge>
            {isRefreshing ? (
              <span className="inline-flex items-center gap-1 text-[11px] text-fg-muted">
                <Spinner size="sm" />
                <span>Actualizando</span>
              </span>
            ) : null}
          </div>

          <Button
            asChild
            variant="outline"
            size="sm"
            rightIcon={<ArrowUpRight aria-hidden="true" />}
            className="shrink-0 bg-surface self-start sm:self-center"
          >
            <Link href="/verificar-revista">Auditar revista</Link>
          </Button>
        </div>

        {/* Diagnóstico ejecutivo */}
        <AlertDescription className="text-xs leading-relaxed text-fg space-y-1 min-w-0">
          <p className="break-words">{activeShield.shieldReason}</p>
          {activeShield.urlDomainWarning &&
          activeShield.urlDomainWarning !== activeShield.shieldReason ? (
            <p className="font-semibold text-danger flex items-start gap-1.5 break-words">
              <Globe aria-hidden="true" className="size-3.5 shrink-0 mt-0.5" />
              <span>{activeShield.urlDomainWarning}</span>
            </p>
          ) : null}
        </AlertDescription>

        {/* Tira de 5 métricas clave con tabular-nums */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 pt-1 min-w-0">
          <div className="rounded-lg border border-border bg-surface/90 px-2.5 py-1.5 min-w-0">
            <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle truncate">
              Vigencia Scopus
            </div>
            <div
              className={cn(
                'text-xs font-semibold tabular-nums truncate',
                activeShield.inScopus && activeShield.scopusActive
                  ? 'text-success'
                  : activeShield.scopusDiscontinuedWarning
                    ? 'text-danger'
                    : 'text-fg'
              )}
            >
              {scopusStatusLabel}
            </div>
          </div>

          <div className="rounded-lg border border-border bg-surface/90 px-2.5 py-1.5 min-w-0">
            <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle truncate">
              Cuartil SJR
            </div>
            <div className="text-xs font-semibold text-fg tabular-nums truncate">
              {quartileLabel}
            </div>
          </div>

          <div className="rounded-lg border border-border bg-surface/90 px-2.5 py-1.5 min-w-0">
            <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle truncate">
              Score CSAB
            </div>
            <div
              className={cn(
                'text-xs font-semibold font-mono tabular-nums truncate',
                activeShield.predictiveScore !== null &&
                  activeShield.predictiveScore >= 65
                  ? 'text-danger'
                  : activeShield.predictiveScore !== null &&
                      activeShield.predictiveScore >= 30
                    ? 'text-warning'
                    : 'text-fg'
              )}
            >
              {csabLabel}
            </div>
          </div>

          <div className="rounded-lg border border-border bg-surface/90 px-2.5 py-1.5 min-w-0">
            <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle truncate">
              Dimensions FCR
            </div>
            <div
              className={cn(
                'text-xs font-semibold font-mono tabular-nums truncate',
                activeShield.dimensionsFcrAvg !== null &&
                  activeShield.dimensionsFcrAvg < 0.45
                  ? 'text-warning'
                  : 'text-fg'
              )}
            >
              {fcrLabel}
            </div>
          </div>

          <div className="rounded-lg border border-border bg-surface/90 px-2.5 py-1.5 min-w-0 col-span-2 sm:col-span-1">
            <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle truncate">
              Dominio URL
            </div>
            <div
              className={cn(
                'text-xs font-semibold font-mono tabular-nums truncate',
                activeShield.urlDomainCritical
                  ? 'text-danger'
                  : activeShield.urlDomainWarning
                    ? 'text-warning'
                    : 'text-fg'
              )}
            >
              {domainLabel}
            </div>
          </div>
        </div>
      </div>
    </Alert>
  );
}
