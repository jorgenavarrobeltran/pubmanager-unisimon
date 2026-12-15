'use client';

import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Globe,
  KeyRound,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Label,
  MetrikResponsiveSheet,
  cn,
  toast,
  type MetrikBadgeTone,
} from '@/components/ui/metrik-patterns';

export interface WizardWorkItem {
  workKey?: string | null;
  eid?: string | null;
  title: string;
  year?: number | string | null;
  journal?: string | null;
  journalOrServer?: string | null;
  curationDecision?: string | null;
}

export interface WizardBookItem {
  bookId?: string | number | null;
  isbn?: string | null;
  title: string;
  year?: number | string | null;
  role?: string | null;
  curationDecision?: string | null;
}

export interface WizardProps {
  isOpen: boolean;
  mandatoryFirstLogin: boolean;
  initialStep?: 'password' | 'validate' | 'include';
  docId: string;
  docenteName: string;
  googleScholarUrl?: string | null;
  orcid?: string | null;
  scopusPubs: WizardWorkItem[];
  preprints: WizardWorkItem[];
  nonScopusWorks: WizardWorkItem[];
  bookItems: WizardBookItem[];
  excludedItems: Array<{ itemKind: string; itemKey: string; title: string }>;
  isAdmin?: boolean;
  onRefreshAll: () => Promise<void>;
  onCompleted: () => void;
  onClose?: () => void;
}

type CurationKind = 'scopus' | 'preprint' | 'non_scopus' | 'book';

interface ReviewListItem {
  kind: CurationKind;
  badge: string;
  badgeTone: MetrikBadgeTone;
  key: string;
  title: string;
  subtitle: string;
  decision: string | null | undefined;
}

