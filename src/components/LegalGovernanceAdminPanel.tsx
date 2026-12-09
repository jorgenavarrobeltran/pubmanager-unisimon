'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Download,
  Eye,
  FileCheck2,
  FileSpreadsheet,
  Lock,
  RefreshCw,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import {
  Badge,
  Button,
  MetrikErrorState,
  MetrikKpiStrip,
  MetrikResponsiveSheet,
  MetrikScrollableTabsList,
  MetrikSectionCard,
  Skeleton,
  Tabs,
  TabsContent,
  TabsTrigger,
  toast,
  type MetrikBadgeTone,
  type MetrikKpiItem,
} from '@/components/ui/metrik-patterns';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';
import { logExportDownload } from '@/lib/exportAuditClient';
import { downloadStyledInstitutionalWorkbook } from '@/lib/institutionalExcelStyler';

type LegalVaultTab = 'constancias' | 'descargas';

interface PrivacyConsentRow {
  id: string;
  user_id: string;
  email: string;
  full_name?: string | null;
  doc_id?: string | null;
  role: string;
  consent_scope: string;
  policy_version: string;
  policy_sha256: string;
  ip_address?: string | null;
  user_agent?: string | null;
  accepted_at: string;
}

interface AuditExportLogRow {
  id: string;
  user_id?: string | null;
  email: string;
  full_name?: string | null;
  doc_id?: string | null;
  role: string;
  module_key: string;
  export_format: string;
  file_name: string;
  row_count: number;
  filter_summary?: string | null;
  ip_address?: string | null;
  user_agent?: string | null;
  exported_at: string;
}

interface AuditVaultSummary {
  policyVersion: string;
  acceptedProfilesCount: number;
  totalConsentsCount: number;
  confidentialityConsentsCount: number;
  researcherConsentsCount: number;
  totalExportsCount: number;
  totalExportedRows: number;
  uniqueExportersCount: number;
  generatedAt: string;
}

interface AuditVaultPayload {
  summary?: AuditVaultSummary;
  privacyConsents?: PrivacyConsentRow[];
  exportLogs?: AuditExportLogRow[];
  error?: string;
}

const MODULE_LABELS: Record<string, string> = {
  apc: 'Fondo APC',
  traducciones: 'Traducciones ENAGO',
  docentes: 'Docentes 360',
  articulos: 'Artículos Metri-K',
  team: 'Equipo Editorial',
  reports: 'Informes Ejecutivos',
  scopus: 'Catálogo Scopus',
  finances: 'Finanzas DataWave',
  similitud: 'Similitud Compilatio',
  aprobaciones: 'Bandeja de Firmas y VoBo',
  editors_school: 'Escuela de Editores',
  mentorias: 'Mentorías Scienti',
  jornadas: 'Jornadas Investigativas',
  settings_legal_governance: 'Bóveda Legal / SIC',
};

function formatScopeLabel(scope: string): string {
  return scope === 'titular_docente'
    ? 'Titular Docente / Autor'
    : 'Titular + Confidencialidad';
}

function getScopeTone(scope: string): MetrikBadgeTone {
  return scope === 'titular_docente' ? 'info' : 'primary';
}

function formatDateTimeCO(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-CO');
}

