'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Check,
  Copy,
  Database,
  ExternalLink,
  FileJson,
  KeyRound,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Webhook,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Input,
  Label,
  MetrikKpiStrip,
  MetrikLoadingState,
  MetrikPageHeader,
  MetrikPageShell,
  MetrikSectionCard,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  toast,
  type MetrikKpiItem,
} from '@/components/ui/metrik-patterns';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';

interface ApiKeyRow {
  id: string;
  label: string;
  partner_name: string;
  key_prefix: string;
  scopes: string[];
  rate_limit_per_minute: number;
  active: boolean;
  expires_at: string | null;
  last_used_at: string | null;
  total_calls: number;
  created_by_email: string | null;
  revoked_at: string | null;
  created_at: string;
}

interface ApiAuditLogRow {
  id: string;
  partner_name: string;
  method: string;
  endpoint: string;
  query_summary: string | null;
  status_code: number;
  records_count: number;
  duration_ms: number;
  created_at: string;
}

interface InboundBatchRow {
  id: string;
  partner_name: string;
  dataset_kind: string;
  dry_run: boolean;
  received_count: number;
  applied_count: number;
  skipped_count: number;
  created_at: string;
}

interface RecommendedInboundApi {
  datasetKind: string;
  priority: string;
  title: string;
  suggestedEndpointFromMetrik: string;
  pushToSigedEndpoint: string;
  keyFields: string[];
  dataQualityImpactOnSiged: string;
}

interface CompletenessMetric {
  count: number;
  pct: number;
  requested_from_metrik?: boolean;
}

interface CompletenessSummary {
  total_researchers: number;
  with_orcid: CompletenessMetric;
  with_scopus_auid_verified: CompletenessMetric;
  with_group_code: CompletenessMetric;
  with_academic_program: CompletenessMetric;
  with_cvlac_id: CompletenessMetric;
  with_contract_window: CompletenessMetric;
}

interface OutboundCatalogItem {
  id: string;
  method: 'GET';
  path: string;
  sampleQuery: string;
  scope: string;
  title: string;
  description: string;
}

const OUTBOUND_ENDPOINTS: OutboundCatalogItem[] = [
  {
    id: 'publications',
    method: 'GET',
    path: '/api/v1/metrik/publications',
    sampleQuery: '?source=all&year=2026&limit=10',
    scope: 'read:supports',
    title: 'Base de Datos de Publicaciones Científicas (Scopus AF-ID + Artículos OJS)',
    description:
      'Consulta directa sobre las tablas de publicaciones institucionales en Scopus (EID, DOI, título, revista, cuartil SCImago, citas, AU-ID, sede, facultad, apoyo APC/ENAGO) y artículos OJS de las 5 revistas.',
  },
  {
    id: 'books',
    method: 'GET',
    path: '/api/v1/metrik/books',
    sampleQuery: '?limit=5&include_chapters=true',
    scope: 'read:books',
    title: 'Libros y Capítulos — Ediciones Universidad Simón Bolívar',
    description:
      'Catálogo certificado del Sello Editorial con ISBN digital/impreso, DOI, URI Repositorio Bonga, tipología Minciencias, facultad, capítulos y coautores normalizados con cédula y ORCID.',
  },
  {
    id: 'journals',
    method: 'GET',
    path: '/api/v1/metrik/journals',
    sampleQuery: '',
    scope: 'read:journals',
    title: 'Las 5 Revistas Científicas Institucionales (OJS · SCImago · Publindex)',
    description:
      'Métricas vigentes e históricas (SJR, CiteScore, índice h) e indexaciones activas de Psicogente, Educación y Humanismo, Desarrollo Gerencial, Investigación e Innovación en Ingenierías y Justicia.',
  },
  {
    id: 'supports',
    method: 'GET',
    path: '/api/v1/metrik/editorial-supports',
    sampleQuery: '?kind=all&year=2025&limit=5',
    scope: 'read:supports',
    title: 'Apoyos Editoriales a Artículos (APC · ENAGO · Compilatio · Recuperación AF-ID)',
    description:
      'Ejecución financiera y trazabilidad de pagos APC conciliados con EID/DOI Scopus, órdenes de traducción científica ENAGO, revisiones de similitud y casos en gestión de filiación AF-ID.',
  },
  {
    id: 'certificates',
    method: 'GET',
    path: '/api/v1/metrik/certificates',
    sampleQuery: '?limit=5',
    scope: 'read:certificates',
    title: 'Certificados y Avales Bibliográficos Firmados (QR)',
    description:
      'Constancias y avales emitidos para medición Minciencias y acreditación CNA, diferenciando Sello Propio frente a Editorial Externa con enlace público de verificación.',
  },
  {
    id: 'quality',
    method: 'GET',
    path: '/api/v1/metrik/researchers-quality',
    sampleQuery: '?only_gaps=true&limit=5',
    scope: 'read:quality_diff',
    title: 'Diagnóstico de Calidad Maestra Docente (Data Quality Diff)',
    description:
      'Directorio de investigadores con sus AU-ID Scopus depurados contra homónimos, métricas h/i10 Unisimón y vector explícito de brechas (quality_gaps) listo para enriquecimiento automático desde Metri-K.',
  },
];