function WizardInstance({
  mandatoryFirstLogin,
  initialStep,
  docId,
  docenteName,
  googleScholarUrl,
  orcid,
  scopusPubs,
  preprints,
  nonScopusWorks,
  bookItems,
  excludedItems,
  isAdmin = false,
  onRefreshAll,
  onCompleted,
  onClose,
}: WizardProps) {
  const [step, setStep] = useState<'password' | 'validate' | 'include'>(() =>
    mandatoryFirstLogin ? 'password' : initialStep || 'include',
  );

  // Step 1: Password
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdError, setPwdError] = useState('');
  const [pwdDone, setPwdDone] = useState(!mandatoryFirstLogin);

  // Step 2: Validate / Exclude
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmingAll, setConfirmingAll] = useState(false);

  // Step 3: Fast Include & Profile Sync (derived fallback without useEffect)
  const [workQuery, setWorkQuery] = useState('');
  const [verifyingWork, setVerifyingWork] = useState(false);
  const [verifyFeedback, setVerifyFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const [scholarDraft, setScholarDraft] = useState<string | null>(null);
  const [orcidDraft, setOrcidDraft] = useState<string | null>(null);
  const scholarInput = scholarDraft ?? (googleScholarUrl || '');
  const orcidInput = orcidDraft ?? (orcid || '');

  const [syncingScholar, setSyncingScholar] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [finishing, setFinishing] = useState(false);

  const handleSheetOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      if (mandatoryFirstLogin) {
        toast.info(
          'Completa los pasos de activación inicial de tu cuenta institucional para continuar.',
        );
        return;
      }
      onClose?.();
    }
  };

  const handleSavePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwdError('');
    const cleanPwd = newPassword.trim();
    if (cleanPwd.length < 6) {
      setPwdError('La nueva contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (docId && cleanPwd === docId.replace(/\D/g, '')) {
      setPwdError(
        'Por seguridad, tu nueva contraseña debe ser diferente a tu número de cédula.',
      );
      return;
    }
    if (cleanPwd !== confirmPassword.trim()) {
      setPwdError('La confirmación no coincide con la nueva contraseña.');
      return;
    }

    setPwdSaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({
        password: cleanPwd,
        data: { custom_password_changed: true },
      });
      if (error) {
        setPwdError(error.message);
        return;
      }
      setPwdDone(true);
      setStep('validate');
      toast.success('Contraseña personal actualizada correctamente.');
    } finally {
      setPwdSaving(false);
    }
  };

  const handleCurateItem = async (
    itemKind: CurationKind,
    itemKey: string,
    itemTitle: string,
    decision: 'CONFIRMED' | 'EXCLUDED' | 'RESTORE',
  ) => {
    setBusyKey(`${itemKind}:${itemKey}`);
    try {
      const res = await fetch('/api/scopus-author', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'curate_item',
          docId,
          itemKind,
          itemKey,
          itemTitle,
          decision,
          reason:
            decision === 'EXCLUDED'
              ? 'Reportada como «No es mía» desde el asistente de validación docente'
              : undefined,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        effectiveDecision?: string;
        error?: string;
      } | null;
      if (!res.ok) {
        toast.error(json?.error || 'No fue posible actualizar la obra.');
      } else if (json?.effectiveDecision === 'PENDING_EXCLUSION') {
        toast.info('Solicitud enviada a validación del Administrador.');
      }
      await onRefreshAll();
    } finally {
      setBusyKey(null);
    }
  };

  const handleConfirmAllVisible = async () => {
    setConfirmingAll(true);
    try {
      const items = [
        ...scopusPubs.map((p) => ({
          itemKind: 'scopus',
          itemKey: p.workKey || p.eid || p.title,
          itemTitle: p.title,
        })),
        ...preprints.map((p) => ({
          itemKind: 'preprint',
          itemKey: p.workKey || p.eid || p.title,
          itemTitle: p.title,
        })),
        ...nonScopusWorks.map((p) => ({
          itemKind: 'non_scopus',
          itemKey: p.workKey || p.eid || p.title,
          itemTitle: p.title,
        })),
        ...bookItems.map((b) => ({
          itemKind: 'book',
          itemKey: String(b.bookId || b.isbn || b.title),
          itemTitle: b.title,
        })),
      ];
      await fetch('/api/scopus-author', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'curate_confirm_all', docId, items }),
      });
      await onRefreshAll();
      setStep('include');
    } finally {
      setConfirmingAll(false);
    }
  };

  const handleVerifyAndInclude = async (e: FormEvent) => {
    e.preventDefault();
    if (!workQuery.trim()) return;
    setVerifyingWork(true);
    setVerifyFeedback(null);
    try {
      const res = await fetch('/api/scopus-author', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'verify_and_include',
          docId,
          queryInput: workQuery.trim(),
        }),
      });
      const json = (await res.json()) as { ok?: boolean; message?: string };
      setVerifyFeedback({
        ok: Boolean(json.ok),
        text:
          json.message ||
          (json.ok ? 'Obra verificada e incluida.' : 'No se pudo verificar.'),
      });
      if (json.ok) {
        setWorkQuery('');
        await onRefreshAll();
      }
    } catch {
      setVerifyFeedback({
        ok: false,
        text: 'Error de conexión verificando la publicación.',
      });
    } finally {
      setVerifyingWork(false);
    }
  };

  const handleSyncScholarAndOrcid = async () => {
    setSyncingScholar(true);
    setSyncFeedback(null);
    try {
      const res = await fetch('/api/scopus-author', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_scholar_and_sync',
          docId,
          googleScholarUrl: scholarInput.trim(),
          orcid: orcidInput.trim(),
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        worksCount?: number;
        newlyDiscoveredScopusIds?: string[];
      };
      if (!res.ok) {
        setSyncFeedback({
          ok: false,
          text: json.error || 'Error sincronizando perfiles externos.',
        });
      } else {
        const extraIds = (json.newlyDiscoveredScopusIds || []).length;
        setSyncFeedback({
          ok: true,
          text: `Cruce completado: ${json.worksCount || 0} publicaciones verificadas con filiación Unisimón${
            extraIds > 0
              ? ` · Se descubrieron y guardaron ${extraIds} nuevo(s) Scopus AU-ID en tu perfil`
              : ''
          }.`,
        });
        await onRefreshAll();
      }
    } catch {
      setSyncFeedback({
        ok: false,
        text: 'Error de conexión durante el cruce bibliográfico.',
      });
    } finally {
      setSyncingScholar(false);
    }
  };

  const handleFinishWizard = async () => {
    setFinishing(true);
    try {
      await fetch('/api/scopus-author', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'complete_onboarding',
          passwordChanged: pwdDone,
        }),
      });
      onCompleted();
    } finally {
      setFinishing(false);
    }
  };

  const allReviewList: ReviewListItem[] = [
    ...scopusPubs.map((p) => ({
      kind: 'scopus' as const,
      badge: 'Scopus Unisimón',
      badgeTone: 'info' as const,
      key: String(p.workKey || p.eid || p.title),
      title: p.title,
      subtitle: `${p.year || '—'} · ${p.journal || p.journalOrServer || 'Revista Scopus'}`,
      decision: p.curationDecision,
    })),
    ...preprints.map((p) => ({
      kind: 'preprint' as const,
      badge: 'Preprint Unisimón',
      badgeTone: 'warning' as const,
      key: String(p.workKey || p.eid || p.title),
      title: p.title,
      subtitle: `${p.year || '—'} · ${p.journalOrServer || 'Servidor Preprint'}`,
      decision: p.curationDecision,
    })),
    ...nonScopusWorks.map((p) => ({
      kind: 'non_scopus' as const,
      badge: 'OpenAlex / Regional USB',
      badgeTone: 'neutral' as const,
      key: String(p.workKey || p.eid || p.title),
      title: p.title,
      subtitle: `${p.year || '—'} · ${p.journalOrServer || 'Publicación'}`,
      decision: p.curationDecision,
    })),
    ...bookItems.map((b) => ({
      kind: 'book' as const,
      badge: 'Libro / Cap. Unisimón',
      badgeTone: 'primary' as const,
      key: String(b.bookId || b.isbn || b.title),
      title: b.title,
      subtitle: `${b.year || '—'} · ISBN ${b.isbn || 'S/N'} · Rol: ${b.role || 'Autor'}`,
      decision: b.curationDecision ?? null,
    })),
  ];

  const normalizeKind = (rawKind: string): CurationKind => {
    if (
      rawKind === 'scopus' ||
      rawKind === 'preprint' ||
      rawKind === 'non_scopus' ||
      rawKind === 'book'
    ) {
      return rawKind;
    }
    return 'scopus';
  };

  return (
    <MetrikResponsiveSheet
      open={true}
      onOpenChange={handleSheetOpenChange}
      eyebrow={
        mandatoryFirstLogin
          ? 'ACTIVACIÓN INICIAL DE CUENTA DOCENTE · UNISIMÓN'
          : 'CURADURÍA Y VERIFICACIÓN CIENTÍFICA UNISIMÓN'
      }
      title={`Hola, ${docenteName}`}
      description={
        mandatoryFirstLogin
          ? 'Configura tu contraseña privada y verifica las publicaciones indexadas a tu nombre con filiación Universidad Simón Bolívar.'
          : 'Valida tus obras asociadas, excluye homonimias o incorpora publicaciones con verificación automática en Scopus y OpenAlex.'
      }
      desktopClassName="sm:max-w-2xl lg:max-w-3xl"
      footer={
        <div className="w-full flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-3 border-t border-border">
          <div className="flex items-start gap-2 text-xs text-fg-muted min-w-0">
            <Building2
              className="size-4 shrink-0 text-primary mt-0.5"
              aria-hidden="true"
            />
            <span>
              Regla institucional activa: solo se procesa e incorpora producción con
              filiación verificada <strong className="text-fg">Universidad Simón Bolívar</strong>.
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
            {step === 'validate' ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                leftIcon={<Plus aria-hidden="true" />}
                onClick={() => setStep('include')}
              >
                Incluir Producción Faltante
              </Button>
            ) : null}

            {!mandatoryFirstLogin || pwdDone ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                loading={finishing}
                leftIcon={<Check aria-hidden="true" />}
                onClick={handleFinishWizard}
              >
                {mandatoryFirstLogin ? 'Finalizar y Abrir Mi Panel 360°' : 'Listo'}
              </Button>
            ) : null}
          </div>
        </div>
      }
    >
      {/* Stepper */}
      <div
        role="group"
        aria-label="Pasos de curaduría científica"
        className="w-full flex items-center gap-2 overflow-x-auto sm:flex-wrap pb-2 border-b border-border [-webkit-overflow-scrolling:touch] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {mandatoryFirstLogin ? (
          <Button
            type="button"
            size="sm"
            variant={step === 'password' ? 'secondary' : 'outline'}
            leftIcon={
              pwdDone ? (
                <CheckCircle2 aria-hidden="true" />
              ) : (
                <KeyRound aria-hidden="true" />
              )
            }
            onClick={() => {
              if (!pwdDone) setStep('password');
            }}
            className={cn(
              'shrink-0',
              step === 'password' && 'border-primary bg-primary-soft text-teal-800',
            )}
          >
            1. Cambiar Contraseña
          </Button>
        ) : null}

        <Button
          type="button"
          size="sm"
          disabled={mandatoryFirstLogin && !pwdDone}
          variant={step === 'validate' ? 'secondary' : 'outline'}
          leftIcon={<ShieldCheck aria-hidden="true" />}
          onClick={() => setStep('validate')}
          className={cn(
            'shrink-0 tabular-nums',
            step === 'validate' && 'border-primary bg-primary-soft text-teal-800',
          )}
        >
          {mandatoryFirstLogin ? '2.' : '1.'} Confirmar o Excluir ({allReviewList.length})
        </Button>

        <Button
          type="button"
          size="sm"
          disabled={mandatoryFirstLogin && !pwdDone}
          variant={step === 'include' ? 'secondary' : 'outline'}
          leftIcon={<Plus aria-hidden="true" />}
          onClick={() => setStep('include')}
          className={cn(
            'shrink-0',
            step === 'include' && 'border-primary bg-primary-soft text-teal-800',
          )}
        >
          {mandatoryFirstLogin ? '3.' : '2.'} Incluir Producción Unisimón
        </Button>
      </div>

      {/* Step 1: Password */}
      {step === 'password' ? (
        <Card className="rounded-xl">
          <CardHeader className="px-4 pt-4 pb-3 sm:px-5">
            <CardTitle className="font-display text-base font-semibold text-fg flex items-center gap-2">
              <KeyRound className="size-4 text-primary shrink-0" aria-hidden="true" />
              Crea tu contraseña personal
            </CardTitle>
            <CardDescription className="text-xs sm:text-sm text-fg-muted">
              Como es tu primer inicio de sesión institucional, reemplaza tu clave inicial
              (cédula) por una contraseña privada. En el siguiente paso podrás validar o
              incluir tu producción con filiación Unisimón.
            </CardDescription>
          </CardHeader>

          <CardContent className="px-4 pb-4 sm:px-5">
            <form onSubmit={handleSavePassword} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="wizard-new-password" required>
                  Nueva contraseña (mínimo 6 caracteres, distinta a tu cédula)
                </Label>
                <Input
                  id="wizard-new-password"
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Escribe tu nueva contraseña"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="wizard-confirm-password" required>
                  Confirmar nueva contraseña
                </Label>
                <Input
                  id="wizard-confirm-password"
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repite tu nueva contraseña"
                />
              </div>

              {pwdError ? (
                <Alert tone="danger">
                  <AlertDescription>{pwdError}</AlertDescription>
                </Alert>
              ) : null}

              <Button
                type="submit"
                variant="primary"
                fullWidth
                loading={pwdSaving}
                rightIcon={<ArrowRight aria-hidden="true" />}
              >
                {pwdSaving
                  ? 'Actualizando contraseña...'
                  : 'Guardar Contraseña y Continuar'}
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {/* Step 2: Validate / Exclude */}
      {step === 'validate' ? (
        <div className="space-y-4 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <h3 className="font-display text-base font-semibold text-fg flex items-center gap-2">
                <CheckCircle2
                  className="size-4 text-primary shrink-0"
                  aria-hidden="true"
                />
                <span>Verifica si esta producción con filiación Unisimón te pertenece</span>
              </h3>
              <p className="text-xs sm:text-sm text-fg-muted">
                Si alguna publicación o libro aparece por homonimia y{' '}
                <strong className="text-fg">no es tuyo</strong>, haz clic en{' '}
                <strong className="text-fg">No es mía</strong> para enviarlo a validación del
                Administrador del Departamento de Publicaciones.
              </p>
            </div>

            {allReviewList.length > 0 ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                loading={confirmingAll}
                leftIcon={<CheckCircle2 aria-hidden="true" />}
                onClick={handleConfirmAllVisible}
                className="shrink-0"
              >
                {confirmingAll ? 'Confirmando...' : 'Confirmar todas y pasar a Incluir'}
              </Button>
            ) : null}
          </div>

          {allReviewList.length === 0 ? (
            <EmptyState
              icon={<ShieldCheck aria-hidden="true" />}
              title="Aún no hay publicaciones cargadas automáticamente"
              description="Pasa al siguiente paso para conectar tu Google Scholar u ORCID, o incluir tus artículos por DOI."
              action={
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  leftIcon={<Plus aria-hidden="true" />}
                  onClick={() => setStep('include')}
                >
                  Ir a Incluir Producción
                </Button>
              }
            />
          ) : (
            <div className="space-y-2 max-h-[24rem] overflow-y-auto pr-1">
              {allReviewList.map((it) => {
                const isBusy = busyKey === `${it.kind}:${it.key}`;
                const isConfirmed = it.decision === 'CONFIRMED';
                const isPendingExclusion = it.decision === 'PENDING_EXCLUSION';

                return (
                  <div
                    key={`${it.kind}:${it.key}`}
                    className={cn(
                      'w-full min-w-0 rounded-lg border p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3',
                      isConfirmed
                        ? 'border-primary/40 bg-primary-soft/25'
                        : isPendingExclusion
                          ? 'border-warning/45 bg-warning-soft/25'
                          : 'border-border bg-surface',
                    )}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={it.badgeTone} size="sm">
                          {it.badge}
                        </Badge>
                        {isConfirmed ? (
                          <Badge tone="success" size="sm">
                            Confirmada
                          </Badge>
                        ) : isPendingExclusion ? (
                          <Badge tone="warning" size="sm" dot>
                            En validación Admin
                          </Badge>
                        ) : null}
                      </div>
                      <div className="text-xs sm:text-sm font-semibold text-fg leading-snug break-words">
                        {it.title}
                      </div>
                      <div className="text-xs text-fg-muted break-words tabular-nums">
                        {it.subtitle}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {isPendingExclusion ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isBusy}
                          leftIcon={<RotateCcw aria-hidden="true" />}
                          onClick={() =>
                            handleCurateItem(it.kind, it.key, it.title, 'RESTORE')
                          }
                        >
                          Cancelar solicitud
                        </Button>
                      ) : (
                        <>
                          {!isConfirmed ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={isBusy}
                              leftIcon={<CheckCircle2 aria-hidden="true" />}
                              onClick={() =>
                                handleCurateItem(it.kind, it.key, it.title, 'CONFIRMED')
                              }
                            >
                              Es mía
                            </Button>
                          ) : null}

                          <Button
                            type="button"
                            variant="danger"
                            size="sm"
                            disabled={isBusy}
                            leftIcon={<XCircle aria-hidden="true" />}
                            onClick={() =>
                              handleCurateItem(it.kind, it.key, it.title, 'EXCLUDED')
                            }
                          >
                            No es mía
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {excludedItems.length > 0 && isAdmin ? (
            <div className="rounded-xl border border-warning/40 bg-warning-soft/40 p-3.5 space-y-2.5 min-w-0">
              <div className="text-xs font-semibold text-fg tabular-nums">
                Obras excluidas de tu perfil ({excludedItems.length}) — puedes restaurarlas
                si las retiraste por error:
              </div>
              <div className="space-y-2">
                {excludedItems.map((ex) => {
                  const exBusy = busyKey === `${ex.itemKind}:${ex.itemKey}`;
                  return (
                    <div
                      key={`${ex.itemKind}:${ex.itemKey}`}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2 min-w-0"
                    >
                      <span className="min-w-0 flex-1 text-xs font-medium text-fg break-words">
                        {ex.title}
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={exBusy}
                        leftIcon={<RotateCcw aria-hidden="true" />}
                        onClick={() =>
                          handleCurateItem(
                            normalizeKind(ex.itemKind),
                            ex.itemKey,
                            ex.title,
                            'RESTORE',
                          )
                        }
                        className="shrink-0"
                      >
                        Restaurar
                      </Button>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Step 3: Include & Sync */}
      {step === 'include' ? (
        <div className="space-y-4 min-w-0">
          {/* Bloque 1: Verificación e inclusión instantánea por DOI / EID / Título */}
          <Card className="rounded-xl border-primary/40 bg-primary-soft/20">
            <CardHeader className="px-4 pt-4 pb-2.5 sm:px-5">
              <CardTitle className="font-display text-sm sm:text-base font-semibold text-fg flex items-center gap-2">
                <Sparkles
                  className="size-4 text-primary shrink-0"
                  aria-hidden="true"
                />
                <span>
                  Incluir Artículo o Preprint con Verificación Automática Unisimón
                </span>
              </CardTitle>
              <CardDescription className="text-xs text-fg-muted">
                Pega el <strong className="text-fg">DOI</strong> (ej.{' '}
                <code className="font-mono text-[11px]">10.3390/...</code>), el{' '}
                <strong className="text-fg">EID de Scopus</strong> o el{' '}
                <strong className="text-fg">título exacto</strong>. El sistema cruza en tiempo real
                con Scopus y OpenAlex, verifica tu autoría con filiación Universidad Simón
                Bolívar y captura nuevos <code className="font-mono text-[11px]">Scopus AU-ID</code>.
              </CardDescription>
            </CardHeader>

            <CardContent className="px-4 pb-4 sm:px-5 space-y-3">
              <form
                onSubmit={handleVerifyAndInclude}
                className="flex flex-col sm:flex-row gap-2 min-w-0"
              >
                <Input
                  value={workQuery}
                  onChange={(e) => setWorkQuery(e.target.value)}
                  placeholder="Pega aquí el DOI, enlace https://doi.org/... o título completo"
                  aria-label="DOI, enlace o título de tu publicación Unisimón"
                  className="flex-1 bg-surface min-w-0"
                />
                <Button
                  type="submit"
                  variant="primary"
                  loading={verifyingWork}
                  disabled={!workQuery.trim()}
                  leftIcon={<Sparkles aria-hidden="true" />}
                  className="shrink-0"
                >
                  {verifyingWork
                    ? 'Verificando en Scopus / OpenAlex...'
                    : 'Verificar e Incluir'}
                </Button>
              </form>

              {verifyFeedback ? (
                <Alert tone={verifyFeedback.ok ? 'success' : 'danger'}>
                  <AlertDescription>{verifyFeedback.text}</AlertDescription>
                </Alert>
              ) : null}
            </CardContent>
          </Card>

          {/* Bloque 2: Cruce automático de perfiles Google Scholar y ORCID */}
          <Card className="rounded-xl">
            <CardHeader className="px-4 pt-4 pb-2.5 sm:px-5">
              <CardTitle className="font-display text-sm sm:text-base font-semibold text-fg flex items-center gap-2">
                <Globe className="size-4 text-info shrink-0" aria-hidden="true" />
                <span>
                  Conectar y Cruzar Perfil de Google Scholar y ORCID (Solo Filiación Unisimón)
                </span>
              </CardTitle>
              <CardDescription className="text-xs text-fg-muted">
                Si tienes varios perfiles en Scopus o preprints en Google Scholar/ORCID, pega
                aquí tus enlaces. El motor cosecha DOIs y títulos, filtra los publicados con
                filiación <strong className="text-fg">Universidad Simón Bolívar</strong> y unifica tus{' '}
                <code className="font-mono text-[11px]">Scopus ID</code>.
              </CardDescription>
            </CardHeader>

            <CardContent className="px-4 pb-4 sm:px-5 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5 min-w-0">
                  <Label htmlFor="wizard-scholar-url">URL Perfil Google Scholar</Label>
                  <Input
                    id="wizard-scholar-url"
                    value={scholarInput}
                    onChange={(e) => setScholarDraft(e.target.value)}
                    placeholder="https://scholar.google.com/citations?user=..."
                  />
                </div>
                <div className="space-y-1.5 min-w-0">
                  <Label htmlFor="wizard-orcid-id">ORCID Institucional</Label>
                  <Input
                    id="wizard-orcid-id"
                    value={orcidInput}
                    onChange={(e) => setOrcidDraft(e.target.value)}
                    placeholder="https://orcid.org/0000-0000-0000-0000"
                  />
                </div>
              </div>

              <div>
                <Button
                  type="button"
                  variant="secondary"
                  loading={syncingScholar}
                  leftIcon={<RefreshCw aria-hidden="true" />}
                  onClick={handleSyncScholarAndOrcid}
                >
                  {syncingScholar
                    ? 'Cruzando Google Scholar, ORCID, OpenAlex y Scopus...'
                    : 'Ejecutar Cruce Automático Unisimón'}
                </Button>
              </div>

              {syncFeedback ? (
                <Alert tone={syncFeedback.ok ? 'success' : 'danger'}>
                  <AlertDescription>{syncFeedback.text}</AlertDescription>
                </Alert>
              ) : null}
            </CardContent>
          </Card>
        </div>
      ) : null}
    </MetrikResponsiveSheet>
  );
}

export default function DocenteFirstLoginWizard(props: WizardProps) {
  if (!props.isOpen) return null;

  const instanceKey = `${
    props.mandatoryFirstLogin ? 'mandatory' : props.initialStep || 'include'
  }::${props.docId}`;

  return <WizardInstance key={instanceKey} {...props} />;
}
