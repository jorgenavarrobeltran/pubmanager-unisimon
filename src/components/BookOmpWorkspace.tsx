'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Globe,
  Package,
  Plus,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import type {
  BookMetadataHealthResult,
  MincienciasBookShield,
} from '@/lib/booksOmpSimehEngine';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  Checkbox,
  EmptyState,
  Input,
  Label,
  type MetrikBadgeTone,
  MetrikErrorState,
  MetrikKpiStrip,
  type MetrikKpiItem,
  MetrikScrollableTabsList,
  MetrikSectionCard,
  MetrikSegmentedBar,
  Progress,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Tabs,
  TabsContent,
  TabsTrigger,
  Textarea,
  toast,
} from '@/components/ui/metrik-patterns';

export interface BookOmpWorkspaceProps {
  bookId: string;
  canEdit: boolean;
  onBookUpdated?: () => void;
}

type WorkspaceTab =
  | 'omp_meta'
  | 'peers_minciencias'
  | 'stages_docs'
  | 'erp_kardex';

interface WorkspaceBookRecord {
  id: string;
  title?: string | null;
  year_published?: number | null;
  isbn_digital?: string | null;
  isbn_print?: string | null;
  synopsis_es?: string | null;
  synopsis_en?: string | null;
  notes?: string | null;
  keywords_es?: string | null;
  collection_series?: string | null;
  thema?: string | null;
  license_cc?: string | null;
  deposit_number?: string | null;
  editorial_committee_act?: string | null;
  compilatio_pct?: number | null;
  print_run?: number | null;
  retail_price_cop?: number | null;
  project_name?: string | null;
  research_group_code?: string | null;
  in_doab?: boolean | null;
  in_scopus_books?: boolean | null;
  final_cost?: number | null;
  estimated_cost?: number | null;
}

interface PeerReviewRow {
  id: string;
  reviewer_name: string;
  reviewer_institution: string | null;
  reviewer_degree: string | null;
  reviewer_orcid: string | null;
  reviewer_country: string | null;
  result: string;
  sent_date: string | null;
  response_date: string | null;
  document_url: string | null;
  comments?: string | null;
}

interface StageEntryRow {
  id: string;
  stage_name: string;
  status?: string | null;
  responsible_person?: string | null;
  started_at?: string | null;
  completed_at?: string | null;
  notes?: string | null;
}

interface DocumentRow {
  id: string;
  document_type: string;
  file_name: string;
  file_url?: string | null;
  notes?: string | null;
}

interface QuoteRow {
  id: string;
  cost_category: string;
  supplier_name?: string | null;
  amount: number;
  purchase_order_ref?: string | null;
  notes?: string | null;
}

interface InventoryMovementRow {
  id: string;
  movement_date: string;
  movement_type: string;
  direction: 'entrada' | 'salida' | string;
  quantity: number;
  recipient_or_event?: string | null;
  notes?: string | null;
}

interface DatawaveOrderRow {
  poNumber?: string | number;
  supplierName?: string;
  totalAmount?: number;
}

interface WorkspaceResponse {
  book: WorkspaceBookRecord;
  metadataHealth: BookMetadataHealthResult;
  mincienciasShield: MincienciasBookShield;
  citations: {
    apa7: string;
    ieee: string;
    vancouver: string;
    bibtex: string;
  };
  stages: StageEntryRow[];
  peerReviews: PeerReviewRow[];
  documents: DocumentRow[];
  quotes: QuoteRow[];
  inventory: {
    basePrintRun: number;
    entriesExtra: number;
    exitsTotal: number;
    currentStock: number;
    movements: InventoryMovementRow[];
  };
  linkedDatawaveOrders?: DatawaveOrderRow[];
}

const fmtCOP = (n: number) =>
  new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(n || 0);

const STAGE_LABELS: Record<string, string> = {
  recepcion: '1. Recepción y Revisión Similitud Compilatio',
  evaluacion_pares: '2. Evaluación Doble Ciego por Pares Externos',
  correccion_estilo: '3. Corrección de Estilo',
  diagramacion: '4. Diseño de Cubierta y Diagramación',
  tramite_isbn: '5. Trámite ISBN, Catalogación y DOI Crossref',
  publicado: '6. Publicación en Bonga, DOAB y Distribución',
};

const DOC_TYPE_LABELS: Record<string, string> = {
  manuscrito_original: 'Manuscrito Original Postulado',
  reporte_compilatio: 'Informe Similitud Compilatio (≤20%)',
  cesion_derechos: 'Carta de Cesión Patrimonial y Aval Grupo',
  correccion_estilo: 'Versión con Corrección de Estilo',
  galerada_pdf: 'Galerada Final PDF (Acceso Abierto)',
  galerada_epub: 'Galerada Digital ePub / HTML',
};

const MOVEMENT_TYPE_LABELS: Record<string, string> = {
  deposito_legal_bn: 'Salida: Depósito Legal (Biblioteca Nacional)',
  biblioteca_unisimon: 'Salida: Sistema Bibliotecas Unisimón',
  entrega_autores: 'Salida: Ejemplares Reglamentarios Autores',
  feria_filsai: 'Salida: Feria FILSAI San Andrés',
  feria_filbo: 'Salida: Feria Internacional del Libro FILBo',
  canje_academico: 'Salida: Canje Interbibliotecario / Cortesía',
  tiraje_inicial: 'Entrada: Recepción Tiraje Impreso',
  reimpresion: 'Entrada: Reimpresión Bajo Demanda (POD)',
};

function getPeerResultBadge(result: string): {
  label: string;
  tone: MetrikBadgeTone;
} {
  if (result === 'aprobado') {
    return { label: 'Aprobado', tone: 'success' };
  }
  if (result === 'aprobado_con_ajustes') {
    return { label: 'Aprobado con ajustes', tone: 'info' };
  }
  if (result === 'rechazado') {
    return { label: 'No aprobado', tone: 'danger' };
  }
  return {
    label: result,
    tone: result.startsWith('aprobado') ? 'success' : 'warning',
  };
}

