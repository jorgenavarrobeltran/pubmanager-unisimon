export type ExportAuditFormat = 'xlsx' | 'csv' | 'pdf' | 'docx' | 'xml';

export interface LogExportDownloadParams {
  moduleKey: string;
  fileName: string;
  rowCount: number;
  exportFormat?: ExportAuditFormat;
  filterSummary?: string;
}

/**
 * Registra de forma asíncrona y no bloqueante una descarga masiva de datos o reportes
 * en la bitácora inmutable `public.audit_export_logs` (cumplimiento Ley 1273 de 2009
 * y principio de responsabilidad demostrada Ley 1581 de 2012).
 */
export function logExportDownload(params: LogExportDownloadParams): void {
  if (typeof window === 'undefined') return;
  try {
    void fetch('/api/audit-exports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Nunca interrumpir ni bloquear la descarga del usuario
  }
}
