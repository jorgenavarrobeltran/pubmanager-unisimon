'use client';

import { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileCheck2,
  LogOut,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import SigedLogo from '@/components/SigedLogo';
import type { UserProfile } from '@/contexts/AuthContext';
import {
  CURRENT_PRIVACY_POLICY_VERSION,
  PRIVACY_PILOT_ONLY_JORGE,
  UNISIMON_HABEAS_DATA_EMAIL,
  UNISIMON_LEGAL_ENTITY,
  UNISIMON_OFFICIAL_PRIVACY_URL,
  getPrivacyPolicyDocument,
  isPrivacyPilotAdminEmail,
  resolvePrivacyConsentScope,
  type PrivacyConsentScope,
} from '@/lib/privacyPolicyMaster';
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Card,
  CardContent,
  Checkbox,
  Label,
  MetrikScrollableTabsList,
  Separator,
  Tabs,
  TabsTrigger,
  cn,
  toast,
} from '@/components/ui/metrik-patterns';

interface PrivacyConsentGateModalProps {
  profile: UserProfile;
  onAccepted: () => Promise<void>;
  onDeclineSignOut: () => Promise<void>;
}

export default function PrivacyConsentGateModal({
  profile,
  onAccepted,
  onDeclineSignOut,
}: PrivacyConsentGateModalProps) {
  const actualScope = resolvePrivacyConsentScope(profile.role);
  const isPilotAdmin = isPrivacyPilotAdminEmail(profile.email);
  const [previewScope, setPreviewScope] = useState<PrivacyConsentScope>(actualScope);
  const [showDetail, setShowDetail] = useState(false);
  const [checked, setChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeScope: PrivacyConsentScope = isPilotAdmin ? previewScope : actualScope;
  const doc = getPrivacyPolicyDocument(activeScope);

  const handleReopenPilotFromToast = async () => {
    try {
      const res = await fetch('/api/privacy-consent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reset_pilot_preview' }),
      });
      if (res.ok) {
        await onAccepted();
      }
    } catch {
      // Silencioso en acción rápida de toast
    }
  };

  const handleAccept = async () => {
    if (!checked || submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/privacy-consent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accepted: true,
          policyVersion: CURRENT_PRIVACY_POLICY_VERSION,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        policySha256?: string;
      };

      if (!res.ok || !payload.ok) {
        setErrorMsg(
          payload.error ||
            'No fue posible registrar tu autorización. Inténtalo nuevamente.'
        );
        setSubmitting(false);
        return;
      }

      await onAccepted();

      const shortHash = (payload.policySha256 || '').slice(0, 10).toUpperCase();
      if (isPilotAdmin) {
        toast.success(
          `Privacidad aceptada (v${CURRENT_PRIVACY_POLICY_VERSION})`,
          {
            description: shortHash
              ? `Huella SHA-256 ${shortHash}. Puedes reabrirla desde aquí o en Mi Perfil > Seguridad.`
              : 'Constancia guardada en Supabase.',
            duration: 10000,
            action: {
              label: 'Volver a ver',
              onClick: () => {
                void handleReopenPilotFromToast();
              },
            },
          }
        );
      } else {
        toast.success(
          `Autorización de privacidad registrada (v${CURRENT_PRIVACY_POLICY_VERSION})`
        );
      }
    } catch {
      setErrorMsg('Error de red al guardar tu aceptación. Intenta de nuevo.');
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="siged-privacy-gate-title"
      className="metrik-scope fixed inset-0 z-modal bg-slate-950/35 flex items-center justify-center p-3 sm:p-4"
    >
      <Card
        className={cn(
          'w-full rounded-xl border border-border bg-surface shadow-lg transition-all duration-base',
          showDetail ? 'max-w-2xl' : 'max-w-md'
        )}
      >
        <CardContent className="p-4 sm:p-5 space-y-3.5">
          {/* Cabezote mínimo */}
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <SigedLogo className="size-8 rounded-md" title="SIGED Unisimón" />
              <div className="min-w-0">
                <h1
                  id="siged-privacy-gate-title"
                  className="font-display text-sm sm:text-base font-bold text-fg tracking-tight truncate"
                >
                  Privacidad y Tratamiento de Datos
                </h1>
                <p className="text-[11px] text-fg-muted truncate">
                  Universidad Simón Bolívar · Ley 1581 de 2012
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {isPilotAdmin && PRIVACY_PILOT_ONLY_JORGE ? (
                <button
                  type="button"
                  onClick={() =>
                    setPreviewScope((prev) =>
                      prev === 'titular_y_encargado_confidencialidad'
                        ? 'titular_docente'
                        : 'titular_y_encargado_confidencialidad'
                    )
                  }
                  title="Alternar vista piloto entre Equipo/Directivos y Docentes"
                  className="inline-flex items-center rounded-full border border-border bg-surface-muted px-2 py-0.5 font-mono text-[10px] font-medium text-info hover:bg-info-soft transition-colors duration-fast cursor-pointer"
                >
                  {activeScope === 'titular_docente'
                    ? 'Piloto: Docente'
                    : 'Piloto: Equipo'}
                </button>
              ) : null}
              <Badge tone="neutral" size="sm" className="tabular-nums">
                v{doc.version}
              </Badge>
            </div>
          </div>

          {/* Resumen breve de 2-3 líneas + botón discreto para desplegar detalle */}
          <div className="space-y-2">
            <p className="text-xs sm:text-sm leading-relaxed text-fg-muted">
              {doc.shortSummary}
            </p>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                aria-expanded={showDetail}
                onClick={() => setShowDetail((prev) => !prev)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm cursor-pointer"
              >
                <span>
                  {showDetail
                    ? 'Ocultar detalle legal'
                    : 'Ver detalle completo y cláusulas'}
                </span>
                {showDetail ? (
                  <ChevronUp className="size-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="size-3.5" aria-hidden="true" />
                )}
              </button>

              <a
                href={`mailto:${UNISIMON_HABEAS_DATA_EMAIL}`}
                className="text-[11px] text-fg-subtle hover:text-info hover:underline"
              >
                {UNISIMON_HABEAS_DATA_EMAIL}
              </a>
            </div>
          </div>

          {/* Detalle completo desplegable solo bajo demanda */}
          {showDetail ? (
            <div className="space-y-3 pt-1">
              {isPilotAdmin ? (
                <Tabs
                  value={previewScope}
                  onValueChange={(val) =>
                    setPreviewScope(val as PrivacyConsentScope)
                  }
                >
                  <MetrikScrollableTabsList>
                    <TabsTrigger value="titular_y_encargado_confidencialidad">
                      1. Equipo, Directivos y Aliados (Tu perfil)
                    </TabsTrigger>
                    <TabsTrigger value="titular_docente">
                      2. Docentes e Investigadores
                    </TabsTrigger>
                  </MetrikScrollableTabsList>
                </Tabs>
              ) : null}

              <div
                tabIndex={0}
                aria-label="Detalle completo de política de tratamiento de datos y confidencialidad"
                className="rounded-lg border border-border bg-bg/70 max-h-[40dvh] overflow-y-auto p-3.5 space-y-3.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="space-y-0.5">
                  <p className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                    {UNISIMON_LEGAL_ENTITY}
                  </p>
                  <p className="font-display text-xs sm:text-sm font-semibold text-fg">
                    {doc.title}
                  </p>
                  <p className="text-[11px] text-fg-muted">
                    Alcance: {doc.audienceLabel} · Usuario:{' '}
                    {profile.full_name || profile.email}
                  </p>
                </div>

                {doc.sections.map((section) => (
                  <div key={section.id} className="space-y-1.5 pt-2 border-t border-border/70">
                    <div className="flex items-baseline gap-1.5">
                      <span className="font-mono text-[10px] font-semibold uppercase tracking-widest text-primary tabular-nums">
                        {section.number}
                      </span>
                      <h2 className="font-display text-xs sm:text-sm font-semibold text-fg">
                        {section.heading}
                      </h2>
                    </div>

                    {section.paragraphs.map((paragraph, pIdx) => (
                      <p
                        key={`${section.id}-p-${pIdx}`}
                        className="text-xs leading-relaxed text-fg-muted"
                      >
                        {paragraph}
                      </p>
                    ))}

                    {section.bullets && section.bullets.length > 0 ? (
                      <ul className="space-y-1 pt-0.5">
                        {section.bullets.map((bullet, bIdx) => (
                          <li
                            key={`${section.id}-b-${bIdx}`}
                            className="flex items-start gap-1.5 text-xs leading-relaxed text-fg"
                          >
                            <CheckCircle2
                              className="size-3 text-primary shrink-0 mt-1"
                              aria-hidden="true"
                            />
                            <span>{bullet}</span>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                ))}

                <Separator />

                <div className="space-y-2 text-[11px] text-fg-muted">
                  <div className="flex items-start gap-1.5">
                    <FileCheck2
                      className="size-3.5 text-fg-subtle shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <p className="leading-relaxed">{doc.auditFooterNotice}</p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <a
                      href={`mailto:${UNISIMON_HABEAS_DATA_EMAIL}`}
                      className="inline-flex items-center gap-1 font-medium text-info hover:underline"
                    >
                      <Mail className="size-3" aria-hidden="true" />
                      <span>{UNISIMON_HABEAS_DATA_EMAIL}</span>
                    </a>
                    <a
                      href={UNISIMON_OFFICIAL_PRIVACY_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-info hover:underline"
                    >
                      <span>Política Oficial Unisimón</span>
                      <ExternalLink className="size-3" aria-hidden="true" />
                    </a>
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {errorMsg ? (
            <Alert tone="danger">
              <AlertDescription>{errorMsg}</AlertDescription>
            </Alert>
          ) : null}

          {/* Casilla compacta de conducta inequívoca */}
          <div
            className={cn(
              'rounded-lg border px-3 py-2.5 flex items-start gap-2.5 transition-colors duration-fast',
              checked
                ? 'border-primary bg-primary-soft/35'
                : 'border-border bg-surface-muted/35'
            )}
          >
            <Checkbox
              id="siged-privacy-consent-checkbox"
              checked={checked}
              onCheckedChange={(val) => setChecked(val === true)}
              disabled={submitting}
              className="mt-0.5"
            />
            <Label
              htmlFor="siged-privacy-consent-checkbox"
              className="text-xs font-medium leading-snug text-fg cursor-pointer"
            >
              {showDetail ? doc.checkboxDeclaration : doc.shortCheckboxLabel}
            </Label>
          </div>

          {/* Acciones compactas (1 solo botón primario) */}
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={submitting}
              leftIcon={<LogOut className="size-3.5" aria-hidden="true" />}
              onClick={() => {
                void onDeclineSignOut();
              }}
            >
              Salir
            </Button>

            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={!checked || submitting}
              loading={submitting}
              leftIcon={<ShieldCheck className="size-3.5" aria-hidden="true" />}
              onClick={() => {
                void handleAccept();
              }}
            >
              Aceptar y continuar
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