export default function MetrikApiGovernancePage() {
  const { profile, loading: authLoading } = useAuth();
  const canManageKeys =
    profile?.role === 'admin' ||
    profile?.email?.toLowerCase() === 'jorge.navarro@unisimon.edu.co';
  const isAdmin =
    canManageKeys ||
    profile?.role === 'vicerrector' ||
    profile?.email?.toLowerCase() === 'luis.ortizo@unisimon.edu.co';

  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('outbound');
  const [keys, setKeys] = useState<ApiKeyRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<ApiAuditLogRow[]>([]);
  const [inboundBatches, setInboundBatches] = useState<InboundBatchRow[]>([]);
  const [completeness, setCompleteness] = useState<CompletenessSummary | null>(null);
  const [recommendedApis, setRecommendedApis] = useState<RecommendedInboundApi[]>([]);

  const [createOpen, setCreateOpen] = useState(false);
  const [creatingKey, setCreatingKey] = useState(false);
  const [newKeyLabel, setNewKeyLabel] = useState('Conector Producción Metri-K');
  const [newKeyRate, setNewKeyRate] = useState('120');
  const [revealedPlaintextKey, setRevealedPlaintextKey] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [testingEndpointId, setTestingEndpointId] = useState<string | null>(null);
  const [liveProbeOutput, setLiveProbeOutput] = useState<{
    endpoint: string;
    status: number;
    json: string;
  } | null>(null);

  const [runningDryRun, setRunningDryRun] = useState(false);
  const [dryRunOutput, setDryRunOutput] = useState<string | null>(null);

  const loadConsoleData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/settings/metrik-keys', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        toast.error(data?.error || 'No fue posible cargar la consola de interoperabilidad.');
        setLoading(false);
        return;
      }
      setKeys(data.keys || []);
      setAuditLogs(data.auditLogs || []);
      setInboundBatches(data.inboundBatches || []);
      setCompleteness(data.completenessSummary || null);
      setRecommendedApis(data.recommendedInboundApis || []);
    } catch {
      toast.error('Error de red cargando configuración de API Metri-K.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading || !isAdmin) return;
    const id = window.setTimeout(() => {
      void loadConsoleData();
    }, 0);
    return () => window.clearTimeout(id);
  }, [authLoading, isAdmin, loadConsoleData]);

  const copyText = async (id: string, text: string, label = 'Copiado al portapapeles') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      toast.success(label);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      toast.error('No se pudo copiar automáticamente.');
    }
  };

  const handleCreateApiKey = async () => {
    setCreatingKey(true);
    try {
      const res = await fetch('/api/settings/metrik-keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          label: newKeyLabel.trim() || 'Conector Producción Metri-K',
          partnerName: 'Metri-K Unisimón',
          rateLimitPerMinute: Number(newKeyRate) || 120,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        toast.error(data?.error || 'Error generando credencial API.');
        setCreatingKey(false);
        return;
      }
      setRevealedPlaintextKey(data.plaintextKey);
      setCreateOpen(false);
      setActiveTab('keys');
      toast.success('Llave API M2M generada. Cópiala ahora (solo se muestra una vez).');
      await loadConsoleData();
    } catch {
      toast.error('Error de conexión creando llave API.');
    } finally {
      setCreatingKey(false);
    }
  };

  const handleRevokeKey = useCallback(
    async (id: string, prefix: string) => {
      try {
        const res = await fetch(`/api/settings/metrik-keys?id=${encodeURIComponent(id)}`, {
          method: 'DELETE',
        });
        const data = await res.json();
        if (!res.ok || !data?.ok) {
          toast.error(data?.error || 'No se pudo revocar la credencial.');
          return;
        }
        toast.success(`Credencial ${prefix} revocada inmediatamente.`);
        await loadConsoleData();
      } catch {
        toast.error('Error revocando credencial.');
      }
    },
    [loadConsoleData]
  );

  const handleLiveProbe = async (item: OutboundCatalogItem) => {
    setTestingEndpointId(item.id);
    const fullUrl = `${item.path}${item.sampleQuery}`;
    try {
      const res = await fetch(fullUrl, { cache: 'no-store' });
      const payload = await res.json();
      setLiveProbeOutput({
        endpoint: `GET ${fullUrl}`,
        status: res.status,
        json: JSON.stringify(payload, null, 2).slice(0, 3800),
      });
      toast.success(`Respuesta HTTP ${res.status} verificada en vivo.`);
      void loadConsoleData();
    } catch {
      toast.error('Error probando el endpoint.');
    } finally {
      setTestingEndpointId(null);
    }
  };

  const handleSimulateInboundDryRun = async () => {
    setRunningDryRun(true);
    try {
      const samplePayload = {
        dataset_kind: 'researcher_contracts',
        dry_run: true,
        records: [
          {
            doc_id: '26666928',
            contract_status: 'ACTIVO',
            hire_date: '2016-02-01',
            campus: 'Barranquilla',
            metrik_person_id: 'MK-USB-26666928',
          },
          {
            doc_id: '1047375149',
            contract_status: 'ACTIVO',
            hire_date: '2018-08-01',
            campus: 'Barranquilla',
            metrik_person_id: 'MK-USB-1047375149',
          },
        ],
      };
      const res = await fetch('/api/v1/metrik/ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(samplePayload),
      });
      const data = await res.json();
      setDryRunOutput(JSON.stringify(data, null, 2));
      toast.success('Simulación dry_run procesada sin alterar tablas maestras.');
      void loadConsoleData();
    } catch {
      toast.error('No fue posible ejecutar la simulación dry_run.');
    } finally {
      setRunningDryRun(false);
    }
  };

  const kpis = useMemo<MetrikKpiItem[]>(() => {
    if (!completeness) return [];
    return [
      {
        id: 'kpi-orcid',
        label: 'ORCID VERIFICADO',
        value: `${completeness.with_orcid.pct}%`,
        hint: `${completeness.with_orcid.count} de ${completeness.total_researchers} docentes`,
        badge: { text: 'SIGED', tone: 'primary' },
      },
      {
        id: 'kpi-scopus-auid',
        label: 'SCOPUS AU-ID SANEADO',
        value: `${completeness.with_scopus_auid_verified.count}`,
        hint: `${completeness.with_scopus_auid_verified.pct}% del padrón · 0 homónimos`,
        badge: { text: 'Auditado', tone: 'success' },
      },
      {
        id: 'kpi-contract-window',
        label: 'VENTANA CONTRACTUAL',
        value: `${completeness.with_contract_window.pct}%`,
        hint: 'Meta 100 % vía API Metri-K / SI2',
        badge: {
          text: completeness.with_contract_window.count > 0 ? 'Sincronizado' : 'Solicitado P0',
          tone: completeness.with_contract_window.count > 0 ? 'info' : 'warning',
        },
      },
      {
        id: 'kpi-cvlac',
        label: 'CÓDIGO CVLAC SCIENTI',
        value: `${completeness.with_cvlac_id.pct}%`,
        hint: 'Meta 100 % vía API Metri-K',
        badge: {
          text: completeness.with_cvlac_id.count > 0 ? 'Sincronizado' : 'Solicitado P0',
          tone: completeness.with_cvlac_id.count > 0 ? 'info' : 'warning',
        },
      },
    ];
  }, [completeness]);

  const keyColumns = useMemo<ColumnDef<ApiKeyRow>[]>(
    () => [
      {
        accessorKey: 'label',
        header: 'Credencial / Sistema',
        cell: ({ row }) => (
          <div className="min-w-0">
            <div className="font-medium text-fg truncate">{row.original.label}</div>
            <div className="font-mono text-xs text-fg-muted">{row.original.key_prefix}</div>
          </div>
        ),
      },
      {
        accessorKey: 'active',
        header: 'Estado',
        cell: ({ row }) =>
          row.original.active && !row.original.revoked_at ? (
            <Badge tone="success" size="sm" dot>
              Activa
            </Badge>
          ) : (
            <Badge tone="danger" size="sm">
              Revocada
            </Badge>
          ),
      },
      {
        accessorKey: 'rate_limit_per_minute',
        header: 'Cuota / min',
        cell: ({ row }) => (
          <span className="font-mono text-xs tabular-nums">
            {row.original.rate_limit_per_minute} req/min
          </span>
        ),
      },
      {
        accessorKey: 'total_calls',
        header: 'Llamadas',
        cell: ({ row }) => (
          <span className="font-mono text-xs tabular-nums">
            {Number(row.original.total_calls || 0).toLocaleString('es-CO')}
          </span>
        ),
      },
      {
        accessorKey: 'last_used_at',
        header: 'Último uso',
        cell: ({ row }) => (
          <span className="text-xs text-fg-muted tabular-nums">
            {row.original.last_used_at
              ? new Date(row.original.last_used_at).toLocaleString('es-CO')
              : 'Sin consumo aún'}
          </span>
        ),
      },
      {
        id: 'actions',
        header: 'Acción',
        cell: ({ row }) =>
          canManageKeys && row.original.active && !row.original.revoked_at ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              leftIcon={<Trash2 className="size-3.5 text-danger" aria-hidden="true" />}
              onClick={() => void handleRevokeKey(row.original.id, row.original.key_prefix)}
            >
              Revocar
            </Button>
          ) : null,
      },
    ],
    [canManageKeys, handleRevokeKey]
  );

  const auditColumns = useMemo<ColumnDef<ApiAuditLogRow>[]>(
    () => [
      {
        accessorKey: 'created_at',
        header: 'Fecha / Hora',
        cell: ({ row }) => (
          <span className="font-mono text-xs text-fg-muted tabular-nums">
            {new Date(row.original.created_at).toLocaleString('es-CO')}
          </span>
        ),
      },
      {
        accessorKey: 'method',
        header: 'Método',
        cell: ({ row }) => (
          <Badge tone={row.original.method === 'POST' ? 'info' : 'primary'} size="sm">
            {row.original.method}
          </Badge>
        ),
      },
      {
        accessorKey: 'endpoint',
        header: 'Endpoint',
        cell: ({ row }) => (
          <div className="min-w-0">
            <div className="font-mono text-xs text-fg truncate">{row.original.endpoint}</div>
            {row.original.query_summary ? (
              <div className="font-mono text-[11px] text-fg-subtle truncate">
                {row.original.query_summary}
              </div>
            ) : null}
          </div>
        ),
      },
      {
        accessorKey: 'partner_name',
        header: 'Consumidor',
        cell: ({ row }) => <span className="text-xs text-fg">{row.original.partner_name}</span>,
      },
      {
        accessorKey: 'records_count',
        header: 'Registros',
        cell: ({ row }) => (
          <span className="font-mono text-xs tabular-nums">{row.original.records_count}</span>
        ),
      },
      {
        accessorKey: 'duration_ms',
        header: 'Latencia',
        cell: ({ row }) => (
          <span className="font-mono text-xs text-fg-muted tabular-nums">
            {row.original.duration_ms} ms
          </span>
        ),
      },
    ],
    []
  );

  if (authLoading) {
    return (
      <MetrikPageShell>
        <MetrikLoadingState kpiCount={4} rows={5} />
      </MetrikPageShell>
    );
  }

  if (!isAdmin) {
    return (
      <MetrikPageShell>
        <EmptyState
          icon={<ShieldAlert className="size-6 text-danger" aria-hidden="true" />}
          title="Acceso restringido a Jefatura"
          description="El gobierno de llaves API M2M e interoperabilidad con Metri-K es exclusivo de Administración de SIGED."
          action={
            <Button asChild variant="outline" size="sm">
              <Link href="/settings">Volver a Configuración</Link>
            </Button>
          }
        />
      </MetrikPageShell>
    );
  }

  const originUrl = typeof window !== 'undefined' ? window.location.origin : 'https://pubmanager-unisimon.vercel.app';

  return (
    <MetrikPageShell>
      <MetrikPageHeader
        eyebrow="GOBIERNO DE DATOS E INTEROPERABILIDAD · SIGED UNISIMÓN"
        badgeText="API REST v1 · OpenAPI 3.1"
        badgeTone="primary"
        title="Interoperabilidad Bidireccional SIGED ↔ Metri-K"
        description="Canal M2M autenticado por SHA-256 para que Metri-K consuma nuestra producción editorial certificada y nos provea los maestros institucionales que elevan la calidad de datos en SIGED."
        actions={
          <>
            <Button
              asChild
              variant="ghost"
              size="sm"
              leftIcon={<ArrowLeft className="size-4" aria-hidden="true" />}
            >
              <Link href="/settings">Configuración</Link>
            </Button>
            <Button
              asChild
              variant="outline"
              size="sm"
              leftIcon={<FileJson className="size-4" aria-hidden="true" />}
              rightIcon={<ExternalLink className="size-3.5" aria-hidden="true" />}
            >
              <a href="/api/v1/metrik/openapi.json" target="_blank" rel="noreferrer">
                OpenAPI 3.1 JSON
              </a>
            </Button>
            {canManageKeys ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                leftIcon={<Plus className="size-4" aria-hidden="true" />}
                onClick={() => setCreateOpen(true)}
              >
                Emitir llave API
              </Button>
            ) : null}
          </>
        }
      />

      {loading ? (
        <MetrikLoadingState kpiCount={4} rows={5} />
      ) : (
        <div className="space-y-5">
          {kpis.length > 0 ? <MetrikKpiStrip items={kpis} /> : null}

          {revealedPlaintextKey ? (
            <Alert tone="success">
              <AlertTitle>Nueva llave API generada para Metri-K (cópiala ahora)</AlertTitle>
              <AlertDescription>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface p-2.5">
                  <code className="font-mono text-xs text-fg break-all">{revealedPlaintextKey}</code>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    leftIcon={
                      copiedId === 'new-key' ? (
                        <Check className="size-3.5" aria-hidden="true" />
                      ) : (
                        <Copy className="size-3.5" aria-hidden="true" />
                      )
                    }
                    onClick={() =>
                      void copyText(
                        'new-key',
                        revealedPlaintextKey,
                        'Llave API copiada. Guárdala en el gestor de secretos de Metri-K.'
                      )
                    }
                  >
                    Copiar llave
                  </Button>
                </div>
                <p className="mt-1.5 text-xs text-fg-muted">
                  Por seguridad criptográfica, SIGED solo almacena el hash SHA-256 en PostgreSQL y no volverá a mostrar el texto plano.
                </p>
              </AlertDescription>
            </Alert>
          ) : null}

          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <TabsList variant="underline">
              <TabsTrigger value="outbound">1. API Saliente (SIGED → Metri-K)</TabsTrigger>
              <TabsTrigger value="inbound">2. Maestros Solicitados (Metri-K → SIGED)</TabsTrigger>
              <TabsTrigger value="keys">
                3. Llaves M2M ({keys.filter((k) => k.active && !k.revoked_at).length})
              </TabsTrigger>
              <TabsTrigger value="audit">4. Auditoría ({auditLogs.length})</TabsTrigger>
            </TabsList>

            {/* TAB 1: OUTBOUND ENDPOINTS */}
            <TabsContent value="outbound" className="space-y-4 pt-4">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {OUTBOUND_ENDPOINTS.map((ep) => {
                  const curlCmd = `curl -H "Authorization: Bearer siged_mk_TU_LLAVE" "${originUrl}${ep.path}${ep.sampleQuery}"`;
                  return (
                    <Card key={ep.id} className="flex flex-col justify-between">
                      <CardHeader className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Badge tone="primary" size="sm">
                              {ep.method}
                            </Badge>
                            <code className="font-mono text-xs font-semibold text-fg">
                              {ep.path}
                            </code>
                          </div>
                          <Badge tone="neutral" size="sm">
                            {ep.scope}
                          </Badge>
                        </div>
                        <CardTitle>{ep.title}</CardTitle>
                        <CardDescription>{ep.description}</CardDescription>
                      </CardHeader>
                      <CardFooter className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          leftIcon={
                            copiedId === ep.id ? (
                              <Check className="size-3.5" aria-hidden="true" />
                            ) : (
                              <Copy className="size-3.5" aria-hidden="true" />
                            )
                          }
                          onClick={() => void copyText(ep.id, curlCmd, 'Comando cURL copiado')}
                        >
                          Copiar cURL
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          loading={testingEndpointId === ep.id}
                          leftIcon={<Play className="size-3.5" aria-hidden="true" />}
                          onClick={() => void handleLiveProbe(ep)}
                        >
                          Probar en vivo
                        </Button>
                      </CardFooter>
                    </Card>
                  );
                })}
              </div>

              {liveProbeOutput ? (
                <MetrikSectionCard
                  title={`Respuesta verificada: ${liveProbeOutput.endpoint}`}
                  description={`HTTP ${liveProbeOutput.status} · Muestra real devuelta por SIGED`}
                  actions={
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setLiveProbeOutput(null)}
                    >
                      Cerrar vista
                    </Button>
                  }
                >
                  <pre className="max-h-80 overflow-auto rounded-lg border border-border bg-surface-muted p-3 font-mono text-xs text-fg">
                    {liveProbeOutput.json}
                  </pre>
                </MetrikSectionCard>
              ) : null}
            </TabsContent>

            {/* TAB 2: INBOUND DATA QUALITY CONTRACT FROM METRI-K */}
            <TabsContent value="inbound" className="space-y-4 pt-4">
              <Alert tone="info">
                <AlertTitle>
                  Arquitectura de Calidad Maestra: ¿Qué APIs nos conviene recibir de Metri-K?
                </AlertTitle>
                <AlertDescription>
                  SIGED ya dejó habilitado el receptor{' '}
                  <code className="font-mono text-xs">POST /api/v1/metrik/ingest</code> con simulación{' '}
                  <code className="font-mono text-xs">dry_run: true</code> para recibir estos 5 maestros institucionales desde Metri-K / SI2 y llevar nuestra calidad de datos al 100 %.
                </AlertDescription>
              </Alert>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {recommendedApis.map((item) => (
                  <Card key={item.datasetKind} className="flex flex-col justify-between">
                    <CardHeader className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Badge
                          tone={item.priority.startsWith('P0') ? 'primary' : 'info'}
                          size="sm"
                        >
                          {item.priority}
                        </Badge>
                        <code className="font-mono text-xs text-fg-muted">{item.datasetKind}</code>
                      </div>
                      <CardTitle>{item.title}</CardTitle>
                      <CardDescription>{item.dataQualityImpactOnSiged}</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-2 pt-0">
                      <div className="text-xs font-medium text-fg">Campos clave del contrato:</div>
                      <div className="flex flex-wrap gap-1.5">
                        {item.keyFields.map((kf) => (
                          <span
                            key={kf}
                            className="rounded-md border border-border bg-surface-muted px-2 py-0.5 font-mono text-[11px] text-fg"
                          >
                            {kf}
                          </span>
                        ))}
                      </div>
                    </CardContent>
                    <CardFooter className="border-t border-border pt-2.5 text-xs text-fg-muted font-mono truncate">
                      {item.pushToSigedEndpoint}
                    </CardFooter>
                  </Card>
                ))}
              </div>

              <MetrikSectionCard
                title="Simulador en Vivo del Receptor Entrante (POST /api/v1/metrik/ingest · dry_run)"
                description="Ejecuta una prueba real del webhook de ingesta contractual sin escribir cambios permanentes en la base de datos."
                actions={
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    loading={runningDryRun}
                    leftIcon={<Webhook className="size-3.5" aria-hidden="true" />}
                    onClick={() => void handleSimulateInboundDryRun()}
                  >
                    Ejecutar simulación dry_run
                  </Button>
                }
              >
                {dryRunOutput ? (
                  <pre className="max-h-64 overflow-auto rounded-lg border border-border bg-surface-muted p-3 font-mono text-xs text-fg">
                    {dryRunOutput}
                  </pre>
                ) : (
                  <p className="text-sm text-fg-muted">
                    Haz clic en «Ejecutar simulación dry_run» para validar la conciliación automática por cédula y correo institucional.
                  </p>
                )}
              </MetrikSectionCard>
            </TabsContent>

            {/* TAB 3: API KEYS */}
            <TabsContent value="keys" className="space-y-4 pt-4">
              <MetrikSectionCard
                title="Credenciales M2M Emitidas (Hash SHA-256)"
                description="Cada llave posee alcances granulares, cuota por minuto y revocación instantánea."
                actions={
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    leftIcon={<RefreshCw className="size-3.5" aria-hidden="true" />}
                    onClick={() => void loadConsoleData()}
                  >
                    Actualizar
                  </Button>
                }
              >
                {keys.length === 0 ? (
                  <EmptyState
                    icon={<KeyRound className="size-6 text-fg-muted" aria-hidden="true" />}
                    title="Aún no se han emitido llaves API externas"
                    description="Genera la primera credencial M2M para entregarla al equipo de ingeniería de Metri-K."
                    action={
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        leftIcon={<Plus className="size-4" aria-hidden="true" />}
                        onClick={() => setCreateOpen(true)}
                      >
                        Emitir primera llave API
                      </Button>
                    }
                  />
                ) : (
                  <MetrikDataTable
                    columns={keyColumns}
                    data={keys}
                    filterColumn="label"
                    filterPlaceholder="Filtrar credencial..."
                    pageSize={10}
                  />
                )}
              </MetrikSectionCard>
            </TabsContent>

            {/* TAB 4: AUDIT LOGS & INBOUND BATCHES */}
            <TabsContent value="audit" className="space-y-4 pt-4">
              <MetrikSectionCard
                title="Bitácora de Consumo M2M y Pruebas de Interoperabilidad"
                description="Registro trazable de cada consulta saliente y lote entrante procesado por SIGED."
              >
                {auditLogs.length === 0 ? (
                  <EmptyState
                    icon={<Database className="size-6 text-fg-muted" aria-hidden="true" />}
                    title="Sin llamadas registradas todavía"
                    description="Usa «Probar en vivo» en la pestaña 1 para verificar cualquier endpoint y registrar la primera traza."
                  />
                ) : (
                  <MetrikDataTable
                    columns={auditColumns}
                    data={auditLogs}
                    filterColumn="endpoint"
                    filterPlaceholder="Filtrar por endpoint..."
                    pageSize={15}
                  />
                )}
              </MetrikSectionCard>

              {inboundBatches.length > 0 ? (
                <MetrikSectionCard
                  title={`Lotes de Ingesta Recibidos (${inboundBatches.length})`}
                  description="Historial de sincronizaciones entrantes Metri-K → SIGED (incluyendo simulaciones dry_run)."
                >
                  <div className="space-y-2">
                    {inboundBatches.map((b) => (
                      <div
                        key={b.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface p-3 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <Badge tone={b.dry_run ? 'warning' : 'success'} size="sm">
                            {b.dry_run ? 'DRY-RUN' : 'APLICADO'}
                          </Badge>
                          <span className="font-mono font-semibold text-fg">{b.dataset_kind}</span>
                          <span className="text-fg-muted">· {b.partner_name}</span>
                        </div>
                        <div className="font-mono text-fg-muted tabular-nums">
                          Recibidos: {b.received_count} · Aplicados: {b.applied_count} · Omitidos:{' '}
                          {b.skipped_count} · {new Date(b.created_at).toLocaleString('es-CO')}
                        </div>
                      </div>
                    ))}
                  </div>
                </MetrikSectionCard>
              ) : null}
            </TabsContent>
          </Tabs>
        </div>
      )}

      {/* DIALOG: CREATE API KEY */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Emitir nueva llave API para Metri-K</DialogTitle>
            <DialogDescription>
              Se generará una credencial de 256 bits con prefijo{' '}
              <code className="font-mono text-xs">siged_mk_</code> habilitada para lectura editorial e ingesta de maestros.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="mk-key-label" required>
                Etiqueta identificadora
              </Label>
              <Input
                id="mk-key-label"
                value={newKeyLabel}
                onChange={(e) => setNewKeyLabel(e.target.value)}
                placeholder="Ej. Conector Producción Metri-K"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="mk-key-rate">Límite de peticiones por minuto</Label>
              <Input
                id="mk-key-rate"
                type="number"
                min={20}
                max={600}
                value={newKeyRate}
                onChange={(e) => setNewKeyRate(e.target.value)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancelar
            </Button>
            <Button
              type="button"
              variant="primary"
              loading={creatingKey}
              onClick={() => void handleCreateApiKey()}
            >
              Generar llave segura
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </MetrikPageShell>
  );
}
