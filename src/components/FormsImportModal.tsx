'use client';

import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  Building2,
  Check,
  Download,
  FileSpreadsheet,
  Globe2,
  Inbox,
  Paperclip,
  Upload,
} from 'lucide-react';
import type { FormSubmissionRow } from '@/lib/formsImporter';
import { getMincienciasProduct } from '@/lib/certificateTemplateMap';
import { createClient } from '@/lib/supabase/client';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  MetrikChipFilterBar,
  MetrikResponsiveSheet,
  toast,
} from '@/components/ui/metrik-patterns';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';

interface FormsImportModalProps {
  open?: boolean;
  onClose: () => void;
  onImportComplete: () => void;
}

type ImportFilterMode = 'con_obra' | 'todas';

function buildRowTitle(row: FormSubmissionRow): string {
  return String(
    row.formData.capitulo_titulo ||
      row.formData.libro_titulo ||
      row.formData.titulo_obra ||
      row.formData.titulo_publicacion ||
      row.formData.titulo_boletin ||
      '',
  );
}

export default function FormsImportModal({
  open = true,
  onClose,
  onImportComplete,
}: FormsImportModalProps) {
  const [rows, setRows] = useState<FormSubmissionRow[]>([]);
  const [fileName, setFileName] = useState('');
  const [parsingFile, setParsingFile] = useState(false);
  const [generatingRowIdx, setGeneratingRowIdx] = useState<number | null>(null);
  const [processedIds, setProcessedIds] = useState<Record<number, 'radicado' | 'generado'>>({});
  const [filterMode, setFilterMode] = useState<ImportFilterMode>('con_obra');
  const [error, setError] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const supabase = useMemo(() => createClient(), []);

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    setError('');
    setParsingFile(true);

    try {
      const buffer = await file.arrayBuffer();
      const { parseMicrosoftFormsExcel } = await import('@/lib/formsImporter');
      const parsed = parseMicrosoftFormsExcel(buffer);
      if (parsed.length === 0) {
        setError('El archivo no contiene filas válidas de Microsoft Forms.');
        setRows([]);
      } else {
        const reversed = [...parsed].reverse();
        setRows(reversed);
        toast.success(`${reversed.length} respuestas leídas desde Microsoft Forms.`);
      }
    } catch (err: unknown) {
      console.error('Error parsing Forms Excel:', err);
      setError('Error al procesar el archivo Excel de Microsoft Forms.');
    } finally {
      setParsingFile(false);
      if (e.target) {
        e.target.value = '';
      }
    }
  };

  const handleSaveAsRequest = async (row: FormSubmissionRow) => {
    setGeneratingRowIdx(row.rowNumber);
    setError('');
    try {
      const titleRef = buildRowTitle(row) || `Solicitud Forms #${row.formsId}`;
      const prod = getMincienciasProduct(row.productCode);
      const { error: dbError } = await supabase.from('certificates').insert({
        certificate_type: row.targetTemplateId,
        recipient_name: row.nombreCompleto,
        recipient_cedula: row.numeroDocumento || null,
        recipient_document_type: row.tipoDocumento || 'C.C.',
        title_reference: titleRef,
        description: `${prod?.shortTitle || row.productCode} (${row.originType === 'externo' ? 'Editorial Externa: ' + (row.formData.editorial || '') : 'Ediciones Unisimón'}) — Forms ID #${row.formsId}`,
        document_category: row.documentCategory,
        publication_type: row.formData.capitulo_titulo ? 'capitulo' : 'libro',
        editorial_type: row.originType === 'externo' ? 'editorial_extranjera' : 'sello_propio',
        generated_data: row.formData,
        requester_name: row.nombreCompleto || null,
        requester_email: row.correo || null,
        request_channel: 'formulario',
        status: 'solicitado',
      });

      if (dbError) throw dbError;
      setProcessedIds((prev) => ({ ...prev, [row.rowNumber]: 'radicado' }));
      toast.success(`Solicitud de ${row.nombreCompleto} radicada en bandeja.`);
      onImportComplete();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error inesperado';
      setError(`Error al radicar solicitud de ${row.nombreCompleto}: ${msg}`);
    } finally {
      setGeneratingRowIdx(null);
    }
  };

  const handleGenerateBundleDirect = async (row: FormSubmissionRow) => {
    setGeneratingRowIdx(row.rowNumber);
    setError('');

    try {
      const { generateCertificate } = await import('@/lib/certificateGenerator');
      const titleRef = buildRowTitle(row) || null;
      const batchGroupId = row.bundleTemplateIds.length > 1 ? `BATCH-${Date.now()}` : undefined;

      for (const item of row.bundleTemplateIds) {
        const payloadData = {
          ...row.formData,
          batch_group_id: batchGroupId,
          bundle_role_label: item.roleLabel,
        };
        const { data: inserted, error: insError } = await supabase
          .from('certificates')
          .insert({
            certificate_type: item.templateId,
            recipient_name: row.nombreCompleto,
            recipient_cedula: row.numeroDocumento || null,
            recipient_document_type: row.tipoDocumento || 'C.C.',
            title_reference: titleRef,
            description: `${item.roleLabel} — Importado Forms #${row.formsId}`,
            document_category: item.templateId.startsWith('creditos')
              ? 'creditos'
              : row.documentCategory,
            publication_type: row.formData.capitulo_titulo ? 'capitulo' : 'libro',
            editorial_type: row.originType === 'externo' ? 'editorial_extranjera' : 'sello_propio',
            template_file: `${item.templateId}.docx`,
            generated_data: payloadData,
            requester_name: row.nombreCompleto || null,
            requester_email: row.correo || null,
            request_channel: 'formulario',
            status: 'en_firma',
          })
          .select('id, consecutive_number');

        if (insError) throw insError;

        const assignedConsecutive = inserted?.[0]?.consecutive_number;
        const certId = inserted?.[0]?.id;
        const res = await generateCertificate(item.templateId, payloadData, assignedConsecutive);
        if (!res.success) {
          setError(`Error al generar para ${row.nombreCompleto}: ${res.error}`);
          setGeneratingRowIdx(null);
          return;
        }
        if (certId && res.verificationCode) {
          await supabase
            .from('certificates')
            .update({
              generated_data: {
                ...payloadData,
                verification_code: res.verificationCode,
                verification_url: res.verificationUrl,
              },
            })
            .eq('id', certId);
        }
      }

      setProcessedIds((prev) => ({ ...prev, [row.rowNumber]: 'generado' }));
      toast.success(`Certificado(s) proyectado(s) para ${row.nombreCompleto}.`);
      onImportComplete();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error inesperado';
      setError(`Error al generar paquete: ${msg}`);
    } finally {
      setGeneratingRowIdx(null);
    }
  };

  const rowsWithWorkCount = useMemo(
    () => rows.filter((r) => Boolean(buildRowTitle(r)) || r.supportFiles.length > 0).length,
    [rows],
  );

  const visibleRows = useMemo(
    () =>
      filterMode === 'con_obra'
        ? rows.filter((r) => Boolean(buildRowTitle(r)) || r.supportFiles.length > 0)
        : rows,
    [rows, filterMode],
  );

  const columns = useMemo<ColumnDef<FormSubmissionRow>[]>(
    () => [
      {
        id: 'forms_id',
        header: 'ID Forms',
        accessorFn: (row) => Number(row.formsId) || row.rowNumber,
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold tabular-nums text-fg-muted">
            #{row.original.formsId}
          </span>
        ),
      },
      {
        id: 'investigador',
        header: 'Investigador',
        accessorFn: (row) => row.nombreCompleto,
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="min-w-0 space-y-0.5">
              <div className="font-medium text-fg break-words">{r.nombreCompleto}</div>
              <div className="font-mono text-xs text-fg-muted tabular-nums">
                {r.tipoDocumento} {r.numeroDocumento} · {r.sede}
              </div>
              {r.grupoInvestigacion ? (
                <div className="text-[11px] text-fg-subtle line-clamp-1">
                  {r.grupoInvestigacion}
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'producto',
        header: 'Origen y Producto',
        accessorFn: (row) => row.productCode,
        cell: ({ row }) => {
          const r = row.original;
          const prod = getMincienciasProduct(r.productCode);
          return (
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone={r.originType === 'externo' ? 'warning' : 'primary'} size="sm">
                  {r.originType === 'externo' ? (
                    <span className="inline-flex items-center gap-1">
                      <Globe2 className="size-3" aria-hidden="true" /> Externa
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1">
                      <Building2 className="size-3" aria-hidden="true" /> Unisimón
                    </span>
                  )}
                </Badge>
                <Badge
                  tone={r.bundleTemplateIds.length > 1 ? 'info' : 'neutral'}
                  size="sm"
                  className="tabular-nums"
                >
                  {r.bundleTemplateIds.length} Cert.
                </Badge>
              </div>
              <div className="text-xs font-medium text-fg">
                {prod?.shortTitle || r.productCode}
              </div>
            </div>
          );
        },
      },
      {
        id: 'obra',
        header: 'Obra y Soportes',
        accessorFn: (row) => buildRowTitle(row),
        cell: ({ row }) => {
          const r = row.original;
          const title = buildRowTitle(r);
          return (
            <div className="min-w-0 space-y-1 sm:max-w-xs">
              {title ? (
                <div className="text-xs font-medium text-fg line-clamp-2 break-words">{title}</div>
              ) : (
                <div className="text-xs italic text-fg-subtle">
                  Registro histórico (completar al proyectar)
                </div>
              )}
              {r.supportFiles.length > 0 ? (
                <div className="inline-flex items-center gap-1 text-[11px] font-medium text-info tabular-nums">
                  <Paperclip className="size-3 shrink-0" aria-hidden="true" />
                  <span>{r.supportFiles.length} soporte(s) adjunto(s)</span>
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'acciones',
        header: 'Acciones',
        cell: ({ row }) => {
          const r = row.original;
          const state = processedIds[r.rowNumber];
          const isBusy = generatingRowIdx === r.rowNumber;
          const title = buildRowTitle(r);

          return (
            <div
              data-stack-full="true"
              className="w-full flex flex-wrap items-center justify-end gap-1.5"
            >
              {state ? (
                <Badge tone="success" size="sm" dot>
                  <Check className="size-3 mr-1" aria-hidden="true" />
                  {state === 'radicado' ? 'En Bandeja' : 'Proyectado'}
                </Badge>
              ) : (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    loading={isBusy}
                    leftIcon={<Inbox aria-hidden="true" />}
                    onClick={() => {
                      void handleSaveAsRequest(r);
                    }}
                  >
                    Radicar
                  </Button>
                  {title ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      loading={isBusy}
                      leftIcon={<Download aria-hidden="true" />}
                      onClick={() => {
                        void handleGenerateBundleDirect(r);
                      }}
                    >
                      {r.bundleTemplateIds.length > 1 ? '2 .docx' : '.docx'}
                    </Button>
                  ) : null}
                </>
              )}
            </div>
          );
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [processedIds, generatingRowIdx],
  );

  return (
    <MetrikResponsiveSheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      eyebrow="MICROSOFT FORMS · 79 COLUMNAS"
      title="Importar Solicitudes desde Excel"
      description="Detecta automáticamente modalidad Interna vs. Externa, los 8 productos Minciencias, soportes SharePoint/Bonga y paquetes de doble certificado."
      desktopClassName="sm:max-w-4xl"
      footer={
        <div className="w-full flex items-center justify-end gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Cerrar
          </Button>
        </div>
      }
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        onChange={handleFileUpload}
        className="sr-only"
      />

      {rows.length === 0 ? (
        <Card className="border-dashed bg-surface-muted/40">
          <CardContent className="py-10 px-4 flex flex-col items-center text-center gap-3">
            <div className="size-11 rounded-xl bg-primary-soft/60 text-primary flex items-center justify-center">
              <Upload className="size-5" aria-hidden="true" />
            </div>
            <div className="space-y-1 max-w-md">
              <h4 className="font-display text-base font-semibold text-fg">
                Selecciona el Excel de respuestas (.xlsx)
              </h4>
              <p className="text-xs sm:text-sm text-fg-muted">
                Compatible con las 79 columnas del formulario oficial de solicitud de certificación
                y aval bibliográfico. Puedes radicar en la bandeja para auditoría o proyectar
                certificados directamente.
              </p>
            </div>
            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={parsingFile}
              leftIcon={<FileSpreadsheet aria-hidden="true" />}
              onClick={() => fileInputRef.current?.click()}
            >
              Cargar Excel de Respuestas
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 rounded-xl border border-border bg-surface-muted/40 px-3.5 py-2.5">
            <div className="min-w-0 flex flex-wrap items-center gap-2">
              <FileSpreadsheet className="size-4 text-primary shrink-0" aria-hidden="true" />
              <span className="text-xs font-semibold text-fg truncate">{fileName}</span>
              <Badge tone="neutral" size="sm" className="tabular-nums">
                {visibleRows.length} de {rows.length} filas
              </Badge>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={parsingFile}
              leftIcon={<Upload aria-hidden="true" />}
              onClick={() => fileInputRef.current?.click()}
            >
              Cambiar archivo
            </Button>
          </div>

          <MetrikChipFilterBar<ImportFilterMode>
            items={[
              {
                value: 'con_obra',
                label: 'Con título o soportes',
                count: rowsWithWorkCount,
              },
              {
                value: 'todas',
                label: 'Todas las filas',
                count: rows.length,
              },
            ]}
            value={filterMode}
            onChange={setFilterMode}
            ariaLabel="Filtrar filas importadas"
          />

          <MetrikDataTable
            columns={columns}
            data={visibleRows}
            resetKey={`${fileName}::${filterMode}`}
            pageSize={10}
            stackOnMobile
            searchPlaceholder="Filtrar por investigador, cédula, título o Forms ID..."
            searchAriaLabel="Buscar solicitudes en el Excel importado"
            searchFn={(row, q) =>
              row.nombreCompleto.toLowerCase().includes(q) ||
              row.numeroDocumento.toLowerCase().includes(q) ||
              row.formsId.toLowerCase().includes(q) ||
              buildRowTitle(row).toLowerCase().includes(q)
            }
            emptyTitle="Sin filas que coincidan"
            emptyDescription="Prueba mostrando todas las filas del archivo o ajusta la búsqueda."
          />
        </div>
      )}

      {error ? (
        <Alert tone="danger">
          <AlertTitle>Error en la importación</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
    </MetrikResponsiveSheet>
  );
}