export default function LegalGovernanceAdminPanel() {
  const [activeTab, setActiveTab] = useState<LegalVaultTab>('constancias');
  const [summary, setSummary] = useState<AuditVaultSummary | null>(null);
  const [consents, setConsents] = useState<PrivacyConsentRow[]>([]);
  const [exportLogs, setExportLogs] = useState<AuditExportLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedConsent, setSelectedConsent] = useState<PrivacyConsentRow | null>(null);
  const [selectedExportLog, setSelectedExportLog] = useState<AuditExportLogRow | null>(
    null,
  );

  useEffect(() => {
    let cancelled = false;

    async function loadInitialVault() {
      try {
        const res = await fetch('/api/audit-exports', { cache: 'no-store' });
        const json = (await res.json().catch(() => ({}))) as AuditVaultPayload;
        if (cancelled) return;
        if (!res.ok) {
          throw new Error(
            json.error ||
              'No fue posible consultar las evidencias de Habeas Data y Ley 1273.',
          );
        }
        setSummary(json.summary ?? null);
        setConsents(Array.isArray(json.privacyConsents) ? json.privacyConsents : []);
        setExportLogs(Array.isArray(json.exportLogs) ? json.exportLogs : []);
        setError(null);
      } catch (err) {
        if (cancelled) return;
        const msg =
          err instanceof Error
            ? err.message
            : 'Error de red consultando la bóveda legal.';
        setError(msg);
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadInitialVault();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const res = await fetch('/api/audit-exports', { cache: 'no-store' });
      const json = (await res.json().catch(() => ({}))) as AuditVaultPayload;
      if (!res.ok) {
        throw new Error(
          json.error ||
            'No fue posible consultar las evidencias de Habeas Data y Ley 1273.',
        );
      }
      setSummary(json.summary ?? null);
      setConsents(Array.isArray(json.privacyConsents) ? json.privacyConsents : []);
      setExportLogs(Array.isArray(json.exportLogs) ? json.exportLogs : []);
      setError(null);
      toast.success('Bóveda de constancias SHA-256 y bitácora Ley 1273 actualizada.');
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Error de red consultando la bóveda legal.';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const derivedSummary = useMemo(() => {
    let staffCount = 0;
    let docenteCount = 0;
    for (const c of consents) {
      if (c.consent_scope === 'titular_docente') docenteCount += 1;
      else staffCount += 1;
    }
    let exportedRows = 0;
    const exporters = new Set<string>();
    for (const e of exportLogs) {
      exportedRows += Number(e.row_count || 0);
      if (e.email) exporters.add(e.email.toLowerCase());
    }

    return {
      acceptedProfilesCount: summary?.acceptedProfilesCount ?? consents.length,
      totalConsentsCount: summary?.totalConsentsCount ?? consents.length,
      confidentialityConsentsCount: summary?.confidentialityConsentsCount ?? staffCount,
      researcherConsentsCount: summary?.researcherConsentsCount ?? docenteCount,
      totalExportsCount: summary?.totalExportsCount ?? exportLogs.length,
      totalExportedRows: summary?.totalExportedRows ?? exportedRows,
      uniqueExportersCount: summary?.uniqueExportersCount ?? exporters.size,
    };
  }, [summary, consents, exportLogs]);

  const kpiItems = useMemo<MetrikKpiItem[]>(
    () => [
      {
        id: 'aceptaciones-v2026',
        label: 'Aceptaciones v2026.1',
        value: derivedSummary.acceptedProfilesCount.toLocaleString('es-CO'),
        hint: `${derivedSummary.totalConsentsCount.toLocaleString('es-CO')} actas SHA-256 emitidas`,
        badge: { text: 'Ley 1581', tone: 'success' },
        icon: <ShieldCheck aria-hidden="true" />,
        active: activeTab === 'constancias',
        onClick: () => setActiveTab('constancias'),
      },
      {
        id: 'compromisos-confidencialidad',
        label: 'Compromisos Confidencialidad',
        value: derivedSummary.confidentialityConsentsCount.toLocaleString('es-CO'),
        hint: 'Equipo editorial, directivos y aliados',
        badge: { text: 'Reserva', tone: 'primary' },
        icon: <Lock aria-hidden="true" />,
        onClick: () => setActiveTab('constancias'),
      },
      {
        id: 'docentes-autorizados',
        label: 'Docentes Autorizados',
        value: derivedSummary.researcherConsentsCount.toLocaleString('es-CO'),
        hint: 'Investigadores y autores Unisimón',
        badge: { text: 'Titulares', tone: 'info' },
        icon: <UserCheck aria-hidden="true" />,
        onClick: () => setActiveTab('constancias'),
      },
      {
        id: 'descargas-ley-1273',
        label: 'Descargas Auditadas Ley 1273',
        value: derivedSummary.totalExportsCount.toLocaleString('es-CO'),
        hint: `${derivedSummary.totalExportedRows.toLocaleString('es-CO')} filas · ${derivedSummary.uniqueExportersCount.toLocaleString('es-CO')} cuentas`,
        badge: { text: 'Ley 1273', tone: 'warning' },
        icon: <Download aria-hidden="true" />,
        active: activeTab === 'descargas',
        onClick: () => setActiveTab('descargas'),
      },
    ],
    [derivedSummary, activeTab],
  );

  const handleExportEvidenceExcel = async () => {
    if (consents.length === 0 && exportLogs.length === 0) {
      toast.warning('No hay registros disponibles aún para generar el paquete probatorio.');
      return;
    }

    setExporting(true);
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();

      const consentSheetRows = consents.map((c, idx) => ({
        'N°': idx + 1,
        'ID Constancia': c.id,
        'Fecha y Hora (ISO 8601)': c.accepted_at,
        'Fecha Local Colombia': formatDateTimeCO(c.accepted_at),
        'Correo Institucional': c.email,
        'Nombre Completo': c.full_name || '—',
        'Documento / Cédula': c.doc_id || '—',
        'Rol RBAC SIGED': c.role,
        'Alcance Jurídico': formatScopeLabel(c.consent_scope),
        'Código Alcance': c.consent_scope,
        'Versión Política': c.policy_version,
        'Huella Criptográfica SHA-256': c.policy_sha256,
        'Dirección IP Origen': c.ip_address || '—',
        'Navegador / User-Agent': c.user_agent || '—',
        'UUID Usuario': c.user_id,
      }));

      const wsConsents = XLSX.utils.json_to_sheet(
        consentSheetRows.length > 0
          ? consentSheetRows
          : [
              {
                Estado:
                  'Sin constancias de Habeas Data registradas al momento de la exportación.',
              },
            ],
      );
      XLSX.utils.book_append_sheet(wb, wsConsents, 'Habeas_Data_SHA256');

      const exportSheetRows = exportLogs.map((e, idx) => ({
        'N°': idx + 1,
        'ID Evento': e.id,
        'Fecha y Hora (ISO 8601)': e.exported_at,
        'Fecha Local Colombia': formatDateTimeCO(e.exported_at),
        'Correo Institucional': e.email,
        'Nombre Completo': e.full_name || '—',
        'Documento / Cédula': e.doc_id || '—',
        'Rol RBAC SIGED': e.role,
        'Clave Módulo': e.module_key,
        'Módulo SIGED': MODULE_LABELS[e.module_key] || e.module_key,
        Formato: (e.export_format || 'xlsx').toUpperCase(),
        'Archivo Descargado': e.file_name,
        'Registros Exportados': Number(e.row_count || 0),
        'Filtros Aplicados': e.filter_summary || 'Vista general sin filtros',
        'Dirección IP Origen': e.ip_address || '—',
        'Navegador / User-Agent': e.user_agent || '—',
        'UUID Usuario': e.user_id || '—',
      }));

      const wsExports = XLSX.utils.json_to_sheet(
        exportSheetRows.length > 0
          ? exportSheetRows
          : [
              {
                Estado:
                  'Sin eventos de descarga masiva registrados al momento de la exportación.',
              },
            ],
      );
      XLSX.utils.book_append_sheet(wb, wsExports, 'Bitacora_Descargas_Ley1273');

      const fileName = `Evidencias_HabeasData_y_Ley1273_SIGED_${new Date().toISOString().slice(0, 10)}.xlsx`;
      await downloadStyledInstitutionalWorkbook(wb, fileName, {
        reportTitle:
          'Bóveda Probatoria de Habeas Data (SHA-256) y Bitácora de Descargas (Ley 1273)',
        subtitle: `Política v${summary?.policyVersion || '2026.1'} · ${consents.length} actas SHA-256 · ${exportLogs.length} eventos auditados`,
        includeBanner: true,
      });

      logExportDownload({
        moduleKey: 'settings_legal_governance',
        fileName,
        rowCount: consents.length + exportLogs.length,
        exportFormat: 'xlsx',
        filterSummary: `Habeas Data SHA-256: ${consents.length} actas | Ley 1273: ${exportLogs.length} descargas`,
      });

      toast.success(
        `Paquete probatorio exportado (${consents.length} constancias SHA-256 y ${exportLogs.length} eventos Ley 1273).`,
      );
    } catch {
      toast.error('No fue posible generar el libro Excel de evidencias legales.');
    } finally {
      setExporting(false);
    }
  };

  const consentColumns = useMemo<ColumnDef<PrivacyConsentRow>[]>(
    () => [
      {
        id: 'fecha',
        header: 'Fecha y Hora',
        accessorFn: (r) => new Date(r.accepted_at).getTime() || 0,
        cell: ({ row }) => (
          <span className="font-mono text-xs font-medium text-fg tabular-nums sm:whitespace-nowrap">
            {formatDateTimeCO(row.original.accepted_at)}
          </span>
        ),
      },
      {
        id: 'titular',
        header: 'Titular y Cuenta',
        accessorFn: (r) => r.full_name || r.email,
        cell: ({ row }) => {
          const c = row.original;
          return (
            <div className="min-w-0 space-y-0.5">
              <div className="text-xs sm:text-sm font-semibold text-fg break-words">
                {c.full_name || c.email}
              </div>
              <div className="font-mono text-[11px] text-fg-muted break-all">
                {c.email}
              </div>
              {c.doc_id ? (
                <div className="font-mono text-[11px] text-fg-subtle tabular-nums">
                  {`CC ${c.doc_id}`}
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'rol_alcance',
        header: 'Rol y Alcance',
        accessorFn: (r) => `${r.role} ${formatScopeLabel(r.consent_scope)}`,
        cell: ({ row }) => {
          const c = row.original;
          return (
            <div className="flex flex-col items-end sm:items-start gap-1">
              <Badge tone={getScopeTone(c.consent_scope)} size="sm">
                {formatScopeLabel(c.consent_scope)}
              </Badge>
              <span className="font-mono text-[11px] text-fg-muted">{c.role}</span>
            </div>
          );
        },
      },
      {
        id: 'version',
        header: 'Política',
        accessorFn: (r) => r.policy_version,
        cell: ({ row }) => (
          <Badge tone="success" size="sm" className="font-mono tabular-nums">
            {`v${row.original.policy_version}`}
          </Badge>
        ),
      },
      {
        id: 'huella_sha256',
        header: 'Huella SHA-256',
        accessorFn: (r) => r.policy_sha256,
        cell: ({ row }) => {
          const h = row.original.policy_sha256 || '';
          const shortHash = h.length > 20 ? `${h.slice(0, 10)}…${h.slice(-8)}` : h;
          return (
            <span
              title={h}
              className="font-mono text-xs text-fg-muted tabular-nums sm:whitespace-nowrap"
            >
              {shortHash || '—'}
            </span>
          );
        },
      },
      {
        id: 'ip',
        header: 'IP Origen',
        accessorFn: (r) => r.ip_address || '',
        cell: ({ row }) => (
          <span className="font-mono text-xs text-fg-muted tabular-nums sm:whitespace-nowrap">
            {row.original.ip_address || '—'}
          </span>
        ),
      },
      {
        id: 'acta',
        header: 'Acta',
        enableSorting: false,
        cell: ({ row }) => (
          <div
            data-stack-full="true"
            className="w-full flex flex-wrap items-center sm:justify-end gap-1.5"
          >
            <Button
              type="button"
              variant="ghost"
              size="sm"
              leftIcon={<Eye aria-hidden="true" />}
              onClick={() => setSelectedConsent(row.original)}
            >
              Ver acta
            </Button>
          </div>
        ),
      },
    ],
    [],
  );

  const exportColumns = useMemo<ColumnDef<AuditExportLogRow>[]>(
    () => [
      {
        id: 'fecha',
        header: 'Fecha y Hora',
        accessorFn: (r) => new Date(r.exported_at).getTime() || 0,
        cell: ({ row }) => (
          <span className="font-mono text-xs font-medium text-fg tabular-nums sm:whitespace-nowrap">
            {formatDateTimeCO(row.original.exported_at)}
          </span>
        ),
      },
      {
        id: 'usuario',
        header: 'Usuario y Rol',
        accessorFn: (r) => r.full_name || r.email,
        cell: ({ row }) => {
          const e = row.original;
          return (
            <div className="min-w-0 space-y-0.5">
              <div className="text-xs sm:text-sm font-semibold text-fg break-words">
                {e.full_name || e.email}
              </div>
              <div className="font-mono text-[11px] text-fg-muted break-all">
                {e.email}
              </div>
              <div className="font-mono text-[11px] text-fg-subtle tabular-nums">
                {e.doc_id ? `${e.role} · CC ${e.doc_id}` : e.role}
              </div>
            </div>
          );
        },
      },
      {
        id: 'modulo',
        header: 'Módulo',
        accessorFn: (r) => MODULE_LABELS[r.module_key] || r.module_key,
        cell: ({ row }) => {
          const key = row.original.module_key;
          return (
            <Badge tone="info" size="sm">
              {MODULE_LABELS[key] || key}
            </Badge>
          );
        },
      },
      {
        id: 'archivo',
        header: 'Archivo y Alcance',
        accessorFn: (r) => r.file_name,
        cell: ({ row }) => {
          const e = row.original;
          return (
            <div className="min-w-0 max-w-md space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone="neutral" size="sm" className="font-mono uppercase">
                  {e.export_format || 'xlsx'}
                </Badge>
                <span className="font-mono text-xs font-medium text-fg break-all">
                  {e.file_name}
                </span>
              </div>
              {e.filter_summary ? (
                <div className="text-[11px] text-fg-muted break-words line-clamp-2">
                  {e.filter_summary}
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'registros',
        header: 'Filas',
        accessorFn: (r) => Number(r.row_count || 0),
        cell: ({ row }) => (
          <div className="sm:text-right font-mono text-xs font-semibold text-fg tabular-nums sm:whitespace-nowrap">
            {Number(row.original.row_count || 0).toLocaleString('es-CO')}
          </div>
        ),
      },
      {
        id: 'ip',
        header: 'IP Origen',
        accessorFn: (r) => r.ip_address || '',
        cell: ({ row }) => (
          <span className="font-mono text-xs text-fg-muted tabular-nums sm:whitespace-nowrap">
            {row.original.ip_address || '—'}
          </span>
        ),
      },
      {
        id: 'detalle',
        header: 'Detalle',
        enableSorting: false,
        cell: ({ row }) => (
          <div
            data-stack-full="true"
            className="w-full flex flex-wrap items-center sm:justify-end gap-1.5"
          >
            <Button
              type="button"
              variant="ghost"
              size="sm"
              leftIcon={<Eye aria-hidden="true" />}
              onClick={() => setSelectedExportLog(row.original)}
            >
              Trazabilidad
            </Button>
          </div>
        ),
      },
    ],
    [],
  );

  const searchConsent = useCallback((row: PrivacyConsentRow, q: string) => {
    const haystack = [
      row.email,
      row.full_name || '',
      row.doc_id || '',
      row.role,
      formatScopeLabel(row.consent_scope),
      row.policy_version,
      row.policy_sha256,
      row.ip_address || '',
      formatDateTimeCO(row.accepted_at),
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  }, []);

  const searchExportLog = useCallback((row: AuditExportLogRow, q: string) => {
    const haystack = [
      row.email,
      row.full_name || '',
      row.doc_id || '',
      row.role,
      row.module_key,
      MODULE_LABELS[row.module_key] || '',
      row.export_format,
      row.file_name,
      row.filter_summary || '',
      row.ip_address || '',
      formatDateTimeCO(row.exported_at),
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  }, []);

  return (
    <>
      <MetrikSectionCard
        eyebrow="Custodia exclusiva Jefatura · Ley 1581 de 2012 & Ley 1273 de 2009"
        title="Bóveda Probatoria de Habeas Data (SHA-256) y Auditoría de Descargas"
        description="Constancias criptográficas de aceptación de la Política de Tratamiento de Datos (Decreto 1074 de 2015, Art. 2.2.2.25.2.5) y bitácora inmutable de exportaciones masivas."
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={refreshing}
              disabled={loading || exporting}
              leftIcon={<RefreshCw aria-hidden="true" />}
              onClick={() => void handleRefresh()}
            >
              Actualizar
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={exporting}
              disabled={loading || (consents.length === 0 && exportLogs.length === 0)}
              leftIcon={<FileSpreadsheet aria-hidden="true" />}
              onClick={() => void handleExportEvidenceExcel()}
            >
              Exportar Evidencias Jurídica / SIC (.xlsx)
            </Button>
          </>
        }
      >
        <div className="space-y-4 sm:space-y-5 min-w-0">
          {error !== null ? (
            <MetrikErrorState
              title="Error al consultar la bóveda probatoria"
              message={error}
              onRetry={() => void handleRefresh()}
            />
          ) : null}

          {loading ? (
            <div className="space-y-4" role="status" aria-busy="true">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <Skeleton key={idx} className="h-24 w-full rounded-xl" />
                ))}
              </div>
              <Skeleton className="h-10 w-full rounded-lg" />
              <Skeleton className="h-52 w-full rounded-xl" />
            </div>
          ) : (
            <>
              <MetrikKpiStrip columns={4} items={kpiItems} />

              <Tabs
                value={activeTab}
                onValueChange={(val) => setActiveTab(val as LegalVaultTab)}
                className="w-full min-w-0 space-y-4"
              >
                <MetrikScrollableTabsList>
                  <TabsTrigger value="constancias" className="gap-1.5">
                    <FileCheck2 className="size-4 shrink-0" aria-hidden="true" />
                    <span>Constancias Habeas Data (SHA-256)</span>
                    <Badge tone="primary" size="sm" className="tabular-nums">
                      {consents.length}
                    </Badge>
                  </TabsTrigger>
                  <TabsTrigger value="descargas" className="gap-1.5">
                    <Download className="size-4 shrink-0" aria-hidden="true" />
                    <span>Bitácora de Descargas (Ley 1273)</span>
                    <Badge tone="neutral" size="sm" className="tabular-nums">
                      {exportLogs.length}
                    </Badge>
                  </TabsTrigger>
                </MetrikScrollableTabsList>

                <TabsContent value="constancias" className="mt-0">
                  <MetrikDataTable
                    columns={consentColumns}
                    data={consents}
                    searchFn={searchConsent}
                    searchPlaceholder="Buscar por correo, titular, cédula, rol, IP o huella SHA-256..."
                    searchAriaLabel="Buscar constancias de Habeas Data"
                    pageSize={10}
                    stackOnMobile
                    emptyTitle="Sin constancias de Habeas Data registradas"
                    emptyDescription="Las aceptaciones electrónicas de la política v2026.1 se registrarán automáticamente aquí con sello SHA-256."
                  />
                </TabsContent>

                <TabsContent value="descargas" className="mt-0">
                  <MetrikDataTable
                    columns={exportColumns}
                    data={exportLogs}
                    searchFn={searchExportLog}
                    searchPlaceholder="Buscar por usuario, correo, módulo, archivo, filtros o IP..."
                    searchAriaLabel="Buscar bitácora de descargas Ley 1273"
                    pageSize={10}
                    stackOnMobile
                    emptyTitle="Sin descargas masivas auditadas aún"
                    emptyDescription="Cada descarga de Excel, Word o PDF en los módulos institucionales quedará trazada en esta bitácora."
                  />
                </TabsContent>
              </Tabs>
            </>
          )}
        </div>
      </MetrikSectionCard>

      {/* Detalle completo de Acta Habeas Data SHA-256 */}
      <MetrikResponsiveSheet
        open={selectedConsent !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedConsent(null);
        }}
        eyebrow="PRUEBA DE LA AUTORIZACIÓN · DECRETO 1074 DE 2015"
        title={selectedConsent?.full_name || selectedConsent?.email || 'Acta Habeas Data'}
        description="Constancia electrónica verificable ante la Oficina Jurídica y la Superintendencia de Industria y Comercio (SIC)."
      >
        {selectedConsent ? (
          <div className="space-y-3 text-xs sm:text-sm">
            <div className="rounded-xl border border-border bg-bg p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                  Versión y Alcance
                </span>
                <Badge tone="success" size="sm" className="font-mono tabular-nums">
                  {`v${selectedConsent.policy_version}`}
                </Badge>
              </div>
              <div className="font-medium text-fg">
                {formatScopeLabel(selectedConsent.consent_scope)}
              </div>
              <div className="font-mono text-xs text-fg-muted tabular-nums">
                {`Aceptado: ${formatDateTimeCO(selectedConsent.accepted_at)} (${selectedConsent.accepted_at})`}
              </div>
            </div>

            <div className="rounded-xl border border-border bg-surface p-3.5 space-y-1.5">
              <div className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                Identificación del Titular
              </div>
              <div className="text-fg font-semibold">
                {selectedConsent.full_name || '—'}
              </div>
              <div className="font-mono text-xs text-fg-muted break-all">
                {selectedConsent.email}
              </div>
              <div className="font-mono text-xs text-fg-muted tabular-nums">
                {`Documento: ${selectedConsent.doc_id || '—'} · Rol: ${selectedConsent.role}`}
              </div>
              <div className="font-mono text-[11px] text-fg-subtle break-all tabular-nums">
                {`Acta ID: ${selectedConsent.id} · Usuario UUID: ${selectedConsent.user_id}`}
              </div>
            </div>

            <div className="rounded-xl border border-border bg-surface p-3.5 space-y-1.5">
              <div className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                Huella Criptográfica SHA-256 del Texto Aceptado
              </div>
              <div className="font-mono text-xs text-primary break-all tabular-nums">
                {selectedConsent.policy_sha256}
              </div>
            </div>

            <div className="rounded-xl border border-border bg-surface p-3.5 space-y-1.5">
              <div className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                Metadatos Forenses de Red
              </div>
              <div className="font-mono text-xs text-fg tabular-nums">
                {`IP Origen: ${selectedConsent.ip_address || '—'}`}
              </div>
              <div className="font-mono text-[11px] text-fg-muted break-words">
                {selectedConsent.user_agent || '—'}
              </div>
            </div>
          </div>
        ) : null}
      </MetrikResponsiveSheet>

      {/* Detalle completo de Evento de Descarga Ley 1273 */}
      <MetrikResponsiveSheet
        open={selectedExportLog !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedExportLog(null);
        }}
        eyebrow="TRAZABILIDAD DE EXPORTACIÓN · LEY 1273 DE 2009"
        title={selectedExportLog?.file_name || 'Evento de Descarga'}
        description="Registro inmutable de extracción de reportes o bases institucionales en SIGED."
      >
        {selectedExportLog ? (
          <div className="space-y-3 text-xs sm:text-sm">
            <div className="rounded-xl border border-border bg-bg p-3.5 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge tone="info" size="sm">
                  {MODULE_LABELS[selectedExportLog.module_key] ||
                    selectedExportLog.module_key}
                </Badge>
                <Badge tone="neutral" size="sm" className="font-mono uppercase">
                  {selectedExportLog.export_format}
                </Badge>
              </div>
              <div className="font-mono text-xs text-fg font-semibold break-all">
                {selectedExportLog.file_name}
              </div>
              <div className="font-mono text-xs text-fg-muted tabular-nums">
                {`Registros exportados: ${Number(selectedExportLog.row_count || 0).toLocaleString('es-CO')} · Fecha: ${formatDateTimeCO(selectedExportLog.exported_at)}`}
              </div>
            </div>

            <div className="rounded-xl border border-border bg-surface p-3.5 space-y-1.5">
              <div className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                Usuario Responsable
              </div>
              <div className="font-semibold text-fg">
                {selectedExportLog.full_name || '—'}
              </div>
              <div className="font-mono text-xs text-fg-muted break-all">
                {selectedExportLog.email}
              </div>
              <div className="font-mono text-xs text-fg-muted tabular-nums">
                {`Documento: ${selectedExportLog.doc_id || '—'} · Rol: ${selectedExportLog.role}`}
              </div>
            </div>

            <div className="rounded-xl border border-border bg-surface p-3.5 space-y-1.5">
              <div className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                Filtros y Contexto de la Descarga
              </div>
              <div className="text-xs text-fg break-words">
                {selectedExportLog.filter_summary || 'Vista general sin filtros específicos'}
              </div>
            </div>

            <div className="rounded-xl border border-border bg-surface p-3.5 space-y-1.5">
              <div className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                Metadatos de Red
              </div>
              <div className="font-mono text-xs text-fg tabular-nums">
                {`IP Origen: ${selectedExportLog.ip_address || '—'}`}
              </div>
              <div className="font-mono text-[11px] text-fg-muted break-words">
                {selectedExportLog.user_agent || '—'}
              </div>
            </div>
          </div>
        ) : null}
      </MetrikResponsiveSheet>
    </>
  );
}
