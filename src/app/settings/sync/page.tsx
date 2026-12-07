'use client';

import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  RefreshCw,
  Upload,
  ExternalLink,
  Globe,
  GraduationCap,
  BookOpen,
  Library,
  Building2,
  FileSpreadsheet,
  ShieldAlert,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  EmptyState,
  MetrikKpiStrip,
  MetrikLoadingState,
  MetrikPageHeader,
  MetrikPageShell,
  toast,
  type MetrikKpiItem,
} from '@/components/ui/metrik-patterns';

interface SyncHubConnectors {
  scopus?: {
    updatedAt?: string | null;
    totalDocs?: number;
    currentYearDocs?: number;
  };
  googleScholar?: {
    updatedAt?: string | null;
    journalsCount?: number;
    providerMode?: string;
  };
  ojs?: {
    updatedAt?: string | null;
    journalsSynced?: number;
    totalArticles?: number;
  };
  bonga?: {
    totalBooks?: number;
    linkedToBonga?: number;
    dualIsbnBooks?: number;
  };
  scienti?: {
    updatedAt?: string | null;
    groupsCount?: number;
  };
  camlibro?: {
    updatedAt?: string | null;
    totalRecords?: number;
    directIsbnMatches?: number;
    siblingPairedCount?: number;
  };
  scimago?: {
    status?: string;
    year?: string | number;
    updatedAt?: string | null;
    nextExpectedWindow?: string;
    totalJournals?: number;
    downloadUrl?: string;
  };
}

interface SyncHubStatus {
  connectors?: SyncHubConnectors;
}

function fmtDate(iso?: string | null): string {
  if (!iso) return 'Sin registro previo';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' });
}

