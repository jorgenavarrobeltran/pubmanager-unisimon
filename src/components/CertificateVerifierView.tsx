'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Award,
  BookOpen,
  Building2,
  Calendar,
  Clock,
  ExternalLink,
  FileCheck2,
  Hash,
  QrCode,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import {
  Alert,
  AlertDescription,
  AlertTitle,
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
  MetrikKpiStrip,
  MetrikNativeShareButton,
  MetrikPageHeader,
  MetrikPageShell,
  MetrikShareViewButton,
  Separator,
  Skeleton,
  Spinner,
  type MetrikKpiItem,
} from '@/components/ui/metrik-patterns';

interface VerifiedCertificate {
  consecutiveNumber: string;
  verificationCode: string;
  status: string;
  isOfficiallySigned: boolean;
  hasSignedPdf: boolean;
  signedFileUrl: string | null;
  certificateLabel: string;
  productTitle: string;
  productBlock: string;
  originType: 'interno' | 'externo';
  editorial: string;
  titleReference: string;
  bookContainerTitle: string | null;
  authors: string;
  recipientName: string;
  isbnOrIssn: string | null;
  publicationYear: string | null;
  issueDate: string;
  signerName: string;
  signerRole: string;
  bongaUrl?: string | null;
}

function formatIssueDate(rawDate: string): string {
  if (!rawDate) return 'Registrado';
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(String(rawDate))
    ? `${rawDate}T12:00:00`
    : rawDate;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) return rawDate;
  return parsed.toLocaleDateString('es-CO', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export default function CertificateVerifierView({
  initialCode = '',
}: {
  initialCode?: string;
}) {
  const [query, setQuery] = useState(initialCode);
  const [loading, setLoading] = useState(Boolean(initialCode.trim()));
  const [cert, setCert] = useState<VerifiedCertificate | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [searchedOnce, setSearchedOnce] = useState(Boolean(initialCode.trim()));

  const runVerification = useCallback(async (codeToVerify: string) => {
    const clean = codeToVerify.trim();
    if (!clean) return;
    setLoading(true);
    setErrorMsg('');
    setCert(null);
    setSearchedOnce(true);

    try {
      const res = await fetch(
        `/api/public/verify-certificate?code=${encodeURIComponent(clean)}`,
      );
      const json: {
        valid?: boolean;
        error?: string;
        certificate?: VerifiedCertificate;
      } = await res.json();
      if (!res.ok || !json.valid || !json.certificate) {
        setErrorMsg(
          json.error || 'No se encontró ningún certificado con este código.',
        );
      } else {
        setCert(json.certificate);
      }
    } catch {
      setErrorMsg(
        'Error de conexión al consultar el registro oficial de certificados.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const clean = initialCode.trim();
    if (!clean) return;
    const timer = window.setTimeout(() => {
      setQuery(clean);
      void runVerification(clean);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [initialCode, runVerification]);

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void runVerification(query);
  };

  const formattedIssueDate = useMemo(
    () => (cert ? formatIssueDate(cert.issueDate) : ''),
    [cert],
  );

  const kpiItems = useMemo<MetrikKpiItem[]>(() => {
    if (!cert) return [];
    return [
      {
        id: 'consecutivo',
        label: 'Consecutivo Oficial',
        value: cert.consecutiveNumber || '—',
        hint: 'Registro único institucional',
        icon: <Hash aria-hidden="true" />,
      },
      {
        id: 'codigo_qr',
        label: 'Código QR Verificado',
        value: <span className="font-mono">{cert.verificationCode}</span>,
        badge: {
          text: cert.isOfficiallySigned ? 'Firmado' : 'En trámite',
          tone: cert.isOfficiallySigned ? 'success' : 'warning',
        },
      },
      {
        id: 'fecha_expedicion',
        label: 'Fecha de Expedición',
        value: formattedIssueDate,
        hint: cert.publicationYear
          ? `Vigencia obra: ${cert.publicationYear}`
          : 'Departamento de Publicaciones',
        icon: <Calendar aria-hidden="true" />,
      },
    ];
  }, [cert, formattedIssueDate]);

  const hasSignedPdfDownload = Boolean(
    cert && cert.hasSignedPdf && cert.signedFileUrl,
  );

  const directVerifyUrl =
    cert && typeof window !== 'undefined'
      ? `${window.location.origin}/verificar/${encodeURIComponent(cert.verificationCode)}`
      : undefined;

  const shareSummaryText = cert
    ? [
        `Constancia Oficial Verificada — Universidad Simón Bolívar`,
        `Consecutivo: ${cert.consecutiveNumber} (Código QR: ${cert.verificationCode})`,
        `Obra: ${cert.titleReference}`,
        `Autor(es): ${cert.authors}`,
        `Estado: ${cert.isOfficiallySigned ? 'Documento oficial firmado y vigente' : 'En trámite de firma institucional'}`,
      ].join('\n')
    : '';

  return (
    <MetrikPageShell>
      <div className="mx-auto w-full max-w-4xl min-w-0 space-y-4 sm:space-y-6">
        <MetrikPageHeader
          eyebrow="UNIVERSIDAD SIMÓN BOLÍVAR · DEPARTAMENTO DE PUBLICACIONES"
          badgeText="Validación Pública QR"
          badgeTone="primary"
          title="Verificación Oficial de Autenticidad de Certificados"
          description="Sistema público de validación en línea para certificaciones y avales bibliográficos conforme al Modelo de Medición de Minciencias."
          actions={
            <>
              <MetrikShareViewButton
                title="Verificador Oficial de Certificados — Unisimón"
                summaryText="Sistema público de validación en línea para certificaciones y avales bibliográficos — Universidad Simón Bolívar."
              />
              <Button
                asChild
                variant="outline"
                size="sm"
                leftIcon={<Award aria-hidden="true" />}
              >
                <Link href="/solicitar-certificado">Solicitar certificado</Link>
              </Button>
            </>
          }
        />

        {/* Buscador de Código QR o Consecutivo */}
        <Card className="w-full max-w-full min-w-0 rounded-xl">
          <CardContent className="p-4 sm:p-5">
            <form
              onSubmit={handleSubmit}
              className="flex flex-col sm:flex-row sm:items-end gap-3 min-w-0"
            >
              <div className="flex-1 min-w-0 space-y-1.5">
                <Label htmlFor="certificate-code-input">
                  Código QR de verificación o consecutivo oficial
                </Label>
                <div className="relative flex items-center min-w-0">
                  <Search
                    aria-hidden="true"
                    className="absolute left-3 size-4 text-fg-subtle pointer-events-none"
                  />
                  <Input
                    id="certificate-code-input"
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Ej. USB-2026-A8F4K2 o consecutivo oficial..."
                    autoComplete="off"
                    className="pl-9 pr-8 font-mono tabular-nums"
                  />
                  {query.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => setQuery('')}
                      aria-label="Limpiar código de verificación"
                      className="absolute right-2 inline-flex size-6 items-center justify-center rounded-sm text-fg-subtle transition-colors duration-fast hover:bg-surface-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <X className="size-3.5" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              </div>

              <Button
                type="submit"
                variant={hasSignedPdfDownload ? 'secondary' : 'primary'}
                loading={loading}
                disabled={loading || !query.trim()}
                leftIcon={<ShieldCheck aria-hidden="true" />}
                className="w-full sm:w-auto shrink-0"
              >
                Verificar certificado
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Estado de Carga */}
        {loading ? (
          <Card
            role="status"
            aria-busy="true"
            aria-live="polite"
            className="w-full max-w-full min-w-0 rounded-xl"
          >
            <CardContent className="p-5 sm:p-6 space-y-4">
              <div className="flex items-center gap-3 text-sm font-medium text-fg">
                <Spinner size="sm" />
                <span>Consultando registro oficial en tiempo real...</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
              </div>
              <Skeleton className="h-28 w-full" />
            </CardContent>
          </Card>
        ) : null}

        {/* Estado Inicial Vacío */}
        {!loading && !searchedOnce && !cert ? (
          <Card className="w-full max-w-full min-w-0 rounded-xl">
            <CardContent className="p-4 sm:p-6">
              <EmptyState
                icon={<QrCode aria-hidden="true" />}
                title="Ingrese o escanee el código de verificación"
                description="Digite el código alfanumérico impreso junto al QR de la constancia o su número consecutivo para consultar su vigencia, metadatos bibliográficos y firma oficial."
              />
            </CardContent>
          </Card>
        ) : null}

        {/* Estado de Error o No Encontrado */}
        {!loading && searchedOnce && errorMsg ? (
          <Alert
            tone="danger"
            icon={<ShieldAlert aria-hidden="true" />}
            className="items-start"
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 w-full min-w-0">
              <div className="min-w-0">
                <AlertTitle>Certificado no encontrado o código inválido</AlertTitle>
                <AlertDescription>{errorMsg}</AlertDescription>
              </div>
              {query.trim().length > 0 ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  leftIcon={<RotateCcw aria-hidden="true" />}
                  onClick={() => void runVerification(query)}
                  className="bg-surface shrink-0"
                >
                  Reintentar
                </Button>
              ) : null}
            </div>
          </Alert>
        ) : null}

        {/* Resultado Verificado */}
        {!loading && cert ? (
          <div className="space-y-4 min-w-0">
            <Alert
              tone={cert.isOfficiallySigned ? 'success' : 'warning'}
              icon={
                cert.isOfficiallySigned ? (
                  <ShieldCheck aria-hidden="true" />
                ) : (
                  <Clock aria-hidden="true" />
                )
              }
            >
              <AlertTitle>
                {cert.isOfficiallySigned
                  ? 'Documento oficial auténtico y vigente'
                  : 'Expediente en trámite de firma institucional'}
              </AlertTitle>
              <AlertDescription>
                {cert.isOfficiallySigned
                  ? 'La presente certificación reposa en el registro oficial del Departamento de Publicaciones de la Universidad Simón Bolívar y cuenta con respaldo documental firmado.'
                  : 'El expediente se encuentra registrado oficialmente y está surtiendo el proceso de firma institucional.'}
              </AlertDescription>
            </Alert>

            <MetrikKpiStrip items={kpiItems} columns={3} />

            <Card className="w-full max-w-full min-w-0 rounded-xl overflow-hidden">
              <CardHeader className="border-b border-border bg-surface-muted/40 px-4 py-4 sm:px-6 sm:py-5 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    tone={cert.isOfficiallySigned ? 'success' : 'warning'}
                    size="sm"
                    dot
                  >
                    {cert.isOfficiallySigned
                      ? 'Autenticidad verificada'
                      : 'En trámite de firma'}
                  </Badge>
                  <Badge
                    tone={cert.originType === 'interno' ? 'primary' : 'info'}
                    size="sm"
                  >
                    {cert.originType === 'interno'
                      ? 'Sello Unisimón'
                      : 'Editorial Externa Avalada'}
                  </Badge>
                  {cert.productBlock ? (
                    <Badge tone="neutral" size="sm">
                      {cert.productBlock}
                    </Badge>
                  ) : null}
                </div>

                <div className="min-w-0 space-y-1">
                  <CardTitle className="font-display text-lg sm:text-xl font-bold text-fg break-words">
                    {cert.productTitle}
                  </CardTitle>
                  <CardDescription className="text-xs sm:text-sm text-fg-muted">
                    {cert.certificateLabel}
                  </CardDescription>
                </div>

                {/* Acciones táctiles mobile-first (PDF firmado, Bonga, Compartir 1 toque) */}
                <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 pt-1">
                  {cert.hasSignedPdf && cert.signedFileUrl ? (
                    <Button
                      asChild
                      variant="primary"
                      size="sm"
                      leftIcon={<FileCheck2 aria-hidden="true" />}
                      rightIcon={<ExternalLink aria-hidden="true" />}
                      className="w-full sm:w-auto"
                    >
                      <a
                        href={cert.signedFileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Descargar PDF Oficial Firmado
                      </a>
                    </Button>
                  ) : null}

                  {cert.bongaUrl ? (
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      leftIcon={<BookOpen aria-hidden="true" />}
                      rightIcon={<ExternalLink aria-hidden="true" />}
                      className="w-full sm:w-auto bg-surface"
                    >
                      <a
                        href={cert.bongaUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Consultar en Repositorio Bonga
                      </a>
                    </Button>
                  ) : null}

                  <MetrikNativeShareButton
                    title={`Constancia Verificada ${cert.consecutiveNumber} — Unisimón`}
                    text={shareSummaryText}
                    url={directVerifyUrl}
                    label="Compartir constancia"
                    size="sm"
                    variant="secondary"
                    className="w-full sm:w-auto"
                  />
                </div>
              </CardHeader>

              <CardContent className="p-4 sm:p-6 space-y-5">
                {/* Obra / Producto Certificado */}
                <div className="space-y-1.5 min-w-0">
                  <div className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                    <BookOpen
                      className="size-3.5 text-primary shrink-0"
                      aria-hidden="true"
                    />
                    <span>Obra / Producto Certificado</span>
                  </div>
                  <p className="font-display text-base sm:text-lg font-semibold text-fg leading-snug break-words">
                    {cert.titleReference}
                  </p>
                  {cert.bookContainerTitle ? (
                    <p className="text-xs sm:text-sm text-fg-muted break-words">
                      <span className="font-semibold text-fg">
                        Libro contenedor:
                      </span>{' '}
                      {cert.bookContainerTitle}
                    </p>
                  ) : null}
                </div>

                <Separator />

                {/* Metadatos Bibliográficos y de Autoría */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 min-w-0">
                  <div className="space-y-1 min-w-0">
                    <div className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                      <User className="size-3.5 shrink-0" aria-hidden="true" />
                      <span>Autor(es) / Investigador(a)</span>
                    </div>
                    <div className="text-sm font-medium text-fg break-words">
                      {cert.authors}
                    </div>
                    {cert.recipientName &&
                    cert.recipientName.trim() !== cert.authors.trim() ? (
                      <div className="text-xs text-fg-muted break-words">
                        Expedido a favor de: {cert.recipientName}
                      </div>
                    ) : null}
                  </div>

                  <div className="space-y-1 min-w-0">
                    <div className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                      <Building2
                        className="size-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>Modalidad y Sello Editorial</span>
                    </div>
                    <div className="text-sm font-medium text-fg break-words">
                      {cert.editorial}
                    </div>
                  </div>

                  {cert.isbnOrIssn ? (
                    <div className="space-y-1 min-w-0">
                      <div className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                        Registro ISBN / ISSN / Depósito Legal
                      </div>
                      <div className="font-mono text-sm font-semibold text-fg tabular-nums break-words">
                        {cert.isbnOrIssn}
                      </div>
                    </div>
                  ) : null}

                  {cert.publicationYear ? (
                    <div className="space-y-1 min-w-0">
                      <div className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                        Año / Período de Publicación
                      </div>
                      <div className="font-mono text-sm font-semibold text-fg tabular-nums">
                        {cert.publicationYear}
                      </div>
                    </div>
                  ) : null}
                </div>

                {/* Autoridad Institucional Certificadora */}
                <div className="rounded-xl border border-border bg-surface-muted/50 p-4 flex items-start gap-3 min-w-0">
                  <Award
                    className="size-5 text-primary shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                      Autoridad Institucional Certificadora
                    </div>
                    <div className="font-display text-sm sm:text-base font-semibold text-fg break-words">
                      {cert.signerName}
                    </div>
                    <div className="text-xs sm:text-sm text-fg-muted break-words">
                      {cert.signerRole}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        ) : null}

        {/* Enlace de autoservicio para docentes Unisimón */}
        <div className="flex flex-wrap items-center justify-center gap-2 text-xs sm:text-sm text-fg-muted pt-1">
          <span>¿Eres docente o investigador(a) Unisimón?</span>
          <Button
            asChild
            variant="link"
            size="sm"
            rightIcon={<ArrowRight aria-hidden="true" />}
          >
            <Link href="/solicitar-certificado">
              Solicitar un certificado bibliográfico
            </Link>
          </Button>
        </div>
      </div>
    </MetrikPageShell>
  );
}
