'use client';

import { useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  LogOut,
  Mail,
  ShieldCheck,
  Users,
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
      // Silencioso en acción secundaria de toast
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
        policyVersion?: string;
      };

      if (!res.ok || !payload.ok) {
        setErrorMsg(
          payload.error ||
            'No fue posible registrar tu autorización. Verifica tu conexión e inténtalo nuevamente.'
        );
        setSubmitting(false);
        return;
      }

      await onAccepted();

      const shortHash = (payload.policySha256 || '').slice(0, 12).toUpperCase();
      if (isPilotAdmin) {
        toast.success(
          `Autorización Habeas Data registrada (v${CURRENT_PRIVACY_POLICY_VERSION})`,
          {
            description: shortHash
              ? `Constancia SHA-256 ${shortHash} guardada en Supabase. También puedes reabrir esta ventana desde Mi Perfil > Seguridad.`
              : 'Constancia electrónica guardada en Supabase.',
            duration: 12000,
            action: {
              label: 'Volver a ver modal',
              onClick: () => {
                void handleReopenPilotFromToast();
              },
            },
          }
        );
      } else {
        toast.success(
          `Autorización de tratamiento de datos registrada (v${CURRENT_PRIVACY_POLICY_VERSION})`
        );
      }
    } catch {
      setErrorMsg(
        'Error de red al registrar la constancia electrónica. Por favor intenta de nuevo.'
      );
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="siged-privacy-gate-title"
      className="metrik-scope min-h-[100dvh] w-full bg-bg text-fg flex items-center justify-center p-3 sm:p-6"
    >
      <Card className="w-full max-w-3xl rounded-xl border border-border bg-surface shadow-lg overflow-hidden">
        <CardContent className="p-4 sm:p-7 space-y-4 sm:space-y-5">
          {/* Cabezote institucional */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <SigedLogo className="size-10 rounded-lg" title="SIGED Unisimón" />
              <div className="min-w-0">
                <p className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle truncate">
                  {UNISIMON_LEGAL_ENTITY}
                </p>
                <p className="font-display text-sm font-semibold text-fg truncate">
                  SIGED · Protección de Datos Personales (Habeas Data)
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <Badge tone="primary" size="sm" dot>
                Ley 1581 de 2012 · v{doc.version}
              </Badge>
              {isPilotAdmin && PRIVACY_PILOT_ONLY_JORGE ? (
                <Badge tone="info" size="sm">
                  Piloto activo solo en tu perfil
                </Badge>
              ) : null}
            </div>
          </div>

          {/* Conmutador exclusivo de vista piloto para Jorge */}
          {isPilotAdmin ? (
            <div className="rounded-xl border border-border bg-surface-muted/60 p-3 sm:p-3.5 space-y-2.5">
              <div className="flex items-start gap-2 min-w-0">
                <Users
                  className="size-4 text-info shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <p className="text-xs leading-relaxed text-fg-muted">
                  <strong className="font-semibold text-fg">
                    Vista previa de Jefatura:
                  </strong>{' '}
                  ningún otro usuario ve aún esta ventana. Alterna aquí para revisar cómo se
                  presenta el texto jurídico a cada grupo antes de habilitarlo globalmente:
                </p>
              </div>

              <Tabs
                value={previewScope}
                onValueChange={(val) => {
                  setPreviewScope(val as PrivacyConsentScope);
                }}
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

              {previewScope !== actualScope ? (
                <p className="text-[11px] text-info font-medium">
                  Estás previsualizando la redacción para Docentes e Investigadores. Al pulsar
                  &laquo;Aceptar e ingresar&raquo;, tu constancia real se guardará con el alcance de
                  tu cargo (Jefatura / Administrador).
                </p>
              ) : null}
            </div>
          ) : null}

          {/* Título principal y ficha del titular autenticado */}
          <div className="space-y-2.5">
            <div className="space-y-1">
              <h1
                id="siged-privacy-gate-title"
                className="font-display text-lg sm:text-xl font-bold text-fg tracking-tight leading-snug"
              >
                {doc.title}
              </h1>
              <p className="text-xs sm:text-sm text-fg-muted">{doc.subtitle}</p>
            </div>

            <div className="rounded-lg border border-border bg-surface-muted/40 px-3 py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 text-xs">
              <div className="min-w-0 truncate">
                <span className="text-fg-muted">Usuario autenticado: </span>
                <strong className="font-semibold text-fg">
                  {profile.full_name || profile.email}
                </strong>{' '}
                <span className="font-mono text-[11px] text-fg-muted">
                  ({profile.email})
                </span>
              </div>
              <div className="shrink-0">
                <span className="text-fg-muted">Alcance: </span>
                <span className="font-medium text-fg">{doc.audienceLabel}</span>
              </div>
            </div>
          </div>

          {/* Cuerpo jurídico estructurado con desplazamiento interno */}
          <div
            tabIndex={0}
            aria-label="Cláusulas de tratamiento de datos personales y confidencialidad"
            className="rounded-xl border border-border bg-bg/70 max-h-[38dvh] sm:max-h-[42dvh] overflow-y-auto p-3.5 sm:p-5 space-y-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {doc.sections.map((section, idx) => (
              <div key={section.id} className="space-y-2">
                {idx > 0 ? <Separator /> : null}
                <div className={cn('space-y-1.5', idx > 0 && 'pt-2')}>
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-widest text-primary tabular-nums">
                      {section.number}
                    </span>
                    <h2 className="font-display text-sm sm:text-base font-semibold text-fg">
                      {section.heading}
                    </h2>
                  </div>

                  {section.paragraphs.map((paragraph, pIdx) => (
                    <p
                      key={`${section.id}-p-${pIdx}`}
                      className="text-xs sm:text-sm leading-relaxed text-fg-muted"
                    >
                      {paragraph}
                    </p>
                  ))}

                  {section.bullets && section.bullets.length > 0 ? (
                    <ul className="space-y-1.5 pt-1">
                      {section.bullets.map((bullet, bIdx) => (
                        <li
                          key={`${section.id}-b-${bIdx}`}
                          className="flex items-start gap-2 text-xs sm:text-sm leading-relaxed text-fg"
                        >
                          <CheckCircle2
                            className="size-3.5 text-primary shrink-0 mt-1"
                            aria-hidden="true"
                          />
                          <span>{bullet}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </div>
            ))}

            <Separator />

            <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-xs">
              <a
                href={`mailto:${UNISIMON_HABEAS_DATA_EMAIL}`}
                className="inline-flex items-center gap-1.5 font-medium text-info hover:underline"
              >
                <Mail className="size-3.5" aria-hidden="true" />
                <span>{UNISIMON_HABEAS_DATA_EMAIL}</span>
              </a>
              <a
                href={UNISIMON_OFFICIAL_PRIVACY_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-medium text-info hover:underline"
              >
                <span>Portal Oficial Universidad Simón Bolívar</span>
                <ExternalLink className="size-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>

          {errorMsg ? (
            <Alert tone="danger">
              <AlertDescription>{errorMsg}</AlertDescription>
            </Alert>
          ) : null}

          {/* Casilla de conducta inequívoca (desmarcada por defecto — exigencia SIC) */}
          <div
            className={cn(
              'rounded-xl border p-3.5 sm:p-4 space-y-2.5 transition-colors duration-fast',
              checked
                ? 'border-primary bg-primary-soft/35'
                : 'border-border-strong bg-surface'
            )}
          >
            <div className="flex items-start gap-3">
              <Checkbox
                id="siged-privacy-consent-checkbox"
                checked={checked}
                onCheckedChange={(val) => setChecked(val === true)}
                disabled={submitting}
                className="mt-0.5"
              />
              <Label
                htmlFor="siged-privacy-consent-checkbox"
                className="text-xs sm:text-sm font-medium leading-relaxed text-fg cursor-pointer"
              >
                {doc.checkboxDeclaration}
              </Label>
            </div>

            <div className="flex items-start gap-2 pl-7">
              <FileCheck2
                className="size-3.5 text-fg-subtle shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <p className="text-[11px] leading-relaxed text-fg-muted">
                {doc.auditFooterNotice}
              </p>
            </div>
          </div>

          {/* Botonera de decisión (máximo 1 botón primario según METRIK-UI-RULES) */}
          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5 pt-1">
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              leftIcon={<LogOut className="size-4" aria-hidden="true" />}
              onClick={() => {
                void onDeclineSignOut();
              }}
            >
              No aceptar y cerrar sesión
            </Button>

            <Button
              type="button"
              variant="primary"
              disabled={!checked || submitting}
              loading={submitting}
              leftIcon={<ShieldCheck className="size-4" aria-hidden="true" />}
              onClick={() => {
                void handleAccept();
              }}
            >
              Aceptar e ingresar a SIGED
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