export default function DataSyncHubPage() {
  const { profile, loading: authLoading } = useAuth();
  const [hub, setHub] = useState<SyncHubStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    tone: 'success' | 'danger';
    message: string;
  } | null>(null);

  const camlibroInputRef = useRef<HTMLInputElement | null>(null);
  const scimagoInputRef = useRef<HTMLInputElement | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/live-sync?action=sync-hub-status', { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as SyncHubStatus;
        setHub(data);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (profile && profile.role !== 'admin' && profile.role !== 'vicerrector') return;
    const timer = window.setTimeout(() => {
      void loadStatus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [profile, loadStatus]);

  const runSyncAction = async (key: string, action: string, label: string) => {
    try {
      setBusyKey(key);
      setBanner(null);
      const res = await fetch('/api/live-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (res.ok) {
        const msg =
          action === 'sync-all-live-apis'
            ? `Sincronización maestra completada: Scopus (${Number(data.scopusDocs || 0).toLocaleString('es-CO')} docs), ${data.journalsProcessed} revistas (OJS + Scopus + Google Scholar), Bonga (${data.bongaNewBooks} nuevos / ${data.bongaUpdatedBooks} actualizados) y Scienti (${data.scientiGroups} grupos).`
            : `${label} sincronizado correctamente.`;
        setBanner({ tone: 'success', message: msg });
        toast.success(msg);
        await loadStatus();
      } else {
        const errMsg = `Error en ${label}: ${data.error || 'Intente nuevamente'}`;
        setBanner({ tone: 'danger', message: errMsg });
        toast.error(errMsg);
      }
    } catch {
      const netMsg = `Error de red al sincronizar ${label}.`;
      setBanner({ tone: 'danger', message: netMsg });
      toast.error(netMsg);
    } finally {
      setBusyKey(null);
    }
  };

  const handleUploadCsv = async (source: 'camlibro' | 'scimago', file: File) => {
    try {
      setBusyKey(source);
      setBanner(null);
      const fd = new FormData();
      fd.append('source', source);
      fd.append('file', file);
      const res = await fetch('/api/live-sync', { method: 'POST', body: fd });
      const data = await res.json();
      if (res.ok) {
        const msg =
          source === 'camlibro'
            ? `Cámara Colombiana del Libro actualizada (${Number(data.totalRecords).toLocaleString('es-CO')} ISBNs): ${data.directIsbnMatches} coincidencias directas, ${data.siblingPairedCount} pares ISBN Impreso / Digital vinculados por título y ${data.enrichedBooksCount} libros enriquecidos.`
            : `Catálogo Mundial SCImago ${data.scimagoYear} actualizado (${Number(data.totalScimagoJournals).toLocaleString('es-CO')} revistas) y cuartiles sincronizados.`;
        setBanner({ tone: 'success', message: msg });
        toast.success(msg);
        await loadStatus();
      } else {
        const errMsg = `Error procesando CSV: ${data.error || 'Archivo inválido'}`;
        setBanner({ tone: 'danger', message: errMsg });
        toast.error(errMsg);
      }
    } catch {
      const netMsg = 'Error de red subiendo el archivo CSV.';
      setBanner({ tone: 'danger', message: netMsg });
      toast.error(netMsg);
    } finally {
      setBusyKey(null);
      if (camlibroInputRef.current) camlibroInputRef.current.value = '';
      if (scimagoInputRef.current) scimagoInputRef.current.value = '';
    }
  };

  const c = hub?.connectors ?? {};
  const currentYear = new Date().getFullYear();

  const kpiItems = useMemo<MetrikKpiItem[]>(
    () => [
      {
        id: 'scopus',
        label: 'Producción Scopus AF-ID',
        value: Number(c.scopus?.totalDocs ?? 0).toLocaleString('es-CO'),
        hint: `${Number(c.scopus?.currentYearDocs ?? 0).toLocaleString('es-CO')} docs en ${currentYear}`,
        badge: { text: 'API Viva', tone: 'success' },
        icon: <Globe />,
      },
      {
        id: 'ojs',
        label: 'Portal OJS Unisimón',
        value: `${Number(c.ojs?.totalArticles ?? 0).toLocaleString('es-CO')} art.`,
        hint: `${c.ojs?.journalsSynced ?? 5} revistas científicas`,
        badge: { text: 'OJS + Crossref', tone: 'info' },
        icon: <BookOpen />,
      },
      {
        id: 'bonga',
        label: 'Repositorio Bonga',
        value: `${Number(c.bonga?.totalBooks ?? 0).toLocaleString('es-CO')} libros`,
        hint: `${c.bonga?.linkedToBonga ?? 0} con Handle · ${c.bonga?.dualIsbnBooks ?? 0} doble ISBN`,
        icon: <Library />,
      },
      {
        id: 'csv',
        label: 'Catálogos SCImago & ISBN',
        value: Number(c.scimago?.totalJournals ?? 0).toLocaleString('es-CO'),
        hint: `${Number(c.camlibro?.totalRecords ?? 0).toLocaleString('es-CO')} ISBNs Cámara del Libro`,
        icon: <FileSpreadsheet />,
      },
    ],
    [
      c.scopus?.totalDocs,
      c.scopus?.currentYearDocs,
      c.ojs?.totalArticles,
      c.ojs?.journalsSynced,
      c.bonga?.totalBooks,
      c.bonga?.linkedToBonga,
      c.bonga?.dualIsbnBooks,
      c.scimago?.totalJournals,
      c.camlibro?.totalRecords,
      currentYear,
    ],
  );

  if (authLoading) {
    return (
      <MetrikPageShell>
        <MetrikLoadingState kpiCount={4} rows={5} />
      </MetrikPageShell>
    );
  }

  if (profile && profile.role !== 'admin' && profile.role !== 'vicerrector') {
    return (
      <MetrikPageShell>
        <Card className="rounded-xl">
          <CardHeader>
            <EmptyState
              icon={<ShieldAlert aria-hidden="true" />}
              title="Acceso restringido"
              description="Solo el perfil Administrador puede gestionar los conectores maestros."
              action={
                <Button asChild variant="outline" size="sm" leftIcon={<ArrowLeft aria-hidden="true" />}>
                  <Link href="/settings">Volver a Configuración</Link>
                </Button>
              }
            />
          </CardHeader>
        </Card>
      </MetrikPageShell>
    );
  }

  return (
    <MetrikPageShell>
      <MetrikPageHeader
        eyebrow="Configuración · Conectores maestros"
        badgeText="7 fuentes integradas"
        badgeTone="primary"
        title="Centro de Sincronización de Bases de Datos"
        description="Panel maestro para actualizar las 5 fuentes conectadas por API (Scopus, Google Scholar, OJS, Bonga y Scienti) y las 2 bases oficiales anuales por archivo CSV."
        actions={
          <>
            <Button
              asChild
              variant="outline"
              size="sm"
              leftIcon={<ArrowLeft aria-hidden="true" />}
            >
              <Link href="/settings">Configuración general</Link>
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={busyKey === 'all'}
              disabled={busyKey !== null}
              leftIcon={<RefreshCw aria-hidden="true" />}
              onClick={() =>
                void runSyncAction('all', 'sync-all-live-apis', 'Todas las APIs en vivo')
              }
            >
              {busyKey === 'all'
                ? 'Sincronizando las 5 APIs...'
                : 'Sincronizar todas las APIs en 1 clic'}
            </Button>
          </>
        }
      />

      {banner !== null ? (
        <Alert tone={banner.tone}>
          <AlertDescription>{banner.message}</AlertDescription>
        </Alert>
      ) : null}

      {loading ? (
        <MetrikLoadingState kpiCount={4} rows={4} />
      ) : (
        <>
          <MetrikKpiStrip columns={4} items={kpiItems} />

          {/* SECCIÓN 1: 5 CONECTORES EN VIVO */}
          <section aria-label="Conectores en vivo por API" className="space-y-3 min-w-0">
            <div className="min-w-0">
              <div className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                Sección 01 · Sincronización en red
              </div>
              <h2 className="font-display text-lg sm:text-xl font-semibold text-fg mt-0.5">
                1. Conectores en Vivo por API / Red (5 fuentes)
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 min-w-0">
              {/* 1. Elsevier Scopus */}
              <Card className="flex flex-col justify-between rounded-xl min-w-0">
                <CardHeader className="px-4 pt-4 pb-3 sm:px-5 sm:pt-5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge tone="success" size="sm" dot>
                      Caché auto 12 h
                    </Badge>
                    <span className="font-mono text-[11px] text-fg-subtle tabular-nums">
                      {fmtDate(c.scopus?.updatedAt)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="size-8 rounded-lg bg-primary-soft/60 text-primary flex items-center justify-center shrink-0">
                      <Globe className="size-4" aria-hidden="true" />
                    </div>
                    <CardTitle className="font-display text-base font-semibold text-fg truncate">
                      Elsevier Scopus API
                    </CardTitle>
                  </div>
                  <CardDescription className="text-xs sm:text-sm text-fg-muted leading-relaxed">
                    Producción institucional Unisimón (
                    <code className="font-mono text-[11px] text-fg">AF-ID</code>), CiteScore /
                    Tracker y validación de DOIs.
                  </CardDescription>
                </CardHeader>

                <CardContent className="px-4 pb-3 sm:px-5">
                  <div className="rounded-lg bg-surface-muted/70 px-3 py-2 text-xs font-semibold text-fg tabular-nums">
                    {Number(c.scopus?.totalDocs ?? 0).toLocaleString('es-CO')} documentos totales ·{' '}
                    {Number(c.scopus?.currentYearDocs ?? 0).toLocaleString('es-CO')} en{' '}
                    {currentYear}
                  </div>
                </CardContent>

                <CardFooter className="px-4 pb-4 pt-2 sm:px-5 sm:pb-5 border-t border-border">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    loading={busyKey === 'scopus'}
                    disabled={busyKey !== null}
                    leftIcon={<RefreshCw aria-hidden="true" />}
                    onClick={() =>
                      void runSyncAction('scopus', 'scopus-benchmark', 'Elsevier Scopus')
                    }
                  >
                    {busyKey === 'scopus' ? 'Actualizando...' : 'Actualizar Scopus ahora'}
                  </Button>
                </CardFooter>
              </Card>

              {/* 2. Google Scholar */}
              <Card className="flex flex-col justify-between rounded-xl min-w-0">
                <CardHeader className="px-4 pt-4 pb-3 sm:px-5 sm:pt-5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge tone="success" size="sm" dot>
                      Caché auto 12 h
                    </Badge>
                    <span className="font-mono text-[11px] text-fg-subtle tabular-nums">
                      {fmtDate(c.googleScholar?.updatedAt)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="size-8 rounded-lg bg-info-soft text-info flex items-center justify-center shrink-0">
                      <GraduationCap className="size-4" aria-hidden="true" />
                    </div>
                    <CardTitle className="font-display text-base font-semibold text-fg truncate">
                      Google Scholar Citations
                    </CardTitle>
                  </div>
                  <CardDescription className="text-xs sm:text-sm text-fg-muted leading-relaxed">
                    Índice h Total, Índice h5 (Publindex), Índice i10 e histórico anual de citas de
                    las 5 revistas.
                  </CardDescription>
                </CardHeader>

                <CardContent className="px-4 pb-3 sm:px-5">
                  <div className="rounded-lg bg-surface-muted/70 px-3 py-2 text-xs font-semibold text-fg tabular-nums">
                    {c.googleScholar?.journalsCount ?? 0} perfiles oficiales sincronizados (
                    {c.googleScholar?.providerMode === 'serpapi'
                      ? 'SerpApi'
                      : 'Perfil público directo'}
                    )
                  </div>
                </CardContent>

                <CardFooter className="px-4 pb-4 pt-2 sm:px-5 sm:pb-5 border-t border-border">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    loading={busyKey === 'scholar'}
                    disabled={busyKey !== null}
                    leftIcon={<RefreshCw aria-hidden="true" />}
                    onClick={() =>
                      void runSyncAction('scholar', 'sync-google-scholar', 'Google Scholar')
                    }
                  >
                    {busyKey === 'scholar' ? 'Actualizando...' : 'Actualizar Scholar ahora'}
                  </Button>
                </CardFooter>
              </Card>

              {/* 3. OJS + Crossref + Serial Scopus */}
              <Card className="flex flex-col justify-between rounded-xl min-w-0">
                <CardHeader className="px-4 pt-4 pb-3 sm:px-5 sm:pt-5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge tone="info" size="sm">
                      API OJS v1 + Crossref
                    </Badge>
                    <span className="font-mono text-[11px] text-fg-subtle tabular-nums">
                      {fmtDate(c.ojs?.updatedAt)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="size-8 rounded-lg bg-primary-soft/60 text-primary flex items-center justify-center shrink-0">
                      <BookOpen className="size-4" aria-hidden="true" />
                    </div>
                    <CardTitle className="font-display text-base font-semibold text-fg truncate">
                      Revistas OJS Unisimón
                    </CardTitle>
                  </div>
                  <CardDescription className="text-xs sm:text-sm text-fg-muted leading-relaxed">
                    Artículos nuevos publicados, envíos en revisión/rechazados, descargas PDF, SJR
                    y cuartiles.
                  </CardDescription>
                </CardHeader>

                <CardContent className="px-4 pb-3 sm:px-5">
                  <div className="rounded-lg bg-surface-muted/70 px-3 py-2 text-xs font-semibold text-fg tabular-nums">
                    {c.ojs?.journalsSynced ?? 5} revistas OJS ·{' '}
                    {Number(c.ojs?.totalArticles ?? 0).toLocaleString('es-CO')} artículos
                  </div>
                </CardContent>

                <CardFooter className="px-4 pb-4 pt-2 sm:px-5 sm:pb-5 border-t border-border">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    loading={busyKey === 'journals'}
                    disabled={busyKey !== null}
                    leftIcon={<RefreshCw aria-hidden="true" />}
                    onClick={() =>
                      void runSyncAction(
                        'journals',
                        'sync-unisimon-journals',
                        'OJS + Scopus + Scholar',
                      )
                    }
                  >
                    {busyKey === 'journals' ? 'Sincronizando...' : 'Sincronizar Revistas / OJS'}
                  </Button>
                </CardFooter>
              </Card>

              {/* 4. Repositorio Bonga */}
              <Card className="flex flex-col justify-between rounded-xl min-w-0">
                <CardHeader className="px-4 pt-4 pb-3 sm:px-5 sm:pt-5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge tone="info" size="sm">
                      API REST DSpace 7.6
                    </Badge>
                    <span className="font-mono text-[11px] text-fg-subtle">
                      bonga.unisimon.edu.co
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="size-8 rounded-lg bg-primary-soft/60 text-primary flex items-center justify-center shrink-0">
                      <Library className="size-4" aria-hidden="true" />
                    </div>
                    <CardTitle className="font-display text-base font-semibold text-fg truncate">
                      Repositorio Institucional Bonga
                    </CardTitle>
                  </div>
                  <CardDescription className="text-xs sm:text-sm text-fg-muted leading-relaxed">
                    Importa nuevos libros publicados y completa Handles oficiales (
                    <code className="font-mono text-[11px] text-fg">20.500.12442/...</code>).
                  </CardDescription>
                </CardHeader>

                <CardContent className="px-4 pb-3 sm:px-5">
                  <div className="rounded-lg bg-surface-muted/70 px-3 py-2 text-xs font-semibold text-fg tabular-nums">
                    {c.bonga?.totalBooks ?? 0} libros · {c.bonga?.linkedToBonga ?? 0} con Handle
                    Bonga · {c.bonga?.dualIsbnBooks ?? 0} con doble ISBN
                  </div>
                </CardContent>

                <CardFooter className="px-4 pb-4 pt-2 sm:px-5 sm:pb-5 border-t border-border">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    loading={busyKey === 'bonga'}
                    disabled={busyKey !== null}
                    leftIcon={<RefreshCw aria-hidden="true" />}
                    onClick={() => void runSyncAction('bonga', 'sync-bonga-books', 'Repositorio Bonga')}
                  >
                    {busyKey === 'bonga' ? 'Sincronizando...' : 'Sincronizar Bonga'}
                  </Button>
                </CardFooter>
              </Card>

              {/* 5. Scienti Minciencias */}
              <Card className="flex flex-col justify-between rounded-xl min-w-0">
                <CardHeader className="px-4 pt-4 pb-3 sm:px-5 sm:pt-5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge tone="info" size="sm">
                      Institución 603
                    </Badge>
                    <span className="font-mono text-[11px] text-fg-subtle tabular-nums">
                      {fmtDate(c.scienti?.updatedAt)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="size-8 rounded-lg bg-info-soft text-info flex items-center justify-center shrink-0">
                      <Building2 className="size-4" aria-hidden="true" />
                    </div>
                    <CardTitle className="font-display text-base font-semibold text-fg truncate">
                      Scienti / GrupLAC Minciencias
                    </CardTitle>
                  </div>
                  <CardDescription className="text-xs sm:text-sm text-fg-muted leading-relaxed">
                    Grupos avalados Unisimón, categorización vigente (A1, A, B, C), líderes y
                    correos institucionales.
                  </CardDescription>
                </CardHeader>

                <CardContent className="px-4 pb-3 sm:px-5">
                  <div className="rounded-lg bg-surface-muted/70 px-3 py-2 text-xs font-semibold text-fg tabular-nums">
                    {c.scienti?.groupsCount ?? 46} grupos de investigación sincronizados
                  </div>
                </CardContent>

                <CardFooter className="px-4 pb-4 pt-2 sm:px-5 sm:pb-5 border-t border-border">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    loading={busyKey === 'scienti'}
                    disabled={busyKey !== null}
                    leftIcon={<RefreshCw aria-hidden="true" />}
                    onClick={() =>
                      void runSyncAction('scienti', 'sync-scienti-groups', 'Scienti Minciencias')
                    }
                  >
                    {busyKey === 'scienti' ? 'Sincronizando...' : 'Sincronizar Scienti'}
                  </Button>
                </CardFooter>
              </Card>
            </div>
          </section>

          {/* SECCIÓN 2: 2 BASES OFICIALES POR ARCHIVO CSV */}
          <section aria-label="Bases oficiales por archivo CSV" className="space-y-3 min-w-0">
            <div className="min-w-0">
              <div className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                Sección 02 · Catálogos anuales
              </div>
              <h2 className="font-display text-lg sm:text-xl font-semibold text-fg mt-0.5">
                2. Bases Oficiales por Archivo CSV Descargable (2 fuentes)
              </h2>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
              {/* 6. Cámara Colombiana del Libro */}
              <Card className="flex flex-col justify-between rounded-xl min-w-0">
                <CardHeader className="px-4 pt-4 pb-3 sm:px-5 sm:pt-5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge tone="neutral" size="sm">
                      Archivo pipe CSV (|)
                    </Badge>
                    <span className="font-mono text-[11px] text-fg-subtle tabular-nums">
                      {fmtDate(c.camlibro?.updatedAt)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="size-8 rounded-lg bg-primary-soft/60 text-primary flex items-center justify-center shrink-0">
                      <FileSpreadsheet className="size-4" aria-hidden="true" />
                    </div>
                    <CardTitle className="font-display text-base font-semibold text-fg">
                      Cámara Colombiana del Libro (
                      <code className="font-mono text-xs text-fg">Libros ISBN.csv</code>)
                    </CardTitle>
                  </div>
                  <CardDescription className="text-xs sm:text-sm text-fg-muted leading-relaxed">
                    Cruza los ISBN impresos y digitales registrados por la editorial, enriquece
                    metadatos técnicos y enlaza automáticamente pares{' '}
                    <strong className="font-semibold text-fg">ISBN Impreso / ISBN Digital</strong>{' '}
                    por título exacto.
                  </CardDescription>
                </CardHeader>

                <CardContent className="px-4 pb-3 sm:px-5">
                  <div className="rounded-lg bg-surface-muted/70 px-3 py-2 text-xs font-semibold text-fg tabular-nums">
                    {Number(c.camlibro?.totalRecords ?? 0).toLocaleString('es-CO')} ISBNs cargados ·{' '}
                    {c.camlibro?.directIsbnMatches ?? 0} directos ·{' '}
                    {c.camlibro?.siblingPairedCount ?? 0} pares hermanos enlazados
                  </div>
                </CardContent>

                <CardFooter className="px-4 pb-4 pt-2 sm:px-5 sm:pb-5 border-t border-border flex flex-wrap items-center gap-2">
                  <input
                    ref={camlibroInputRef}
                    type="file"
                    accept=".csv,.txt"
                    className="sr-only"
                    aria-label="Subir archivo Libros ISBN.csv"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleUploadCsv('camlibro', file);
                    }}
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    loading={busyKey === 'camlibro'}
                    disabled={busyKey !== null}
                    leftIcon={<Upload aria-hidden="true" />}
                    onClick={() => camlibroInputRef.current?.click()}
                  >
                    {busyKey === 'camlibro' ? 'Procesando ISBNs...' : 'Subir Libros ISBN.csv'}
                  </Button>
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    rightIcon={<ExternalLink aria-hidden="true" />}
                  >
                    <a
                      href="https://camlibro.com.co"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Portal Cámara del Libro
                    </a>
                  </Button>
                </CardFooter>
              </Card>

              {/* 7. Catálogo Mundial SCImago */}
              <Card className="flex flex-col justify-between rounded-xl min-w-0">
                <CardHeader className="px-4 pt-4 pb-3 sm:px-5 sm:pt-5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge
                      tone={c.scimago?.status === 'up_to_date' ? 'success' : 'warning'}
                      size="sm"
                      dot
                    >
                      Edición {c.scimago?.year ?? '—'}
                    </Badge>
                    <span className="font-mono text-[11px] text-fg-subtle tabular-nums">
                      {fmtDate(c.scimago?.updatedAt)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="size-8 rounded-lg bg-warning-soft text-amber-800 flex items-center justify-center shrink-0">
                      <Globe className="size-4" aria-hidden="true" />
                    </div>
                    <CardTitle className="font-display text-base font-semibold text-fg">
                      Catálogo Mundial SCImago (
                      <code className="font-mono text-xs text-fg">scimagojr.csv</code>)
                    </CardTitle>
                  </div>
                  <CardDescription className="text-xs sm:text-sm text-fg-muted leading-relaxed">
                    Índice mundial de cuartiles SJR (Q1–Q4) para evaluar APC, detector de revistas
                    depredadoras y revistas institucionales. Se actualiza 1 vez al año (
                    {c.scimago?.nextExpectedWindow ?? 'Mayo – Junio'}).
                  </CardDescription>
                </CardHeader>

                <CardContent className="px-4 pb-3 sm:px-5">
                  <div className="rounded-lg bg-surface-muted/70 px-3 py-2 text-xs font-semibold text-fg tabular-nums">
                    {Number(c.scimago?.totalJournals ?? 0).toLocaleString('es-CO')} revistas
                    indexadas en la nube
                  </div>
                </CardContent>

                <CardFooter className="px-4 pb-4 pt-2 sm:px-5 sm:pb-5 border-t border-border flex flex-wrap items-center gap-2">
                  <input
                    ref={scimagoInputRef}
                    type="file"
                    accept=".csv"
                    className="sr-only"
                    aria-label="Subir archivo CSV anual SCImago"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleUploadCsv('scimago', file);
                    }}
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    loading={busyKey === 'scimago'}
                    disabled={busyKey !== null}
                    leftIcon={<Upload aria-hidden="true" />}
                    onClick={() => scimagoInputRef.current?.click()}
                  >
                    {busyKey === 'scimago' ? 'Indexando SCImago...' : 'Subir CSV Anual SCImago'}
                  </Button>
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    rightIcon={<ExternalLink aria-hidden="true" />}
                  >
                    <a
                      href={c.scimago?.downloadUrl || 'https://www.scimagojr.com/journalrank.php'}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Descargar en SCImago
                    </a>
                  </Button>
                </CardFooter>
              </Card>
            </div>
          </section>
        </>
      )}
    </MetrikPageShell>
  );
}