export default function BookOmpWorkspace({
  bookId,
  canEdit,
  onBookUpdated,
}: BookOmpWorkspaceProps) {
  const [data, setData] = useState<WorkspaceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<WorkspaceTab>('omp_meta');
  const [saving, setSaving] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // OMP Metadata form state
  const [metaForm, setMetaForm] = useState({
    synopsis_es: '',
    synopsis_en: '',
    keywords_es: '',
    collection_series: '',
    thema: '',
    license_cc: 'CC BY-NC-ND 4.0',
    deposit_number: '',
    editorial_committee_act: '',
    compilatio_pct: '',
    print_run: '',
    retail_price_cop: '',
    project_name: '',
    research_group_code: '',
    in_doab: false,
    in_scopus_books: false,
  });

  // Peer review form
  const [peerForm, setPeerForm] = useState(() => ({
    reviewerName: '',
    reviewerInstitution: '',
    reviewerDegree: 'Doctorado (PhD)',
    reviewerOrcid: '',
    reviewerCountry: 'Colombia',
    result: 'aprobado',
    sentDate: new Date().toISOString().slice(0, 10),
    responseDate: new Date().toISOString().slice(0, 10),
    documentUrl: '',
    comments: '',
  }));

  // Stage & document forms
  const [stageForm, setStageForm] = useState({
    stageName: 'evaluacion_pares',
    status: 'completada',
    notes: '',
  });
  const [docForm, setDocForm] = useState({
    documentType: 'galerada_pdf',
    fileName: '',
    fileUrl: '',
    notes: '',
  });

  // ERP Cost & Kardex forms
  const [quoteForm, setQuoteForm] = useState({
    costCategory: 'Diagramación y Armada',
    supplierName: '',
    amount: '',
    purchaseOrderRef: '',
    notes: '',
  });
  const [kardexForm, setKardexForm] = useState({
    movementType: 'deposito_legal_bn',
    direction: 'salida',
    quantity: '5',
    recipientOrEvent: '',
    notes: '',
  });

  const fetchWorkspaceData = useCallback(
    async (isCancelled?: () => boolean) => {
      try {
        const res = await fetch(
          `/api/books-20?mode=book-detail&bookId=${encodeURIComponent(bookId)}`,
          { cache: 'no-store' },
        );
        if (isCancelled?.()) return;
        if (!res.ok) {
          setLoadError(
            'No fue posible obtener el expediente OMP / SIMEH de esta obra.',
          );
          setLoading(false);
          return;
        }
        const json = (await res.json()) as WorkspaceResponse;
        if (isCancelled?.()) return;
        setData(json);
        setLoadError(null);
        const b = json.book || ({} as WorkspaceBookRecord);
        setMetaForm({
          synopsis_es: b.synopsis_es || b.notes || '',
          synopsis_en: b.synopsis_en || '',
          keywords_es: b.keywords_es || '',
          collection_series: b.collection_series || '',
          thema: b.thema || '',
          license_cc: b.license_cc || 'CC BY-NC-ND 4.0',
          deposit_number: b.deposit_number || '',
          editorial_committee_act: b.editorial_committee_act || '',
          compilatio_pct:
            b.compilatio_pct != null ? String(b.compilatio_pct) : '',
          print_run: b.print_run != null ? String(b.print_run) : '',
          retail_price_cop:
            b.retail_price_cop != null ? String(b.retail_price_cop) : '',
          project_name: b.project_name || '',
          research_group_code: b.research_group_code || '',
          in_doab: Boolean(b.in_doab),
          in_scopus_books: Boolean(b.in_scopus_books),
        });
      } catch {
        if (!isCancelled?.()) {
          setLoadError(
            'Error de red al consultar el motor OMP / SIMEH (ONIX 3.0).',
          );
        }
      } finally {
        if (!isCancelled?.()) {
          setLoading(false);
        }
      }
    },
    [bookId],
  );

  // Deferred initial load (strictly avoids synchronous setState inside useEffect)
  useEffect(() => {
    let cancelled = false;
    const timerId = window.setTimeout(() => {
      void fetchWorkspaceData(() => cancelled);
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
  }, [fetchWorkspaceData]);

  const handleRetryWorkspace = () => {
    setLoading(true);
    setLoadError(null);
    void fetchWorkspaceData();
  };

  const postAction = async (
    payload: Record<string, unknown>,
    successMsg: string,
  ) => {
    setSaving(true);
    try {
      const res = await fetch('/api/books-20', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookId, ...payload }),
      });
      if (res.ok) {
        toast.success(successMsg);
        await fetchWorkspaceData();
        onBookUpdated?.();
        return true;
      }
      toast.error('No se pudo guardar la operación en el expediente OMP.');
      return false;
    } catch {
      toast.error('Error de conexión al guardar en el expediente OMP.');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const copyText = (key: string, val: string) => {
    void navigator.clipboard.writeText(val);
    setCopiedKey(key);
    toast.success('Citación copiada al portapapeles.');
    window.setTimeout(() => setCopiedKey(null), 2000);
  };

  const peerColumns = useMemo<ColumnDef<PeerReviewRow>[]>(
    () => [
      {
        id: 'evaluador',
        header: 'Par Evaluador',
        accessorFn: (pr) => pr.reviewer_name,
        cell: ({ row }) => (
          <span className="font-semibold text-fg">
            {row.original.reviewer_name}
          </span>
        ),
      },
      {
        id: 'institucion',
        header: 'Institución / País',
        accessorFn: (pr) =>
          `${pr.reviewer_institution || ''} ${pr.reviewer_country || 'Colombia'}`,
        cell: ({ row }) => (
          <span className="text-fg-muted">
            {row.original.reviewer_institution || 'Externa'} (
            {row.original.reviewer_country || 'Colombia'})
          </span>
        ),
      },
      {
        id: 'formacion',
        header: 'Formación / ORCID',
        accessorFn: (pr) =>
          `${pr.reviewer_degree || 'PhD'} ${pr.reviewer_orcid || ''}`,
        cell: ({ row }) => (
          <div className="space-y-0.5">
            <div className="text-fg">{row.original.reviewer_degree || 'PhD'}</div>
            {row.original.reviewer_orcid ? (
              <div className="font-mono text-xs text-fg-subtle tabular-nums">
                ORCID: {row.original.reviewer_orcid}
              </div>
            ) : null}
          </div>
        ),
      },
      {
        id: 'fechas',
        header: 'Envío → Concepto',
        accessorFn: (pr) => pr.response_date || pr.sent_date || '',
        cell: ({ row }) => (
          <span className="font-mono text-xs text-fg-muted tabular-nums">
            {row.original.sent_date || '—'} → {row.original.response_date || '—'}
          </span>
        ),
      },
      {
        id: 'dictamen',
        header: 'Dictamen',
        accessorFn: (pr) => pr.result,
        cell: ({ row }) => {
          const badge = getPeerResultBadge(row.original.result);
          return (
            <Badge tone={badge.tone} size="sm" dot>
              {badge.label}
            </Badge>
          );
        },
      },
      {
        id: 'soporte',
        header: 'Soporte',
        enableSorting: false,
        accessorFn: (pr) => pr.document_url || '',
        cell: ({ row }) =>
          row.original.document_url ? (
            <a
              href={row.original.document_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-semibold text-info hover:underline"
            >
              <span>Ver PDF</span>
              <ExternalLink className="size-3.5" aria-hidden="true" />
            </a>
          ) : (
            <span className="text-xs text-fg-subtle">—</span>
          ),
      },
    ],
    [],
  );

  const quoteColumns = useMemo<ColumnDef<QuoteRow>[]>(
    () => [
      {
        id: 'rubro',
        header: 'Rubro',
        accessorFn: (q) => q.cost_category,
        cell: ({ row }) => (
          <span className="font-semibold text-fg">
            {row.original.cost_category}
          </span>
        ),
      },
      {
        id: 'proveedor_oc',
        header: 'Proveedor / OC',
        accessorFn: (q) =>
          `${q.supplier_name || ''} ${q.purchase_order_ref || ''}`,
        cell: ({ row }) => (
          <div className="space-y-0.5">
            <div className="text-fg">
              {row.original.supplier_name || 'Proveedor editorial'}
            </div>
            {row.original.purchase_order_ref ? (
              <div className="font-mono text-xs text-fg-subtle tabular-nums">
                OC {row.original.purchase_order_ref}
              </div>
            ) : null}
          </div>
        ),
      },
      {
        id: 'valor_cop',
        header: 'Valor (COP)',
        accessorFn: (q) => Number(q.amount || 0),
        cell: ({ row }) => (
          <div className="sm:text-right font-mono font-semibold text-fg tabular-nums sm:whitespace-nowrap">
            {fmtCOP(Number(row.original.amount || 0))}
          </div>
        ),
      },
    ],
    [],
  );

  const movementColumns = useMemo<ColumnDef<InventoryMovementRow>[]>(
    () => [
      {
        id: 'fecha',
        header: 'Fecha',
        accessorFn: (m) => m.movement_date || '',
        cell: ({ row }) => (
          <span className="font-mono text-xs text-fg-muted tabular-nums sm:whitespace-nowrap">
            {row.original.movement_date || '—'}
          </span>
        ),
      },
      {
        id: 'destino',
        header: 'Destino / Evento',
        accessorFn: (m) =>
          `${m.movement_type} ${m.recipient_or_event || ''}`,
        cell: ({ row }) => (
          <div className="space-y-0.5">
            <div className="font-semibold text-fg">
              {MOVEMENT_TYPE_LABELS[row.original.movement_type] ||
                row.original.movement_type}
            </div>
            {row.original.recipient_or_event ? (
              <div className="text-xs text-fg-muted">
                {row.original.recipient_or_event}
              </div>
            ) : null}
          </div>
        ),
      },
      {
        id: 'cantidad',
        header: 'Cantidad',
        accessorFn: (m) =>
          (m.direction === 'entrada' ? 1 : -1) * Number(m.quantity || 0),
        cell: ({ row }) => {
          const isEntry = row.original.direction === 'entrada';
          return (
            <div className="sm:text-right">
              <Badge tone={isEntry ? 'success' : 'warning'} size="sm">
                <span className="font-mono tabular-nums">
                  {isEntry
                    ? `+${row.original.quantity}`
                    : `-${row.original.quantity}`}
                </span>
              </Badge>
            </div>
          );
        },
      },
    ],
    [],
  );

  if (loading) {
    return (
      <Card
        role="status"
        aria-busy="true"
        className="w-full max-w-full min-w-0 rounded-xl"
      >
        <CardHeader className="px-4 pt-4 pb-3 sm:px-5 sm:pt-5 sm:pb-4 border-b border-border space-y-2">
          <Skeleton className="h-3 w-48 sm:w-64" />
          <Skeleton className="h-5 w-64 sm:w-96" />
        </CardHeader>
        <CardContent className="px-4 py-4 sm:px-5 space-y-3">
          <div className="flex flex-wrap gap-2">
            <Skeleton className="h-8 w-36" />
            <Skeleton className="h-8 w-40" />
            <Skeleton className="h-8 w-36" />
          </div>
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </CardContent>
      </Card>
    );
  }

  if (loadError || !data) {
    return (
      <MetrikErrorState
        title="Expediente OMP / SIMEH no disponible"
        message={
          loadError ||
          'No se encontraron datos extendidos OMP para este registro.'
        }
        onRetry={handleRetryWorkspace}
      />
    );
  }

  const health = data.metadataHealth;
  const shield = data.mincienciasShield;
  const inv = data.inventory;
  const book = data.book;

  const healthTone: MetrikBadgeTone =
    health.score >= 82 ? 'success' : health.score >= 55 ? 'warning' : 'danger';
  const progressTone: 'success' | 'warning' | 'danger' =
    health.score >= 82 ? 'success' : health.score >= 55 ? 'warning' : 'danger';

  const kardexKpis: MetrikKpiItem[] = [
    {
      id: 'tiraje_entradas',
      label: 'Tiraje + Entradas',
      value: `${inv.basePrintRun + inv.entriesExtra} ej.`,
      hint: `Tiraje base: ${inv.basePrintRun} ej.`,
      icon: <BookOpen />,
    },
    {
      id: 'entregas_ferias',
      label: 'Entregas y Ferias',
      value: `${inv.exitsTotal} ej.`,
      hint: 'Depósito legal, autores y stands',
      icon: <Package />,
    },
    {
      id: 'saldo_bodega',
      label: 'Saldo en Bodega',
      value: `${inv.currentStock} ej.`,
      hint: 'Disponibles para distribución',
      badge: {
        text: inv.currentStock > 0 ? 'Disponible' : 'Agotado',
        tone: inv.currentStock > 0 ? 'success' : 'neutral',
      },
      icon: <ShieldCheck />,
    },
  ];

  const totalEnteredUnits = inv.basePrintRun + inv.entriesExtra;

  return (
    <MetrikSectionCard
      eyebrow="Libros 2.0 · Estándar PKP OMP + SIMEH (ONIX 3.0 / Crossref) + ERP Editorial"
      title="Expediente Integral de Metadatos, Evaluación por Pares, Producción y Distribución"
      description={
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Badge tone={healthTone} size="sm" dot>
            <span className="tabular-nums">
              Salud Metadatos SIMEH: {health.score}/100
            </span>
          </Badge>
          <Badge
            tone={shield.readyForMinciencias ? 'success' : 'info'}
            size="sm"
            dot
          >
            <span className="tabular-nums">
              Blindaje Minciencias: {shield.completedPillars}/
              {shield.totalPillars} pilares
            </span>
          </Badge>
          {health.doabReady ? (
            <Badge tone="primary" size="sm">
              Apto DOAB Open Access
            </Badge>
          ) : null}
          {health.crossrefReady ? (
            <Badge tone="neutral" size="sm">
              Crossref Ready
            </Badge>
          ) : null}
        </div>
      }
      actions={
        <>
          <Button type="button" variant="outline" size="sm" asChild>
            <a
              href={`/api/books-20?mode=export-onix&bookId=${encodeURIComponent(bookId)}`}
            >
              <Download className="size-3.5" aria-hidden="true" />
              <span>Exportar ONIX 3.0 XML</span>
            </a>
          </Button>
          <Button type="button" variant="outline" size="sm" asChild>
            <a
              href={`/api/books-20?mode=export-crossref&bookId=${encodeURIComponent(bookId)}`}
            >
              <Download className="size-3.5" aria-hidden="true" />
              <span>Crossref XML (Libro + Cap.)</span>
            </a>
          </Button>
          <Button type="button" variant="secondary" size="sm" asChild>
            <Link
              href={`/solicitar-certificado?origin=interno&title=${encodeURIComponent(book.title || '')}&year=${encodeURIComponent(String(book.year_published || ''))}&isbn=${encodeURIComponent(book.isbn_digital || book.isbn_print || '')}`}
            >
              <Award className="size-3.5" aria-hidden="true" />
              <span>Emitir Certificado Minciencias</span>
            </Link>
          </Button>
        </>
      }
    >
      <Tabs
        value={tab}
        onValueChange={(next) => setTab(next as WorkspaceTab)}
        className="w-full min-w-0 space-y-5"
      >
        <MetrikScrollableTabsList>
          <TabsTrigger value="omp_meta" className="gap-1.5">
            <Globe className="size-4 shrink-0" aria-hidden="true" />
            <span>Ficha OMP, ONIX 3.0 y Citaciones</span>
          </TabsTrigger>
          <TabsTrigger value="peers_minciencias" className="gap-1.5">
            <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
            <span className="tabular-nums">
              Pares Externos ({data.peerReviews.length}) y Minciencias
            </span>
          </TabsTrigger>
          <TabsTrigger value="stages_docs" className="gap-1.5">
            <FileText className="size-4 shrink-0" aria-hidden="true" />
            <span className="tabular-nums">
              Etapas y Galeradas ({data.documents.length})
            </span>
          </TabsTrigger>
          <TabsTrigger value="erp_kardex" className="gap-1.5">
            <Package className="size-4 shrink-0" aria-hidden="true" />
            <span className="tabular-nums">
              ERP: Costos y Kardex (Stock: {inv.currentStock})
            </span>
          </TabsTrigger>
        </MetrikScrollableTabsList>

        {/* ══════════════════════════════════════════════════════════════════ */}
        {/* TAB 1: FICHA OMP, METADATOS ONIX 3.0 Y CITACIÓN AUTOMÁTICA        */}
        {/* ══════════════════════════════════════════════════════════════════ */}
        <TabsContent value="omp_meta" className="space-y-5 min-w-0">
          {/* Salud ONIX compacta */}
          <div className="rounded-xl border border-border bg-surface-muted/40 p-4 space-y-2.5 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-mono uppercase tracking-widest text-fg-subtle">
                Índice de Completitud Internacional SIMEH / ONIX 3.0
              </span>
              <span className="font-display font-bold text-sm text-fg tabular-nums">
                {health.score} / 100 pts
              </span>
            </div>
            <Progress value={health.score} tone={progressTone} />
            {health.missingFields.length > 0 ? (
              <p className="text-xs text-fg-muted">
                Campos sugeridos para mejorar indexación internacional:{' '}
                <span className="font-medium text-fg">
                  {health.missingFields.join(' · ')}
                </span>
              </p>
            ) : (
              <p className="text-xs text-fg-muted">
                Metadatos completos para distribución ONIX 3.0, DOAB y depósito Crossref.
              </p>
            )}
          </div>

          {/* Citación académica instantánea en 4 estilos */}
          <div className="rounded-xl border border-border bg-surface p-4 space-y-3 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-display text-sm font-semibold text-fg">
                Citación Bibliográfica Instantánea (Catálogo PKP OMP)
              </h4>
              <Badge tone="neutral" size="sm">
                4 formatos
              </Badge>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 min-w-0">
              {[
                {
                  key: 'apa7',
                  label: 'APA 7.ª Edición',
                  val: data.citations.apa7,
                  mono: false,
                },
                {
                  key: 'ieee',
                  label: 'IEEE',
                  val: data.citations.ieee,
                  mono: false,
                },
                {
                  key: 'vancouver',
                  label: 'Vancouver',
                  val: data.citations.vancouver,
                  mono: false,
                },
                {
                  key: 'bibtex',
                  label: 'BibTeX (.bib)',
                  val: data.citations.bibtex,
                  mono: true,
                },
              ].map((c) => {
                const isCopied = copiedKey === c.key;
                return (
                  <div
                    key={c.key}
                    className="rounded-lg border border-border bg-bg/70 p-3 space-y-2 min-w-0"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] uppercase tracking-wider font-semibold text-fg">
                        {c.label}
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        leftIcon={
                          isCopied ? (
                            <Check className="text-success" aria-hidden="true" />
                          ) : (
                            <Copy aria-hidden="true" />
                          )
                        }
                        onClick={() => copyText(c.key, c.val)}
                      >
                        {isCopied ? 'Copiada' : 'Copiar'}
                      </Button>
                    </div>
                    <div
                      className={
                        c.mono
                          ? 'font-mono text-[11px] text-fg-muted whitespace-pre-wrap break-words'
                          : 'text-xs text-fg-muted break-words leading-relaxed'
                      }
                    >
                      {c.val}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Formulario de Metadatos Internacionales ONIX 3.0 / DOAB */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 min-w-0">
            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="omp-collection-series">
                Colección / Serie Editorial (OMP)
              </Label>
              <Input
                id="omp-collection-series"
                value={metaForm.collection_series}
                disabled={!canEdit || saving}
                onChange={(e) =>
                  setMetaForm({ ...metaForm, collection_series: e.target.value })
                }
                placeholder="Ej. Colección Ciencias Sociales y Jurídicas"
              />
            </div>

            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="omp-thema">
                Código Temático Thema (ONIX)
              </Label>
              <Input
                id="omp-thema"
                value={metaForm.thema}
                disabled={!canEdit || saving}
                onChange={(e) =>
                  setMetaForm({ ...metaForm, thema: e.target.value })
                }
                placeholder="Ej. JBF, LAQ, MK, KJM"
                className="font-mono"
              />
            </div>

            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="omp-license-cc">
                Licencia Acceso Abierto (DOAB / Crossref)
              </Label>
              <Select
                value={metaForm.license_cc}
                onValueChange={(val) =>
                  setMetaForm({ ...metaForm, license_cc: val })
                }
                disabled={!canEdit || saving}
              >
                <SelectTrigger id="omp-license-cc">
                  <SelectValue placeholder="Selecciona licencia" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="CC BY-NC-ND 4.0">
                    CC BY-NC-ND 4.0 (Institucional Estándar)
                  </SelectItem>
                  <SelectItem value="CC BY-NC-SA 4.0">
                    CC BY-NC-SA 4.0
                  </SelectItem>
                  <SelectItem value="CC BY 4.0">
                    CC BY 4.0 (Ciencia Abierta Plena)
                  </SelectItem>
                  <SelectItem value="Todos los derechos reservados">
                    Todos los derechos reservados (Comercial)
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="omp-committee-act">
                Acta Comité Editorial (Minciencias)
              </Label>
              <Input
                id="omp-committee-act"
                value={metaForm.editorial_committee_act}
                disabled={!canEdit || saving}
                onChange={(e) =>
                  setMetaForm({
                    ...metaForm,
                    editorial_committee_act: e.target.value,
                  })
                }
                placeholder="Ej. Acta N.º 04-2026 Comité Editorial"
              />
            </div>

            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="omp-deposit-number">
                N.º Depósito Legal (Biblioteca Nacional)
              </Label>
              <Input
                id="omp-deposit-number"
                value={metaForm.deposit_number}
                disabled={!canEdit || saving}
                onChange={(e) =>
                  setMetaForm({ ...metaForm, deposit_number: e.target.value })
                }
                placeholder="Ej. DL-2026-00841"
                className="font-mono tabular-nums"
              />
            </div>

            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="omp-compilatio-pct">
                % Similitud Compilatio Verificado
              </Label>
              <Input
                id="omp-compilatio-pct"
                type="number"
                min={0}
                max={100}
                value={metaForm.compilatio_pct}
                disabled={!canEdit || saving}
                onChange={(e) =>
                  setMetaForm({ ...metaForm, compilatio_pct: e.target.value })
                }
                placeholder="Ej. 11"
                className="tabular-nums"
              />
            </div>

            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="omp-project-name">
                Proyecto de Investigación Origen
              </Label>
              <Input
                id="omp-project-name"
                value={metaForm.project_name}
                disabled={!canEdit || saving}
                onChange={(e) =>
                  setMetaForm({ ...metaForm, project_name: e.target.value })
                }
                placeholder="Nombre o código del proyecto"
              />
            </div>

            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="omp-group-code">
                Código Grupo Scienti (COL...)
              </Label>
              <Input
                id="omp-group-code"
                value={metaForm.research_group_code}
                disabled={!canEdit || saving}
                onChange={(e) =>
                  setMetaForm({
                    ...metaForm,
                    research_group_code: e.target.value,
                  })
                }
                placeholder="Ej. COL0012345"
                className="font-mono tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 min-w-0">
            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="omp-synopsis-es">
                Sinopsis Académica en Español (ONIX TextType 03)
              </Label>
              <Textarea
                id="omp-synopsis-es"
                rows={3}
                value={metaForm.synopsis_es}
                disabled={!canEdit || saving}
                onChange={(e) =>
                  setMetaForm({ ...metaForm, synopsis_es: e.target.value })
                }
                placeholder="Resumen académico completo para ONIX 3.0, DOAB y Bonga..."
              />
            </div>

            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="omp-synopsis-en">
                Synopsis / Abstract in English (DOAB / Scopus Books)
              </Label>
              <Textarea
                id="omp-synopsis-en"
                rows={3}
                value={metaForm.synopsis_en}
                disabled={!canEdit || saving}
                onChange={(e) =>
                  setMetaForm({ ...metaForm, synopsis_en: e.target.value })
                }
                placeholder="English abstract for international indexing (DOAB, Scopus Books, WoS)..."
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2 border-t border-border">
            <div className="flex flex-wrap items-center gap-5">
              <div className="inline-flex items-center gap-2">
                <Checkbox
                  id="omp-in-doab"
                  checked={metaForm.in_doab}
                  disabled={!canEdit || saving}
                  onCheckedChange={(checked) =>
                    setMetaForm({ ...metaForm, in_doab: Boolean(checked) })
                  }
                />
                <Label htmlFor="omp-in-doab" className="cursor-pointer">
                  Indexado en DOAB
                </Label>
              </div>

              <div className="inline-flex items-center gap-2">
                <Checkbox
                  id="omp-in-scopus-books"
                  checked={metaForm.in_scopus_books}
                  disabled={!canEdit || saving}
                  onCheckedChange={(checked) =>
                    setMetaForm({
                      ...metaForm,
                      in_scopus_books: Boolean(checked),
                    })
                  }
                />
                <Label htmlFor="omp-in-scopus-books" className="cursor-pointer">
                  Indexado en Scopus Books / WoS BCI
                </Label>
              </div>
            </div>

            {canEdit ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                loading={saving}
                onClick={() => {
                  void postAction(
                    {
                      action: 'update_book_omp_metadata',
                      patch: {
                        ...metaForm,
                        compilatio_pct: metaForm.compilatio_pct
                          ? Number(metaForm.compilatio_pct)
                          : null,
                        print_run: metaForm.print_run
                          ? Number(metaForm.print_run)
                          : null,
                        retail_price_cop: metaForm.retail_price_cop
                          ? Number(metaForm.retail_price_cop)
                          : 0,
                      },
                    },
                    'Metadatos internacionales ONIX 3.0 / OMP actualizados.',
                  );
                }}
              >
                Guardar ficha ONIX 3.0 y gobernanza
              </Button>
            ) : null}
          </div>
        </TabsContent>

        {/* ══════════════════════════════════════════════════════════════════ */}
        {/* TAB 2: EVALUACIÓN DOBLE CIEGO Y BLINDAJE MINCIENCIAS               */}
        {/* ══════════════════════════════════════════════════════════════════ */}
        <TabsContent value="peers_minciencias" className="space-y-5 min-w-0">
          {/* Los 4 pilares Minciencias */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
            {shield.pillars.map((p) => (
              <Alert
                key={p.key}
                tone={p.ok ? 'success' : 'warning'}
                icon={
                  p.ok ? (
                    <CheckCircle2 className="size-4" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="size-4" aria-hidden="true" />
                  )
                }
              >
                <AlertTitle>{p.label}</AlertTitle>
                <AlertDescription>{p.detail}</AlertDescription>
              </Alert>
            ))}
          </div>

          {/* Tabla de Pares Evaluadores Externos */}
          <div className="space-y-3 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-display text-sm font-semibold text-fg tabular-nums">
                Evaluadores Externos Doble Ciego Registrados (
                {data.peerReviews.length})
              </h4>
            </div>

            <MetrikDataTable
              columns={peerColumns}
              data={data.peerReviews}
              stackOnMobile
              hideToolbar={data.peerReviews.length <= 5}
              pageSize={10}
              emptyTitle="Sin conceptos de pares externos"
              emptyDescription="Aún no se han registrado los dictámenes nominales de pares evaluadores externos para esta obra."
            />
          </div>

          {canEdit ? (
            <div className="rounded-xl border border-border bg-surface-muted/40 p-4 space-y-3 min-w-0">
              <h4 className="font-display text-sm font-semibold text-fg">
                Registrar Par Evaluador Externo (Doble Ciego Minciencias)
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 min-w-0">
                <div className="space-y-1.5 min-w-0">
                  <Label htmlFor="peer-name" required>
                    Nombre completo del par
                  </Label>
                  <Input
                    id="peer-name"
                    placeholder="Nombres y apellidos"
                    value={peerForm.reviewerName}
                    disabled={saving}
                    onChange={(e) =>
                      setPeerForm({ ...peerForm, reviewerName: e.target.value })
                    }
                  />
                </div>

                <div className="space-y-1.5 min-w-0">
                  <Label htmlFor="peer-institution" required>
                    Universidad / Institución externa
                  </Label>
                  <Input
                    id="peer-institution"
                    placeholder="Institución de filiación externa"
                    value={peerForm.reviewerInstitution}
                    disabled={saving}
                    onChange={(e) =>
                      setPeerForm({
                        ...peerForm,
                        reviewerInstitution: e.target.value,
                      })
                    }
                  />
                </div>

                <div className="space-y-1.5 min-w-0">
                  <Label htmlFor="peer-degree">Nivel de formación</Label>
                  <Select
                    value={peerForm.reviewerDegree}
                    onValueChange={(val) =>
                      setPeerForm({ ...peerForm, reviewerDegree: val })
                    }
                    disabled={saving}
                  >
                    <SelectTrigger id="peer-degree">
                      <SelectValue placeholder="Nivel académico" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Doctorado (PhD)">
                        Doctorado (PhD)
                      </SelectItem>
                      <SelectItem value="Posdoctorado">Posdoctorado</SelectItem>
                      <SelectItem value="Maestría (MSc/MA)">
                        Maestría (MSc/MA)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5 min-w-0">
                  <Label htmlFor="peer-orcid">ORCID del evaluador</Label>
                  <Input
                    id="peer-orcid"
                    placeholder="0000-0002-..."
                    value={peerForm.reviewerOrcid}
                    disabled={saving}
                    className="font-mono tabular-nums"
                    onChange={(e) =>
                      setPeerForm({
                        ...peerForm,
                        reviewerOrcid: e.target.value,
                      })
                    }
                  />
                </div>

                <div className="space-y-1.5 min-w-0">
                  <Label htmlFor="peer-result">Dictamen académico</Label>
                  <Select
                    value={peerForm.result}
                    onValueChange={(val) =>
                      setPeerForm({ ...peerForm, result: val })
                    }
                    disabled={saving}
                  >
                    <SelectTrigger id="peer-result">
                      <SelectValue placeholder="Selecciona dictamen" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="aprobado">
                        Aprobado sin modificaciones
                      </SelectItem>
                      <SelectItem value="aprobado_con_ajustes">
                        Aprobado con ajustes menores
                      </SelectItem>
                      <SelectItem value="rechazado">No aprobado</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5 min-w-0">
                  <Label htmlFor="peer-doc-url">
                    URL instrumento firmado (opcional)
                  </Label>
                  <Input
                    id="peer-doc-url"
                    placeholder="https://..."
                    value={peerForm.documentUrl}
                    disabled={saving}
                    onChange={(e) =>
                      setPeerForm({ ...peerForm, documentUrl: e.target.value })
                    }
                  />
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  loading={saving}
                  disabled={!peerForm.reviewerName.trim()}
                  leftIcon={<Plus aria-hidden="true" />}
                  onClick={async () => {
                    const ok = await postAction(
                      { action: 'add_peer_review', ...peerForm },
                      'Concepto de par evaluador externo registrado en el expediente.',
                    );
                    if (ok) {
                      setPeerForm((prev) => ({
                        ...prev,
                        reviewerName: '',
                        reviewerInstitution: '',
                        reviewerOrcid: '',
                        documentUrl: '',
                      }));
                    }
                  }}
                >
                  Guardar evaluación de par
                </Button>
              </div>
            </div>
          ) : null}
        </TabsContent>

        {/* ══════════════════════════════════════════════════════════════════ */}
        {/* TAB 3: TRAZABILIDAD POR ETAPAS Y GALERADAS (OMP)                   */}
        {/* ══════════════════════════════════════════════════════════════════ */}
        <TabsContent value="stages_docs" className="min-w-0">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 min-w-0">
            {/* Columna 1: Bitácora Auditable de Etapas */}
            <div className="space-y-3 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-display text-sm font-semibold text-fg">
                  Bitácora Auditable de Etapas Editoriales
                </h4>
                <Badge tone="neutral" size="sm">
                  <span className="tabular-nums">{data.stages.length} hitos</span>
                </Badge>
              </div>

              {data.stages.length === 0 ? (
                <EmptyState
                  icon={<FileText aria-hidden="true" />}
                  title="Sin hitos en la bitácora detallada"
                  description="Registra las actas o cierres de cada etapa editorial OMP para trazabilidad de auditoría."
                />
              ) : (
                <div className="space-y-2 min-w-0">
                  {data.stages.map((st) => (
                    <div
                      key={st.id}
                      className="rounded-xl border border-border bg-surface p-3 space-y-1 min-w-0"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-sans text-xs font-semibold text-fg">
                          {STAGE_LABELS[st.stage_name] || st.stage_name}
                        </span>
                        <Badge tone="success" size="sm">
                          <span className="font-mono tabular-nums">
                            {st.completed_at || st.started_at || 'Registrado'}
                          </span>
                        </Badge>
                      </div>
                      <p className="text-xs text-fg-muted break-words">
                        Responsable: {st.responsible_person || 'Equipo Editorial'}
                        {st.notes ? ` · ${st.notes}` : ''}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {canEdit ? (
                <div className="rounded-xl border border-border bg-surface-muted/40 p-3.5 space-y-3 min-w-0">
                  <div className="space-y-1.5 min-w-0">
                    <Label htmlFor="omp-stage-select">Etapa editorial OMP</Label>
                    <Select
                      value={stageForm.stageName}
                      onValueChange={(val) =>
                        setStageForm({ ...stageForm, stageName: val })
                      }
                      disabled={saving}
                    >
                      <SelectTrigger id="omp-stage-select">
                        <SelectValue placeholder="Selecciona etapa" />
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(STAGE_LABELS).map(([key, label]) => (
                          <SelectItem key={key} value={key}>
                            {label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5 min-w-0">
                    <Label htmlFor="omp-stage-notes">
                      Observación del hito o acta
                    </Label>
                    <Input
                      id="omp-stage-notes"
                      placeholder="Ej. Aprobado en sesión ordinaria..."
                      value={stageForm.notes}
                      disabled={saving}
                      onChange={(e) =>
                        setStageForm({ ...stageForm, notes: e.target.value })
                      }
                    />
                  </div>

                  <div className="flex justify-end">
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      loading={saving}
                      onClick={async () => {
                        const ok = await postAction(
                          { action: 'add_stage_entry', ...stageForm },
                          'Hito editorial registrado en la bitácora.',
                        );
                        if (ok) {
                          setStageForm((prev) => ({ ...prev, notes: '' }));
                        }
                      }}
                    >
                      Registrar hito en bitácora
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>

            {/* Columna 2: Archivos y Galeradas OMP */}
            <div className="space-y-3 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-display text-sm font-semibold text-fg">
                  Archivos y Galeradas OMP
                </h4>
                <Badge tone="neutral" size="sm">
                  <span className="tabular-nums">
                    {data.documents.length} archivos
                  </span>
                </Badge>
              </div>

              {data.documents.length === 0 ? (
                <EmptyState
                  icon={<FileText aria-hidden="true" />}
                  title="Sin galeradas o soportes adjuntos"
                  description="Vincula enlaces a manuscritos, informes Compilatio, cesiones patrimoniales o galeradas finales."
                />
              ) : (
                <div className="space-y-2 min-w-0">
                  {data.documents.map((d) => (
                    <div
                      key={d.id}
                      className="rounded-xl border border-border bg-surface p-3 flex items-center justify-between gap-3 min-w-0"
                    >
                      <div className="min-w-0">
                        <div className="font-sans text-xs font-semibold text-fg truncate">
                          {d.file_name}
                        </div>
                        <div className="text-xs text-fg-muted truncate">
                          {DOC_TYPE_LABELS[d.document_type] || d.document_type}
                        </div>
                      </div>
                      {d.file_url ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          asChild
                          className="shrink-0"
                        >
                          <a
                            href={d.file_url}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <span>Abrir</span>
                            <ExternalLink
                              className="size-3.5"
                              aria-hidden="true"
                            />
                          </a>
                        </Button>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}

              {canEdit ? (
                <div className="rounded-xl border border-border bg-surface-muted/40 p-3.5 space-y-3 min-w-0">
                  <div className="space-y-1.5 min-w-0">
                    <Label htmlFor="omp-doc-type">Tipo de soporte OMP</Label>
                    <Select
                      value={docForm.documentType}
                      onValueChange={(val) =>
                        setDocForm({ ...docForm, documentType: val })
                      }
                      disabled={saving}
                    >
                      <SelectTrigger id="omp-doc-type">
                        <SelectValue placeholder="Selecciona tipo" />
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(DOC_TYPE_LABELS).map(([key, label]) => (
                          <SelectItem key={key} value={key}>
                            {label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                    <div className="space-y-1.5 min-w-0">
                      <Label htmlFor="omp-doc-name" required>
                        Nombre del entregable
                      </Label>
                      <Input
                        id="omp-doc-name"
                        placeholder="Ej. Galerada_Final_v2.pdf"
                        value={docForm.fileName}
                        disabled={saving}
                        onChange={(e) =>
                          setDocForm({ ...docForm, fileName: e.target.value })
                        }
                      />
                    </div>

                    <div className="space-y-1.5 min-w-0">
                      <Label htmlFor="omp-doc-url">
                        Enlace Drive / Bonga / Storage
                      </Label>
                      <Input
                        id="omp-doc-url"
                        placeholder="https://..."
                        value={docForm.fileUrl}
                        disabled={saving}
                        onChange={(e) =>
                          setDocForm({ ...docForm, fileUrl: e.target.value })
                        }
                      />
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      loading={saving}
                      disabled={!docForm.fileName.trim()}
                      onClick={async () => {
                        const ok = await postAction(
                          { action: 'add_document', ...docForm },
                          'Soporte documental vinculado al expediente.',
                        );
                        if (ok) {
                          setDocForm((prev) => ({
                            ...prev,
                            fileName: '',
                            fileUrl: '',
                          }));
                        }
                      }}
                    >
                      Vincular archivo / galerada
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </TabsContent>

        {/* ══════════════════════════════════════════════════════════════════ */}
        {/* TAB 4: ERP UNIVERSITARIO — COSTEO DATAWAVE Y KARDEX DE EJEMPLARES  */}
        {/* ══════════════════════════════════════════════════════════════════ */}
        <TabsContent value="erp_kardex" className="min-w-0">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 min-w-0">
            {/* Columna 1: Costeo de Producción por Obra + DataWave */}
            <div className="space-y-4 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-display text-sm font-semibold text-fg flex items-center gap-1.5">
                  <Wallet
                    className="size-4 text-primary shrink-0"
                    aria-hidden="true"
                  />
                  <span>Costeo de Producción por Rubro y DataWave</span>
                </h4>
              </div>

              <div className="rounded-xl border border-border bg-surface-muted/50 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-fg-muted">
                  Costo acumulado registrado en esta obra
                </span>
                <span className="font-display text-lg font-bold text-fg tabular-nums">
                  {fmtCOP(
                    Number(book.final_cost || book.estimated_cost || 0),
                  )}
                </span>
              </div>

              {data.linkedDatawaveOrders &&
              data.linkedDatawaveOrders.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-fg-muted">
                  <span>Órdenes DataWave conciliadas:</span>
                  {data.linkedDatawaveOrders.map((po, idx) => (
                    <Badge key={`${String(po.poNumber)}-${idx}`} tone="info" size="sm">
                      <span className="font-mono tabular-nums">
                        OC {String(po.poNumber)}
                      </span>
                    </Badge>
                  ))}
                </div>
              ) : null}

              <MetrikDataTable
                columns={quoteColumns}
                data={data.quotes}
                stackOnMobile
                hideToolbar={data.quotes.length <= 5}
                pageSize={8}
                emptyTitle="Sin rubros desglosados"
                emptyDescription="Registra rubros individuales de corrección, diseño, diagramación o impresión asociados a la obra."
              />

              {canEdit ? (
                <div className="rounded-xl border border-border bg-surface-muted/40 p-3.5 space-y-3 min-w-0">
                  <div className="font-sans text-xs font-semibold text-fg">
                    Agregar Rubro de Producción / Orden DataWave
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                    <div className="sm:col-span-2 space-y-1.5 min-w-0">
                      <Label htmlFor="erp-cost-category">Rubro editorial</Label>
                      <Select
                        value={quoteForm.costCategory}
                        onValueChange={(val) =>
                          setQuoteForm({ ...quoteForm, costCategory: val })
                        }
                        disabled={saving}
                      >
                        <SelectTrigger id="erp-cost-category">
                          <SelectValue placeholder="Selecciona rubro" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Corrección de Estilo">
                            Corrección de Estilo
                          </SelectItem>
                          <SelectItem value="Diseño de Cubierta">
                            Diseño de Cubierta
                          </SelectItem>
                          <SelectItem value="Diagramación y Armada">
                            Diagramación y Armada
                          </SelectItem>
                          <SelectItem value="Impresión Tiraje / POD">
                            Impresión Tiraje / POD
                          </SelectItem>
                          <SelectItem value="Registro ISBN y DOI">
                            Registro ISBN (Cámara del Libro) y DOI
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5 min-w-0">
                      <Label htmlFor="erp-supplier-name">Proveedor</Label>
                      <Input
                        id="erp-supplier-name"
                        placeholder="Razón social o contratista"
                        value={quoteForm.supplierName}
                        disabled={saving}
                        onChange={(e) =>
                          setQuoteForm({
                            ...quoteForm,
                            supplierName: e.target.value,
                          })
                        }
                      />
                    </div>

                    <div className="space-y-1.5 min-w-0">
                      <Label htmlFor="erp-po-ref">N.º OC DataWave</Label>
                      <Input
                        id="erp-po-ref"
                        placeholder="Ej. 4500012890"
                        value={quoteForm.purchaseOrderRef}
                        disabled={saving}
                        className="font-mono tabular-nums"
                        onChange={(e) =>
                          setQuoteForm({
                            ...quoteForm,
                            purchaseOrderRef: e.target.value,
                          })
                        }
                      />
                    </div>

                    <div className="sm:col-span-2 space-y-1.5 min-w-0">
                      <Label htmlFor="erp-quote-amount" required>
                        Valor en COP
                      </Label>
                      <Input
                        id="erp-quote-amount"
                        type="number"
                        min={0}
                        placeholder="Ej. 2450000"
                        value={quoteForm.amount}
                        disabled={saving}
                        className="tabular-nums"
                        onChange={(e) =>
                          setQuoteForm({ ...quoteForm, amount: e.target.value })
                        }
                      />
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      loading={saving}
                      disabled={!quoteForm.amount}
                      onClick={async () => {
                        const ok = await postAction(
                          { action: 'add_cost_quote', ...quoteForm },
                          'Rubro de costo sumado a la obra.',
                        );
                        if (ok) {
                          setQuoteForm((prev) => ({
                            ...prev,
                            amount: '',
                            purchaseOrderRef: '',
                          }));
                        }
                      }}
                    >
                      Registrar costo en obra
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>

            {/* Columna 2: Kardex de Ejemplares Impresos, Ley y Ferias */}
            <div className="space-y-4 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-display text-sm font-semibold text-fg flex items-center gap-1.5">
                  <Package
                    className="size-4 text-info shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    Kardex de Ejemplares Impresos, Ley y Ferias (FILSAI / FILBo)
                  </span>
                </h4>
              </div>

              <MetrikKpiStrip columns={3} items={kardexKpis} />

              {totalEnteredUnits > 0 ? (
                <MetrikSegmentedBar
                  ariaLabel="Conciliación de inventario físico de ejemplares"
                  segments={[
                    {
                      id: 'bodega',
                      label: 'Saldo en bodega',
                      value: inv.currentStock,
                      tone: 'success',
                      detail: `${inv.currentStock} ej.`,
                    },
                    {
                      id: 'entregas',
                      label: 'Entregas / ferias',
                      value: inv.exitsTotal,
                      tone: 'info',
                      detail: `${inv.exitsTotal} ej.`,
                    },
                  ]}
                />
              ) : null}

              <MetrikDataTable
                columns={movementColumns}
                data={inv.movements}
                stackOnMobile
                hideToolbar={inv.movements.length <= 5}
                pageSize={8}
                emptyTitle="Sin movimientos de ejemplares"
                emptyDescription="Registra entradas de tiraje o salidas hacia depósito legal, bibliotecas, autores y ferias."
              />

              {canEdit ? (
                <div className="rounded-xl border border-border bg-surface-muted/40 p-3.5 space-y-3 min-w-0">
                  <div className="font-sans text-xs font-semibold text-fg">
                    Registrar Movimiento de Ejemplares
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 min-w-0">
                    <div className="sm:col-span-2 space-y-1.5 min-w-0">
                      <Label htmlFor="kardex-movement-type">
                        Tipo de movimiento
                      </Label>
                      <Select
                        value={kardexForm.movementType}
                        onValueChange={(mt) => {
                          setKardexForm({
                            ...kardexForm,
                            movementType: mt,
                            direction:
                              mt === 'tiraje_inicial' || mt === 'reimpresion'
                                ? 'entrada'
                                : 'salida',
                          });
                        }}
                        disabled={saving}
                      >
                        <SelectTrigger id="kardex-movement-type">
                          <SelectValue placeholder="Selecciona movimiento" />
                        </SelectTrigger>
                        <SelectContent>
                          {Object.entries(MOVEMENT_TYPE_LABELS).map(
                            ([key, label]) => (
                              <SelectItem key={key} value={key}>
                                {label}
                              </SelectItem>
                            ),
                          )}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5 min-w-0">
                      <Label htmlFor="kardex-quantity" required>
                        Cantidad
                      </Label>
                      <Input
                        id="kardex-quantity"
                        type="number"
                        min={1}
                        placeholder="Cant."
                        value={kardexForm.quantity}
                        disabled={saving}
                        className="tabular-nums"
                        onChange={(e) =>
                          setKardexForm({
                            ...kardexForm,
                            quantity: e.target.value,
                          })
                        }
                      />
                    </div>

                    <div className="sm:col-span-3 space-y-1.5 min-w-0">
                      <Label htmlFor="kardex-recipient">
                        Destinatario, acta o stand de feria
                      </Label>
                      <Input
                        id="kardex-recipient"
                        placeholder="Ej. Acta entrega Biblioteca Nacional / Stand FILBo Pabellón Universitario"
                        value={kardexForm.recipientOrEvent}
                        disabled={saving}
                        onChange={(e) =>
                          setKardexForm({
                            ...kardexForm,
                            recipientOrEvent: e.target.value,
                          })
                        }
                      />
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      loading={saving}
                      disabled={!kardexForm.quantity}
                      onClick={async () => {
                        const ok = await postAction(
                          { action: 'add_inventory_movement', ...kardexForm },
                          'Movimiento registrado en Kardex de ejemplares.',
                        );
                        if (ok) {
                          setKardexForm((prev) => ({
                            ...prev,
                            recipientOrEvent: '',
                          }));
                        }
                      }}
                    >
                      Registrar en Kardex
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </MetrikSectionCard>
  );
}
