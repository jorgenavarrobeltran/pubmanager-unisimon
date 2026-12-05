'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  Award,
  Building2,
  Globe2,
  Send,
  Search,
  CheckCircle2,
  Upload,
  Copy,
  Check,
  Clock,
  FileCheck2,
  ExternalLink,
  ShieldCheck,
  BookOpen,
  FileText,
  Newspaper,
  Megaphone,
  GraduationCap,
  Compass,
  ScrollText,
  Sparkles,
  Landmark,
  ArrowLeft,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import {
  OFFICIAL_MINCIENCIAS_PRODUCTS,
  UNISIMON_CAMPUSES,
  UNISIMON_FACULTIES,
  UNISIMON_RESEARCH_GROUPS,
  monthOptions,
  type MincienciasProductCode,
  type OriginType,
} from '@/lib/certificateTemplateMap';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Checkbox,
  Input,
  Label,
  MetrikKpiStrip,
  MetrikNativeShareButton,
  MetrikPageHeader,
  MetrikPageShell,
  MetrikScrollableTabsList,
  MetrikSearchInput,
  MetrikSectionCard,
  MetrikShareViewButton,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tabs,
  TabsContent,
  TabsTrigger,
  Textarea,
  cn,
  toast,
  type MetrikBadgeTone,
  type MetrikKpiItem,
} from '@/components/ui/metrik-patterns';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';
import { readInitialUrlParam, syncParamsToUrl } from '@/lib/useUrlSyncedState';

/* ─── Tipos e interfaces estrictas ───────────────────────────────────────── */

const ALLOWED_CERT_TABS = ['solicitar', 'consultar'] as const;
type CertTabKey = (typeof ALLOWED_CERT_TABS)[number];

const ALLOWED_ORIGINS = ['interno', 'externo'] as const;

const ALLOWED_PRODUCT_CODES = [
  'LIB',
  'CAP_LIB',
  'ERL',
  'NO_ESP',
  'LIB_DIV',
  'LIB_FOR',
  'MAN_GUI',
  'BOL',
] as const;

interface CatalogBook {
  id: string;
  title: string;
  isbn_print?: string | null;
  isbn_digital?: string | null;
  year_published?: number | null;
  repository_url?: string | null;
}

interface CatalogJournal {
  id: string;
  name: string;
  issn_print?: string | null;
  issn_online?: string | null;
}

interface SubmittedCertificateResult {
  ok?: boolean;
  trackingCode: string;
  consecutiveNumber: string;
  productTitle: string;
  certificatesCount: number;
  error?: string;
}

interface TrackingResultItem {
  id: string;
  trackingCode: string;
  consecutiveNumber?: string | null;
  verificationCode?: string | null;
  recipientName?: string | null;
  titleReference: string;
  productLabel: string;
  originType: OriginType;
  status: string;
  createdAt: string;
  issueDate?: string | null;
  observationNotes?: string | null;
  signedFileUrl?: string | null;
}

interface ResearcherPortalGetResponse {
  researcher?: {
    foundInDb?: boolean;
    docId?: string;
    name?: string;
    email?: string;
    campus?: string;
    faculty?: string;
    groupName?: string;
  } | null;
  error?: string;
}

const STATUS_META: Record<string, { label: string; tone: MetrikBadgeTone }> = {
  solicitado: { label: 'Recibido en Publicaciones', tone: 'info' },
  en_firma: { label: 'Proyectado — En Firma Vicerrectoría', tone: 'warning' },
  observado: { label: 'Con Observaciones (Revisar nota)', tone: 'danger' },
  firmado: { label: 'Firmado — Listo para Descarga', tone: 'success' },
  entregado: { label: 'Entregado Oficialmente', tone: 'success' },
  enviado: { label: 'Enviado al Investigador', tone: 'success' },
  generado: { label: 'Expedido', tone: 'info' },
  expedido: { label: 'Expedido — Listo para Descarga', tone: 'success' },
  atendido: { label: 'Atendido — Listo para Descarga', tone: 'success' },
};

const PRODUCT_ICON_MAP: Record<MincienciasProductCode, typeof BookOpen> = {
  LIB: BookOpen,
  CAP_LIB: FileText,
  ERL: FileCheck2,
  NO_ESP: Newspaper,
  LIB_DIV: Megaphone,
  LIB_FOR: GraduationCap,
  MAN_GUI: Compass,
  BOL: ScrollText,
};

const FILE_INPUT_CLASSES =
  'w-full max-w-full min-w-0 text-xs cursor-pointer file:mr-2.5 file:rounded-md file:border-0 file:bg-primary-soft file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-fg';

function splitFullName(fullName: string): { firstNames: string; lastNames: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 3) {
    const splitIdx = parts.length === 3 ? 1 : 2;
    return {
      firstNames: parts.slice(0, splitIdx).join(' '),
      lastNames: parts.slice(splitIdx).join(' '),
    };
  }
  if (parts.length === 2) {
    return { firstNames: parts[0], lastNames: parts[1] };
  }
  return { firstNames: fullName.trim(), lastNames: '' };
}

export default function SolicitarCertificadoPage() {
  const { profile } = useAuth();

  // Estado sincronizado con URL sin setState síncrono en useEffect
  const [activeTab, setActiveTab] = useState<CertTabKey>(() =>
    readInitialUrlParam('tab', 'solicitar', ALLOWED_CERT_TABS),
  );
  const [originType, setOriginType] = useState<OriginType>(() =>
    readInitialUrlParam('origin', 'interno', ALLOWED_ORIGINS),
  );
  const [productCode, setProductCode] = useState<MincienciasProductCode>(() =>
    readInitialUrlParam('producto', 'LIB', ALLOWED_PRODUCT_CODES),
  );

  // Catálogo interno para autocompletar obras Unisimón
  const [catalogBooks, setCatalogBooks] = useState<CatalogBook[]>([]);
  const [catalogJournals, setCatalogJournals] = useState<CatalogJournal[]>([]);
  const [catalogQuery, setCatalogQuery] = useState('');

  // Datos del investigador solicitante
  const [tipoDocumento, setTipoDocumento] = useState('C.C.');
  const [numeroDocumento, setNumeroDocumento] = useState('');
  const [nombres, setNombres] = useState('');
  const [apellidos, setApellidos] = useState('');
  const [correo, setCorreo] = useState('');
  const [sede, setSede] = useState<string>('Barranquilla');
  const [facultad, setFacultad] = useState<string>(UNISIMON_FACULTIES[0]);
  const [grupoSelect, setGrupoSelect] = useState<string>(UNISIMON_RESEARCH_GROUPS[0]);
  const [grupoOtro, setGrupoOtro] = useState('');
  const [lookingUpResearcher, setLookingUpResearcher] = useState(false);

  // Campos bibliográficos dinámicos (inicializados con parámetros de URL si existen)
  const [fields, setFields] = useState<Record<string, string>>(() => {
    const currentYear = String(new Date().getFullYear());
    const qTitle = readInitialUrlParam<string>('title', '');
    const qYear = readInitialUrlParam<string>('year', '');
    const qIsbn = readInitialUrlParam<string>('isbn', '');
    const initialFields: Record<string, string> = {
      mes_publicacion: 'septiembre',
      anio_publicacion: qYear || currentYear,
      anio_financiacion: qYear || currentYear,
      subtipo_divulgacion: 'libro',
      tipo_producto: 'Cartilla divulgativa',
      ruta_circulacion: 'regional',
      periodicidad: 'semestral',
      rol_editorial: 'Editor General',
      tipo_codigo: 'ISSN',
    };
    if (qTitle) {
      initialFields.libro_titulo = qTitle;
      initialFields.titulo_obra = qTitle;
      initialFields.titulo_publicacion = qTitle;
    }
    if (qIsbn) {
      initialFields.isbn_digital = qIsbn;
      initialFields.isbn_deposito = qIsbn;
    }
    return initialFields;
  });

  // Soportes documentales (hasta 3 ranuras) + declaración juramentada
  const [file0, setFile0] = useState<File | null>(null);
  const [file1, setFile1] = useState<File | null>(null);
  const [file2, setFile2] = useState<File | null>(null);
  const [declaracion, setDeclaracion] = useState(false);

  // Estado de radicación
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submittedResult, setSubmittedResult] = useState<SubmittedCertificateResult | null>(
    null,
  );
  const [copiedTracking, setCopiedTracking] = useState(false);

  // Estado de consulta / seguimiento
  const [trackingQuery, setTrackingQuery] = useState<string>(() =>
    readInitialUrlParam<string>('radicado', ''),
  );
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [trackingResults, setTrackingResults] = useState<TrackingResultItem[] | null>(
    null,
  );
  const [trackingError, setTrackingError] = useState('');

  // Sincronización con URL (?tab=...&origin=...&producto=...&radicado=...)
  useEffect(() => {
    syncParamsToUrl(
      {
        tab: activeTab,
        origin: activeTab === 'solicitar' ? originType : null,
        producto: activeTab === 'solicitar' ? productCode : null,
        radicado: activeTab === 'consultar' ? trackingQuery.trim() : null,
      },
      {
        tab: 'solicitar',
        origin: 'interno',
        producto: 'LIB',
      },
    );
  }, [activeTab, originType, productCode, trackingQuery]);

  // Carga inicial diferida del catálogo de libros y revistas (cumple react-hooks/set-state-in-effect)
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const res = await fetch('/api/public/certificate-request?catalog=1');
          if (!res.ok || !active) return;
          const data = (await res.json()) as {
            books?: CatalogBook[];
            journals?: CatalogJournal[];
          };
          if (!active) return;
          setCatalogBooks(data.books || []);
          setCatalogJournals(data.journals || []);
        } catch {
          // Silencioso: el catálogo es un apoyo opcional de autocompletado
        }
      })();
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, []);

  const applyResearcherData = useCallback(
    (r: NonNullable<ResearcherPortalGetResponse['researcher']>) => {
      if (r.docId) {
        setNumeroDocumento((prev) => prev || r.docId || '');
        setTrackingQuery((prev) => prev || r.docId || '');
      }
      if (r.email && !r.email.endsWith('@docentes.unisimon.edu.co')) {
        setCorreo((prev) => prev || r.email || '');
      }
      if (r.name) {
        const { firstNames, lastNames } = splitFullName(r.name);
        if (firstNames) setNombres((prev) => prev || firstNames);
        if (lastNames) setApellidos((prev) => prev || lastNames);
      }
      if (r.campus && (UNISIMON_CAMPUSES as readonly string[]).includes(r.campus)) {
        setSede(r.campus);
      }
      if (r.faculty && (UNISIMON_FACULTIES as readonly string[]).includes(r.faculty)) {
        setFacultad(r.faculty);
      }
      if (r.groupName) {
        if ((UNISIMON_RESEARCH_GROUPS as readonly string[]).includes(r.groupName)) {
          setGrupoSelect(r.groupName);
        } else {
          setGrupoSelect('__otro__');
          setGrupoOtro(r.groupName);
        }
      }
    },
    [],
  );

  // Autocompletado desde sesión autenticada y /api/public/researcher-portal (diferido sin setState síncrono)
  useEffect(() => {
    if (!profile) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void (async () => {
        if (!active) return;
        const docId = profile.doc_id || '';
        const mail =
          profile.email && !profile.email.endsWith('@docentes.unisimon.edu.co')
            ? profile.email
            : '';

        if (docId) {
          setNumeroDocumento((prev) => prev || docId);
          setTrackingQuery((prev) => prev || docId);
        }
        if (mail) {
          setCorreo((prev) => prev || mail);
        }
        if (
          profile.canonical_faculty &&
          (UNISIMON_FACULTIES as readonly string[]).includes(profile.canonical_faculty)
        ) {
          setFacultad(profile.canonical_faculty);
        }
        if (profile.full_name) {
          const { firstNames, lastNames } = splitFullName(profile.full_name);
          if (firstNames) setNombres((prev) => prev || firstNames);
          if (lastNames) setApellidos((prev) => prev || lastNames);
        }

        if (docId || mail) {
          try {
            const res = await fetch(
              `/api/public/researcher-portal?doc_id=${encodeURIComponent(docId)}&email=${encodeURIComponent(mail)}`,
            );
            if (!res.ok || !active) return;
            const data = (await res.json()) as ResearcherPortalGetResponse;
            if (active && data.researcher) {
              applyResearcherData(data.researcher);
            }
          } catch {
            // Silencioso si no hay conexión momentánea
          }
        }
      })();
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [profile, applyResearcherData]);

  const handleManualResearcherLookup = async () => {
    const docClean = numeroDocumento.replace(/\D/g, '');
    const mailClean = correo.trim();
    if (!docClean && !mailClean) {
      toast.info(
        'Ingresa primero tu número de identificación o correo @unisimon.edu.co para autocompletar.',
      );
      return;
    }
    setLookingUpResearcher(true);
    try {
      const res = await fetch(
        `/api/public/researcher-portal?doc_id=${encodeURIComponent(docClean)}&email=${encodeURIComponent(mailClean)}`,
      );
      const data = (await res.json()) as ResearcherPortalGetResponse;
      if (!res.ok || !data.researcher) {
        toast.error(data.error || 'No se encontraron registros para esa cédula o correo.');
        return;
      }
      const r = data.researcher;
      if (r.name) {
        const { firstNames, lastNames } = splitFullName(r.name);
        if (firstNames) setNombres(firstNames);
        if (lastNames) setApellidos(lastNames);
      }
      if (r.docId) setNumeroDocumento(r.docId);
      if (r.email && !r.email.endsWith('@docentes.unisimon.edu.co')) setCorreo(r.email);
      applyResearcherData(r);
      toast.success(
        r.foundInDb
          ? `Datos institucionales cargados: ${r.name}`
          : 'Parámetros de unidad académica actualizados.',
      );
    } catch {
      toast.error('Error de conexión al consultar la base de investigadores.');
    } finally {
      setLookingUpResearcher(false);
    }
  };

  const handleTrackSearch = useCallback(
    async (e?: FormEvent, overrideCode?: string) => {
      if (e) e.preventDefault();
      const q = (overrideCode ?? trackingQuery).trim();
      if (!q) return;
      setTrackingLoading(true);
      setTrackingError('');
      setTrackingResults(null);
      try {
        const res = await fetch(
          `/api/public/certificate-request?tracking=${encodeURIComponent(q)}`,
        );
        const json = (await res.json()) as {
          results?: TrackingResultItem[];
          error?: string;
        };
        if (!res.ok) {
          setTrackingError(json.error || 'No se pudo consultar el radicado.');
        } else {
          setTrackingResults(json.results || []);
        }
      } catch {
        setTrackingError('Error de conexión al consultar el estado.');
      } finally {
        setTrackingLoading(false);
      }
    },
    [trackingQuery],
  );

  // Si la URL llega con ?tab=consultar&radicado=..., dispara la consulta inicial diferida
  useEffect(() => {
    const initialRad = readInitialUrlParam<string>('radicado', '').trim();
    const initialTab = readInitialUrlParam('tab', 'solicitar', ALLOWED_CERT_TABS);
    if (initialTab !== 'consultar' || !initialRad) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void (async () => {
        if (!active) return;
        setTrackingLoading(true);
        setTrackingError('');
        try {
          const res = await fetch(
            `/api/public/certificate-request?tracking=${encodeURIComponent(initialRad)}`,
          );
          const json = (await res.json()) as {
            results?: TrackingResultItem[];
            error?: string;
          };
          if (!active) return;
          if (!res.ok) {
            setTrackingError(json.error || 'No se pudo consultar el radicado.');
          } else {
            setTrackingResults(json.results || []);
          }
        } catch {
          if (active) setTrackingError('Error de conexión al consultar el estado.');
        } finally {
          if (active) setTrackingLoading(false);
        }
      })();
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, []);

  const updateField = (key: string, val: string) => {
    setFields((prev) => ({ ...prev, [key]: val }));
  };

  const selectedProduct = useMemo(
    () =>
      OFFICIAL_MINCIENCIAS_PRODUCTS.find((p) => p.code === productCode) ??
      OFFICIAL_MINCIENCIAS_PRODUCTS[0],
    [productCode],
  );

  const isResearchProduct = productCode === 'LIB' || productCode === 'CAP_LIB';

  const maxPagesAllowed =
    fields.tipo_producto === 'Cartilla divulgativa'
      ? 25
      : fields.tipo_producto === 'Manual no especializado'
        ? 20
        : 8;
  const enteredPages = parseInt((fields.paginas_totales || '').replace(/\D/g, ''), 10);
  const exceedsNoEspPages =
    productCode === 'NO_ESP' && !Number.isNaN(enteredPages) && enteredPages > maxPagesAllowed;

  const filteredCatalogBooks = useMemo(() => {
    const q = catalogQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    return catalogBooks
      .filter(
        (b) =>
          b.title.toLowerCase().includes(q) ||
          (b.isbn_digital || '').toLowerCase().includes(q) ||
          (b.isbn_print || '').toLowerCase().includes(q),
      )
      .slice(0, 6);
  }, [catalogBooks, catalogQuery]);

  const handleSelectCatalogBook = (b: CatalogBook) => {
    const cleanBonga = (b.repository_url || '')
      .trim()
      .replace(/^http:\/\/hdl\.handle\.net\//i, 'https://hdl.handle.net/')
      .replace(/^http:\/\/bonga\.unisimon\.edu\.co\//i, 'https://bonga.unisimon.edu.co/');
    setFields((prev) => ({
      ...prev,
      libro_titulo: b.title,
      titulo_obra: b.title,
      titulo_publicacion: b.title,
      isbn_digital: b.isbn_digital || '',
      isbn_impreso: b.isbn_print || '',
      isbn_deposito: b.isbn_digital || b.isbn_print || '',
      anio_publicacion: b.year_published
        ? String(b.year_published)
        : prev.anio_publicacion,
      anio_financiacion: b.year_published
        ? String(b.year_published)
        : prev.anio_financiacion,
      url_bonga: cleanBonga || prev.url_bonga || '',
      enlace_repositorio: cleanBonga || prev.enlace_repositorio || '',
    }));
    setCatalogQuery('');
    toast.success(`Obra seleccionada del catálogo: ${b.title}`);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError('');

    if (exceedsNoEspPages) {
      setSubmitError(
        `Según Minciencias, un(a) "${fields.tipo_producto}" no puede superar ${maxPagesAllowed} páginas.`,
      );
      return;
    }

    if (
      originType === 'externo' &&
      !file0 &&
      !fields.url_certificado_editorial_externa?.trim()
    ) {
      setSubmitError(
        'En publicaciones con Editorial Externa es obligatorio adjuntar el PDF del Certificado de la Editorial Editora (o indicar su enlace verificable).',
      );
      return;
    }

    if (!declaracion) {
      setSubmitError(
        'Debes marcar la casilla de declaración juramentada de veracidad antes de radicar.',
      );
      return;
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('origin_type', originType);
      fd.append('product_code', productCode);
      fd.append('tipo_documento', tipoDocumento);
      fd.append('numero_documento', numeroDocumento);
      fd.append('nombres', nombres);
      fd.append('apellidos', apellidos);
      fd.append('correo', correo);
      fd.append('sede', sede);
      fd.append('facultad', facultad);
      fd.append('grupo', grupoSelect === '__otro__' ? grupoOtro : grupoSelect);
      fd.append('declaracion_juramentada', String(declaracion));

      const mergedFields: Record<string, string> = {
        ...fields,
        entidad_financiadora:
          fields.entidad_financiadora ||
          (originType === 'interno' ? 'Universidad Simón Bolívar' : ''),
      };

      Object.entries(mergedFields).forEach(([k, v]) => {
        if (v !== undefined && v !== null) fd.append(k, v);
      });

      if (file0) {
        fd.append(
          'file_label_0',
          originType === 'externo'
            ? 'Certificado Oficial de la Editorial Externa'
            : 'Ejemplar / Soporte Principal (PDF)',
        );
        fd.append('support_file_0', file0);
      }
      if (file1) {
        fd.append('file_label_1', 'Ejemplar PDF / Portada, Créditos e Índice');
        fd.append('support_file_1', file1);
      }
      if (file2) {
        fd.append('file_label_2', 'Soporte Proyecto / Financiación / Syllabus');
        fd.append('support_file_2', file2);
      }

      const res = await fetch('/api/public/certificate-request', {
        method: 'POST',
        body: fd,
      });
      const json = (await res.json()) as SubmittedCertificateResult;
      if (!res.ok || !json.ok) {
        setSubmitError(json.error || 'No fue posible registrar la solicitud.');
      } else {
        setSubmittedResult(json);
        toast.success(`Solicitud radicada con código ${json.trackingCode}`);
      }
    } catch {
      setSubmitError(
        'Error de red al enviar la solicitud. Verifica tu conexión e inténtalo nuevamente.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const summaryKpis = useMemo<MetrikKpiItem[]>(
    () => [
      {
        id: 'kpi-origin',
        label: 'Origen editorial',
        value: originType === 'interno' ? 'Sello Unisimón' : 'Editorial Externa',
        hint:
          originType === 'interno'
            ? 'Validación directa en catálogo'
            : 'Con certificado externo adjunto',
        icon:
          originType === 'interno' ? (
            <Building2 aria-hidden="true" />
          ) : (
            <Globe2 aria-hidden="true" />
          ),
      },
      {
        id: 'kpi-product',
        label: 'Tipología activa',
        value: selectedProduct.code,
        hint: selectedProduct.shortTitle,
        icon: <Award aria-hidden="true" />,
      },
      {
        id: 'kpi-count',
        label: 'Certificados a expedir',
        value: selectedProduct.certificatesCount,
        hint:
          selectedProduct.certificatesCount === 2
            ? 'Aval tipología + Créditos financiación'
            : 'Certificación oficial única',
        icon: <FileCheck2 aria-hidden="true" />,
      },
      {
        id: 'kpi-signer',
        label: 'Instancia firmante',
        value:
          selectedProduct.signer === 'vicerrector' ? 'Vicerrectoría' : 'Jefatura Pub.',
        hint: selectedProduct.block,
        icon: <Landmark aria-hidden="true" />,
      },
    ],
    [originType, selectedProduct],
  );

  const trackingColumns = useMemo<ColumnDef<TrackingResultItem>[]>(
    () => [
      {
        id: 'radicado',
        header: 'Código radicado',
        accessorFn: (row) => row.trackingCode,
        cell: ({ row }) => (
          <div className="space-y-0.5 min-w-0">
            <span className="font-mono text-xs font-semibold text-primary">
              {row.original.trackingCode}
            </span>
            {row.original.consecutiveNumber ? (
              <div className="font-mono text-[11px] text-fg-muted">
                {row.original.consecutiveNumber}
              </div>
            ) : null}
          </div>
        ),
      },
      {
        id: 'publicacion',
        header: 'Publicación y tipología',
        accessorFn: (row) => row.titleReference,
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div className="space-y-1 min-w-0 max-w-lg">
              <div className="font-medium text-xs sm:text-sm text-fg line-clamp-2">
                {item.titleReference}
              </div>
              <div className="text-xs text-fg-muted tabular-nums">
                {item.productLabel} · Solicitud del{' '}
                {new Date(item.createdAt).toLocaleDateString('es-CO')}
              </div>
              {item.observationNotes ? (
                <Alert tone="danger" className="py-2 px-3 mt-1">
                  <AlertDescription className="text-xs">
                    <strong>Observación:</strong> {item.observationNotes}
                  </AlertDescription>
                </Alert>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'origen',
        header: 'Origen',
        accessorFn: (row) => row.originType,
        cell: ({ row }) => (
          <Badge
            tone={row.original.originType === 'interno' ? 'primary' : 'warning'}
            size="sm"
          >
            {row.original.originType === 'interno'
              ? 'Sello Unisimón'
              : 'Editorial Externa'}
          </Badge>
        ),
      },
      {
        id: 'estado',
        header: 'Estado actual',
        accessorFn: (row) => row.status,
        cell: ({ row }) => {
          const st = STATUS_META[row.original.status] || {
            label: row.original.status,
            tone: 'neutral' as const,
          };
          return (
            <Badge tone={st.tone} size="sm">
              {st.label}
            </Badge>
          );
        },
      },
      {
        id: 'acciones',
        header: 'Acciones',
        cell: ({ row }) => {
          const item = row.original;
          const st = STATUS_META[item.status] || { label: item.status, tone: 'neutral' };
          return (
            <div
              data-stack-full="true"
              className="w-full flex flex-wrap items-center gap-2"
            >
              {item.signedFileUrl ? (
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  leftIcon={<FileCheck2 aria-hidden="true" />}
                  rightIcon={<ExternalLink aria-hidden="true" />}
                >
                  <a
                    href={item.signedFileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Descargar PDF
                  </a>
                </Button>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-xs text-fg-muted">
                  <Clock className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>En gestión editorial</span>
                </span>
              )}

              <MetrikNativeShareButton
                title={`Seguimiento ${item.trackingCode} — Unisimón`}
                text={`Solicitud de certificado editorial (${item.trackingCode}): "${item.titleReference}".\nEstado actual: ${st.label}.`}
                url={
                  item.signedFileUrl ||
                  (typeof window !== 'undefined'
                    ? `${window.location.origin}/solicitar-certificado?tab=consultar&radicado=${encodeURIComponent(item.trackingCode)}`
                    : undefined)
                }
                label="Compartir"
              />
            </div>
          );
        },
      },
    ],
    [],
  );

  const monthList = useMemo(() => monthOptions(), []);

  return (
    <MetrikPageShell>
      <div className="max-w-5xl mx-auto w-full min-w-0 space-y-4 sm:space-y-6">
        {/* 1. Cabecera institucional Metri-K */}
        <MetrikPageHeader
          eyebrow="UNIVERSIDAD SIMÓN BOLÍVAR · DEPARTAMENTO DE PUBLICACIONES"
          badgeText="Modelo Minciencias 2024"
          badgeTone="primary"
          title="Solicitud de Certificación y/o Aval de Publicaciones Bibliográficas"
          description="Ventanilla oficial para docentes e investigadores Unisimón — Convocatoria Nacional de Reconocimiento y Medición de Grupos e Investigadores Minciencias."
          actions={
            <>
              <Button
                asChild
                variant="outline"
                size="sm"
                leftIcon={<ArrowLeft aria-hidden="true" />}
              >
                <Link href="/solicitar">8 Servicios Editoriales</Link>
              </Button>
              <Button
                asChild
                variant="outline"
                size="sm"
                leftIcon={<ShieldCheck aria-hidden="true" />}
              >
                <Link href="/verificar">Validar QR</Link>
              </Button>
              <MetrikShareViewButton
                title="Certificados y Avales Minciencias — Unisimón"
                summaryText="Portal de solicitud y seguimiento de certificados bibliográficos — Universidad Simón Bolívar."
              />
            </>
          }
        />

        {/* 2. Navegación principal por pestañas táctiles */}
        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as CertTabKey)}
          className="space-y-4 sm:space-y-6"
        >
          <MetrikScrollableTabsList>
            <TabsTrigger value="solicitar">
              <Send className="size-4 mr-1.5" aria-hidden="true" />
              <span>Radicar Nueva Solicitud</span>
            </TabsTrigger>
            <TabsTrigger value="consultar">
              <Search className="size-4 mr-1.5" aria-hidden="true" />
              <span>Consultar Estado / Descargar Certificado</span>
            </TabsTrigger>
          </MetrikScrollableTabsList>

          {/* ============================================================== */}
          {/* PESTAÑA 1: RADICAR NUEVA SOLICITUD                             */}
          {/* ============================================================== */}
          <TabsContent value="solicitar" className="space-y-4 sm:space-y-6">
            {submittedResult ? (
              <MetrikSectionCard
                eyebrow="CONFIRMACIÓN OFICIAL DE RADICADO"
                title="Solicitud Radicada Exitosamente"
                description={`Tu solicitud para "${submittedResult.productTitle}" ingresó a la bandeja del Departamento de Publicaciones (${
                  submittedResult.certificatesCount === 2
                    ? 'se proyectarán los 2 certificados oficiales requeridos por Minciencias'
                    : 'se proyectará 1 certificado oficial'
                }).`}
              >
                <div className="space-y-5">
                  <div className="rounded-xl border border-primary/40 bg-primary-soft/30 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                      <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                        Código de radicado y seguimiento
                      </div>
                      <div className="font-mono text-xl sm:text-2xl font-bold text-primary tabular-nums break-all">
                        {submittedResult.trackingCode}
                      </div>
                      {submittedResult.consecutiveNumber ? (
                        <div className="text-xs text-fg-muted font-mono tabular-nums">
                          Consecutivo interno: {submittedResult.consecutiveNumber}
                        </div>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        leftIcon={
                          copiedTracking ? (
                            <Check aria-hidden="true" />
                          ) : (
                            <Copy aria-hidden="true" />
                          )
                        }
                        onClick={() => {
                          void navigator.clipboard.writeText(submittedResult.trackingCode);
                          setCopiedTracking(true);
                          toast.success('Código de radicado copiado al portapapeles.');
                          window.setTimeout(() => setCopiedTracking(false), 2500);
                        }}
                      >
                        {copiedTracking ? 'Copiado' : 'Copiar código'}
                      </Button>

                      <MetrikNativeShareButton
                        title={`Radicado ${submittedResult.trackingCode} — Unisimón`}
                        text={`Solicitud de certificado editorial radicada en PubManager Unisimón.\nCódigo de seguimiento: ${submittedResult.trackingCode}\nObra: ${submittedResult.productTitle}`}
                        url={
                          typeof window !== 'undefined'
                            ? `${window.location.origin}/solicitar-certificado?tab=consultar&radicado=${encodeURIComponent(submittedResult.trackingCode)}`
                            : undefined
                        }
                        label="Compartir radicado"
                      />
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:justify-end gap-2.5">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        const code = submittedResult.trackingCode;
                        setSubmittedResult(null);
                        setTrackingQuery(code);
                        setActiveTab('consultar');
                        void handleTrackSearch(undefined, code);
                      }}
                    >
                      Ver seguimiento de mi solicitud
                    </Button>
                    <Button
                      type="button"
                      variant="primary"
                      onClick={() => {
                        setSubmittedResult(null);
                        setFile0(null);
                        setFile1(null);
                        setFile2(null);
                        setDeclaracion(false);
                      }}
                    >
                      Radicar otra publicación
                    </Button>
                  </div>
                </div>
              </MetrikSectionCard>
            ) : (
              <form
                onSubmit={(e) => {
                  void handleSubmit(e);
                }}
                className="space-y-4 sm:space-y-5"
              >
                {/* Tira ejecutiva en vivo de la configuración elegida */}
                <MetrikKpiStrip items={summaryKpis} columns={4} />

                {/* PASO 1: DATOS DEL DOCENTE / INVESTIGADOR */}
                <MetrikSectionCard
                  eyebrow="PASO 1 DE 5 · IDENTIFICACIÓN DEL SOLICITANTE"
                  title="Datos del Docente / Investigador Solicitante"
                  description="Ingresa tu cédula o correo institucional y pulsa Autocompletar para cargar tu facultad, sede y grupo de investigación."
                  actions={
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      loading={lookingUpResearcher}
                      leftIcon={<Sparkles aria-hidden="true" />}
                      onClick={() => {
                        void handleManualResearcherLookup();
                      }}
                    >
                      Autocompletar perfil
                    </Button>
                  }
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5 min-w-0">
                      <Label htmlFor="cert-tipo-doc" required>
                        Tipo de identificación
                      </Label>
                      <Select value={tipoDocumento} onValueChange={setTipoDocumento}>
                        <SelectTrigger id="cert-tipo-doc">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="C.C.">Cédula de ciudadanía (C.C.)</SelectItem>
                          <SelectItem value="C.E.">Cédula de extranjería (C.E.)</SelectItem>
                          <SelectItem value="Pasaporte">Pasaporte</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5 min-w-0">
                      <Label htmlFor="cert-num-doc" required>
                        Número de identificación
                      </Label>
                      <Input
                        id="cert-num-doc"
                        required
                        value={numeroDocumento}
                        onChange={(e) => setNumeroDocumento(e.target.value)}
                        placeholder="Sin puntos ni espacios"
                        className="font-mono"
                      />
                    </div>

                    <div className="space-y-1.5 min-w-0">
                      <Label htmlFor="cert-nombres" required>
                        Nombres
                      </Label>
                      <Input
                        id="cert-nombres"
                        required
                        value={nombres}
                        onChange={(e) => setNombres(e.target.value)}
                        placeholder="Ej: Sandra Viviana"
                      />
                    </div>

                    <div className="space-y-1.5 min-w-0">
                      <Label htmlFor="cert-apellidos" required>
                        Apellidos
                      </Label>
                      <Input
                        id="cert-apellidos"
                        required
                        value={apellidos}
                        onChange={(e) => setApellidos(e.target.value)}
                        placeholder="Ej: Díaz Rincón"
                      />
                    </div>

                    <div className="space-y-1.5 min-w-0">
                      <Label htmlFor="cert-correo" required>
                        Correo institucional
                      </Label>
                      <Input
                        id="cert-correo"
                        required
                        type="email"
                        value={correo}
                        onChange={(e) => setCorreo(e.target.value)}
                        placeholder="nombre.apellido@unisimon.edu.co"
                      />
                    </div>

                    <div className="space-y-1.5 min-w-0">
                      <Label htmlFor="cert-sede" required>
                        Sede
                      </Label>
                      <Select value={sede} onValueChange={setSede}>
                        <SelectTrigger id="cert-sede">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {UNISIMON_CAMPUSES.map((s) => (
                            <SelectItem key={s} value={s}>
                              {s}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5 min-w-0">
                      <Label htmlFor="cert-facultad" required>
                        Facultad / Unidad Académica
                      </Label>
                      <Select value={facultad} onValueChange={setFacultad}>
                        <SelectTrigger id="cert-facultad">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {UNISIMON_FACULTIES.map((f) => (
                            <SelectItem key={f} value={f}>
                              {f}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5 min-w-0">
                      <Label htmlFor="cert-grupo" required>
                        Grupo de Investigación
                      </Label>
                      <Select value={grupoSelect} onValueChange={setGrupoSelect}>
                        <SelectTrigger id="cert-grupo">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {UNISIMON_RESEARCH_GROUPS.map((g) => (
                            <SelectItem key={g} value={g}>
                              {g}
                            </SelectItem>
                          ))}
                          <SelectItem value="__otro__">
                            Otro grupo de investigación...
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {grupoSelect === '__otro__' ? (
                      <div className="space-y-1.5 sm:col-span-2 min-w-0">
                        <Label htmlFor="cert-grupo-otro" required>
                          Especifique el Grupo de Investigación
                        </Label>
                        <Input
                          id="cert-grupo-otro"
                          required
                          value={grupoOtro}
                          onChange={(e) => setGrupoOtro(e.target.value)}
                          placeholder="Nombre oficial del grupo"
                        />
                      </div>
                    ) : null}
                  </div>
                </MetrikSectionCard>

                {/* PASO 2: ORIGEN EDITORIAL (INTERNO VS EXTERNO) */}
                <MetrikSectionCard
                  eyebrow="PASO 2 DE 5 · SELLO EDITORIAL"
                  title="Origen Editorial de la Publicación"
                  description="Indica si la obra fue editada por Ediciones Universidad Simón Bolívar o por una editorial externa."
                >
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <button
                        type="button"
                        aria-pressed={originType === 'interno'}
                        onClick={() => setOriginType('interno')}
                        className={cn(
                          'w-full min-w-0 rounded-xl border p-4 text-left transition-colors duration-fast space-y-2',
                          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          originType === 'interno'
                            ? 'border-primary bg-primary-soft/35'
                            : 'border-border bg-surface hover:bg-surface-muted/60',
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="inline-flex items-center gap-2 min-w-0">
                            <Building2
                              className="size-4 text-primary shrink-0"
                              aria-hidden="true"
                            />
                            <span className="font-display text-sm font-semibold text-fg">
                              Publicación Interna (Unisimón)
                            </span>
                          </div>
                          <Badge tone="primary" size="sm">
                            Sello propio
                          </Badge>
                        </div>
                        <p className="text-xs text-fg-muted leading-relaxed">
                          Obra editada bajo el sello{' '}
                          <strong className="text-fg">
                            Ediciones Universidad Simón Bolívar
                          </strong>{' '}
                          o sus revistas institucionales. No requiere adjuntar certificado
                          de editorial externa.
                        </p>
                      </button>

                      <button
                        type="button"
                        aria-pressed={originType === 'externo'}
                        onClick={() => setOriginType('externo')}
                        className={cn(
                          'w-full min-w-0 rounded-xl border p-4 text-left transition-colors duration-fast space-y-2',
                          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          originType === 'externo'
                            ? 'border-warning bg-warning-soft/45'
                            : 'border-border bg-surface hover:bg-surface-muted/60',
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="inline-flex items-center gap-2 min-w-0">
                            <Globe2
                              className="size-4 text-warning shrink-0"
                              aria-hidden="true"
                            />
                            <span className="font-display text-sm font-semibold text-fg">
                              Publicación Externa
                            </span>
                          </div>
                          <Badge tone="warning" size="sm">
                            Editorial externa
                          </Badge>
                        </div>
                        <p className="text-xs text-fg-muted leading-relaxed">
                          Obra publicada con otra universidad, editorial nacional o
                          internacional.{' '}
                          <strong className="text-fg">
                            Requiere adjuntar el Certificado expedido por la Editorial
                            Editora.
                          </strong>
                        </p>
                      </button>
                    </div>

                    {originType === 'externo' ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-border bg-warning-soft/25 p-3.5 sm:p-4">
                        <div className="space-y-1.5 min-w-0">
                          <Label htmlFor="ext-editorial" required>
                            Nombre de la Editorial o Entidad Externa Editora
                          </Label>
                          <Input
                            id="ext-editorial"
                            required
                            value={fields.editorial || ''}
                            onChange={(e) => updateField('editorial', e.target.value)}
                            placeholder="Ej: Tirant lo Blanch / Editorial Universidad del Norte"
                          />
                        </div>
                        <div className="space-y-1.5 min-w-0">
                          <Label htmlFor="ext-ciudad" required>
                            Ciudad y País de Publicación
                          </Label>
                          <Input
                            id="ext-ciudad"
                            required
                            value={fields.ciudad || ''}
                            onChange={(e) => updateField('ciudad', e.target.value)}
                            placeholder="Ej: Madrid, España / Bogotá, Colombia"
                          />
                        </div>
                      </div>
                    ) : catalogBooks.length > 0 &&
                      productCode !== 'ERL' &&
                      productCode !== 'BOL' ? (
                      <div className="rounded-xl border border-border bg-surface-muted/40 p-3.5 sm:p-4 space-y-2.5">
                        <Label className="inline-flex items-center gap-1.5 text-xs">
                          <BookOpen className="size-3.5 text-primary" aria-hidden="true" />
                          <span>
                            Buscar obra en el catálogo de Ediciones Unisimón (opcional para
                            autocompletar ISBN, año y enlace Bonga)
                          </span>
                        </Label>
                        <MetrikSearchInput
                          value={catalogQuery}
                          onChange={setCatalogQuery}
                          placeholder="Escribe parte del título o ISBN de tu libro publicado con Unisimón..."
                          ariaLabel="Buscar libro en el catálogo de Ediciones Unisimón"
                        />
                        {filteredCatalogBooks.length > 0 ? (
                          <div className="rounded-lg border border-border bg-surface divide-y divide-border overflow-hidden shadow-xs">
                            {filteredCatalogBooks.map((b) => (
                              <button
                                key={b.id}
                                type="button"
                                onClick={() => handleSelectCatalogBook(b)}
                                className="w-full text-left px-3.5 py-2.5 hover:bg-surface-muted/70 transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                              >
                                <div className="text-xs sm:text-sm font-semibold text-fg line-clamp-1">
                                  {b.title}
                                </div>
                                <div className="text-[11px] text-fg-muted font-mono tabular-nums mt-0.5">
                                  Año: {b.year_published || '—'} · ISBN:{' '}
                                  {b.isbn_digital || b.isbn_print || '—'}
                                </div>
                              </button>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </MetrikSectionCard>

                {/* PASO 3: TIPOLOGÍA OFICIAL MINCIENCIAS (1 A 8) */}
                <MetrikSectionCard
                  eyebrow="PASO 3 DE 5 · CATÁLOGO MINCIENCIAS 2024"
                  title="Tipología Oficial del Producto Bibliográfico"
                  description="Selecciona la categoría exacta del producto a certificar según el Modelo de Medición de Grupos."
                >
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 min-[400px]:grid-cols-2 lg:grid-cols-4 gap-2.5">
                      {OFFICIAL_MINCIENCIAS_PRODUCTS.map((prod) => {
                        const active = productCode === prod.code;
                        const ProdIcon = PRODUCT_ICON_MAP[prod.code] ?? BookOpen;
                        return (
                          <button
                            key={prod.code}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setProductCode(prod.code)}
                            className={cn(
                              'w-full min-w-0 rounded-xl border p-3 text-left transition-colors duration-fast flex flex-col justify-between gap-2',
                              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                              active
                                ? 'border-primary bg-primary-soft/35'
                                : 'border-border bg-surface hover:bg-surface-muted/60',
                            )}
                          >
                            <div className="flex items-center justify-between gap-2 w-full">
                              <span
                                aria-hidden="true"
                                className={cn(
                                  'size-8 rounded-lg flex items-center justify-center border shrink-0',
                                  active
                                    ? 'bg-primary text-white border-primary'
                                    : 'bg-surface-muted text-fg-muted border-border',
                                )}
                              >
                                <ProdIcon className="size-4" aria-hidden="true" />
                              </span>
                              <Badge
                                tone={prod.certificatesCount === 2 ? 'info' : 'neutral'}
                                size="sm"
                              >
                                {prod.certificatesCount === 2
                                  ? '2 Certificados'
                                  : '1 Certificado'}
                              </Badge>
                            </div>

                            <div className="space-y-0.5 min-w-0">
                              <div className="font-display text-xs sm:text-sm font-semibold text-fg leading-snug">
                                <span className="font-mono tabular-nums mr-1">
                                  {prod.number}.
                                </span>
                                {prod.shortTitle}
                              </div>
                              <div className="text-[11px] text-fg-muted truncate">
                                {prod.block}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <Alert tone="info">
                      <AlertTitle>{selectedProduct.title}</AlertTitle>
                      <AlertDescription className="space-y-1.5">
                        <p>{selectedProduct.definition}</p>
                        {selectedProduct.certificatesCount === 2 ? (
                          <p className="font-semibold text-fg">
                            Este producto de Investigación requiere dos (2) certificados
                            oficiales (1. Aval de Tipología + 2. Créditos y Financiación),
                            los cuales serán proyectados juntos a partir de esta única
                            solicitud.
                          </p>
                        ) : null}
                      </AlertDescription>
                    </Alert>
                  </div>
                </MetrikSectionCard>

                {/* PASO 4: METADATOS BIBLIOGRÁFICOS + FINANCIACIÓN */}
                <MetrikSectionCard
                  eyebrow="PASO 4 DE 5 · METADATOS DE LA OBRA"
                  title="Información Bibliográfica y Proyecto Asociado"
                  description="Diligencia los datos exactos que aparecerán consignados en el cuerpo del certificado institucional."
                >
                  <div className="space-y-5">
                    {/* LIB, CAP_LIB, LIB_DIV, LIB_FOR */}
                    {productCode === 'LIB' ||
                    productCode === 'CAP_LIB' ||
                    productCode === 'LIB_DIV' ||
                    productCode === 'LIB_FOR' ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {productCode === 'LIB_DIV' ? (
                          <div className="space-y-1.5 sm:col-span-2 min-w-0">
                            <Label htmlFor="div-subtipo" required>
                              Modalidad de divulgación
                            </Label>
                            <Select
                              value={fields.subtipo_divulgacion || 'libro'}
                              onValueChange={(v) => updateField('subtipo_divulgacion', v)}
                            >
                              <SelectTrigger id="div-subtipo">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="libro">
                                  Libro completo o Compilación de divulgación
                                </SelectItem>
                                <SelectItem value="capitulo">
                                  Capítulo en libro compilación de divulgación
                                </SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        ) : null}

                        <div className="space-y-1.5 sm:col-span-2 min-w-0">
                          <Label htmlFor="bib-libro-titulo" required>
                            {productCode === 'CAP_LIB' ||
                            (productCode === 'LIB_DIV' &&
                              fields.subtipo_divulgacion === 'capitulo')
                              ? 'Título completo del libro contenedor'
                              : 'Título completo del libro (según registro ISBN)'}
                          </Label>
                          <Input
                            id="bib-libro-titulo"
                            required
                            value={fields.libro_titulo || ''}
                            onChange={(e) => updateField('libro_titulo', e.target.value)}
                          />
                        </div>

                        {productCode === 'CAP_LIB' ||
                        (productCode === 'LIB_DIV' &&
                          fields.subtipo_divulgacion === 'capitulo') ? (
                          <>
                            <div className="space-y-1.5 sm:col-span-2 min-w-0">
                              <Label htmlFor="bib-cap-titulo" required>
                                Título específico del capítulo
                              </Label>
                              <Input
                                id="bib-cap-titulo"
                                required
                                value={fields.capitulo_titulo || ''}
                                onChange={(e) =>
                                  updateField('capitulo_titulo', e.target.value)
                                }
                              />
                            </div>
                            <div className="space-y-1.5 min-w-0">
                              <Label htmlFor="bib-paginas" required>
                                Páginas del capítulo (inicial – final)
                              </Label>
                              <Input
                                id="bib-paginas"
                                required
                                value={fields.paginas || ''}
                                onChange={(e) => updateField('paginas', e.target.value)}
                                placeholder="Ej: 45-68"
                                className="font-mono tabular-nums"
                              />
                            </div>
                          </>
                        ) : null}

                        <div className="space-y-1.5 sm:col-span-2 min-w-0">
                          <Label htmlFor="bib-autores" required>
                            Nombre completo de todos los autores (separados por coma)
                          </Label>
                          <Textarea
                            id="bib-autores"
                            required
                            rows={2}
                            value={fields.autores || ''}
                            onChange={(e) => updateField('autores', e.target.value)}
                          />
                        </div>

                        <div className="space-y-1.5 min-w-0">
                          <Label htmlFor="bib-isbn-dig">ISBN Digital</Label>
                          <Input
                            id="bib-isbn-dig"
                            value={fields.isbn_digital || ''}
                            onChange={(e) => updateField('isbn_digital', e.target.value)}
                            placeholder="978-..."
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5 min-w-0">
                          <Label htmlFor="bib-isbn-imp">ISBN Impreso</Label>
                          <Input
                            id="bib-isbn-imp"
                            value={fields.isbn_impreso || ''}
                            onChange={(e) => updateField('isbn_impreso', e.target.value)}
                            placeholder="978-..."
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5 min-w-0">
                          <Label htmlFor="bib-mes" required>
                            Mes de publicación
                          </Label>
                          <Select
                            value={fields.mes_publicacion || 'septiembre'}
                            onValueChange={(v) => updateField('mes_publicacion', v)}
                          >
                            <SelectTrigger id="bib-mes">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {monthList.map((m) => (
                                <SelectItem key={m.value} value={m.value}>
                                  {m.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-1.5 min-w-0">
                          <Label htmlFor="bib-anio" required>
                            Año de publicación
                          </Label>
                          <Input
                            id="bib-anio"
                            required
                            value={fields.anio_publicacion || ''}
                            onChange={(e) =>
                              updateField('anio_publicacion', e.target.value)
                            }
                            placeholder="2025"
                            className="font-mono tabular-nums"
                          />
                        </div>

                        {productCode === 'LIB_FOR' ? (
                          <div className="space-y-1.5 sm:col-span-2 min-w-0">
                            <Label htmlFor="bib-syllabus" required>
                              Asignatura(s) o programa académico donde se adopta en syllabus
                            </Label>
                            <Input
                              id="bib-syllabus"
                              required
                              value={fields.asignaturas_curriculares || ''}
                              onChange={(e) =>
                                updateField('asignaturas_curriculares', e.target.value)
                              }
                              placeholder="Ej: Fundamentos de Física Mecánica — Ingeniería Industrial"
                            />
                          </div>
                        ) : null}

                        <div className="space-y-1.5 sm:col-span-2 min-w-0">
                          <Label htmlFor="bib-bonga" required>
                            Enlace web o URL en repositorio Bonga
                          </Label>
                          <Input
                            id="bib-bonga"
                            required
                            value={fields.url_bonga || ''}
                            onChange={(e) => updateField('url_bonga', e.target.value)}
                            placeholder="https://bonga.unisimon.edu.co/..."
                          />
                        </div>
                      </div>
                    ) : null}

                    {/* PRODUCTO 3: ERL */}
                    {productCode === 'ERL' ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1.5 sm:col-span-2 min-w-0">
                          <Label htmlFor="erl-titulo" required>
                            Título de la revista científica o libro editado
                          </Label>
                          <Input
                            id="erl-titulo"
                            required
                            list="unisimon-journals-list"
                            value={fields.titulo_publicacion || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              updateField('titulo_publicacion', val);
                              const jMatch = catalogJournals.find(
                                (j) => j.name.toLowerCase() === val.toLowerCase(),
                              );
                              if (jMatch) {
                                updateField(
                                  'codigo_issn_isbn',
                                  jMatch.issn_online || jMatch.issn_print || '',
                                );
                                updateField('tipo_codigo', 'ISSN');
                              }
                            }}
                          />
                          <datalist id="unisimon-journals-list">
                            {catalogJournals.map((j) => (
                              <option key={j.id} value={j.name} />
                            ))}
                          </datalist>
                        </div>

                        <div className="space-y-1.5 min-w-0">
                          <Label htmlFor="erl-rol" required>
                            Rol editorial acreditado
                          </Label>
                          <Select
                            value={fields.rol_editorial || 'Editor General'}
                            onValueChange={(v) => updateField('rol_editorial', v)}
                          >
                            <SelectTrigger id="erl-rol">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="Editor General">
                                Editor(a) General
                              </SelectItem>
                              <SelectItem value="Editor Invitado">
                                Editor(a) Invitado(a)
                              </SelectItem>
                              <SelectItem value="Compilador">Compilador(a)</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-1.5 min-w-0">
                          <Label htmlFor="erl-tipo-cod" required>
                            Tipo de código
                          </Label>
                          <Select
                            value={fields.tipo_codigo || 'ISSN'}
                            onValueChange={(v) => updateField('tipo_codigo', v)}
                          >
                            <SelectTrigger id="erl-tipo-cod">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="ISSN">ISSN (Revista)</SelectItem>
                              <SelectItem value="ISBN">ISBN (Libro)</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-1.5 min-w-0">
                          <Label htmlFor="erl-cod" required>
                            Código ISSN o ISBN
                          </Label>
                          <Input
                            id="erl-cod"
                            required
                            value={fields.codigo_issn_isbn || ''}
                            onChange={(e) =>
                              updateField('codigo_issn_isbn', e.target.value)
                            }
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5 min-w-0">
                          <Label htmlFor="erl-vol">Volumen / Número</Label>
                          <Input
                            id="erl-vol"
                            value={fields.volumen || ''}
                            onChange={(e) => updateField('volumen', e.target.value)}
                            placeholder="Ej: Vol. 27 No. 2"
                          />
                        </div>

                        <div className="space-y-1.5 sm:col-span-2 min-w-0">
                          <Label htmlFor="erl-fecha" required>
                            Año o período de publicación
                          </Label>
                          <Input
                            id="erl-fecha"
                            required
                            value={fields.fecha_publicacion || ''}
                            onChange={(e) =>
                              updateField('fecha_publicacion', e.target.value)
                            }
                            placeholder="Ej: julio - diciembre 2025"
                          />
                        </div>

                        <div className="space-y-1.5 sm:col-span-2 min-w-0">
                          <Label htmlFor="erl-enlace" required>
                            Enlace oficial de la revista o libro
                          </Label>
                          <Input
                            id="erl-enlace"
                            required
                            value={fields.enlace_publicacion || ''}
                            onChange={(e) =>
                              updateField('enlace_publicacion', e.target.value)
                            }
                            placeholder="https://revistas.unisimon.edu.co/..."
                          />
                        </div>
                      </div>
                    ) : null}

                    {/* PRODUCTO 4: NO_ESP */}
                    {productCode === 'NO_ESP' ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1.5 min-w-0">
                          <Label htmlFor="noesp-subtipo" required>
                            Subtipología específica
                          </Label>
                          <Select
                            value={fields.tipo_producto || 'Cartilla divulgativa'}
                            onValueChange={(v) => updateField('tipo_producto', v)}
                          >
                            <SelectTrigger id="noesp-subtipo">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="Cartilla divulgativa">
                                Cartilla divulgativa (máx. 25 páginas)
                              </SelectItem>
                              <SelectItem value="Manual no especializado">
                                Manual no especializado (máx. 20 páginas)
                              </SelectItem>
                              <SelectItem value="Boletín divulgativo">
                                Boletín divulgativo (máx. 8 páginas)
                              </SelectItem>
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-1.5 min-w-0">
                          <Label htmlFor="noesp-paginas" required>
                            Número total de páginas (máx. {maxPagesAllowed})
                          </Label>
                          <Input
                            id="noesp-paginas"
                            required
                            state={exceedsNoEspPages ? 'error' : 'default'}
                            value={fields.paginas_totales || ''}
                            onChange={(e) =>
                              updateField('paginas_totales', e.target.value)
                            }
                            placeholder={`Ej: ${Math.min(16, maxPagesAllowed)}`}
                            className="font-mono tabular-nums"
                          />
                          {exceedsNoEspPages ? (
                            <p className="text-xs font-semibold text-danger tabular-nums">
                              Excede el tope máximo de Minciencias ({maxPagesAllowed}{' '}
                              pág.).
                            </p>
                          ) : null}
                        </div>

                        <div className="space-y-1.5 sm:col-span-2 min-w-0">
                          <Label htmlFor="noesp-titulo" required>
                            Título completo de la publicación
                          </Label>
                          <Input
                            id="noesp-titulo"
                            required
                            value={fields.titulo_publicacion || ''}
                            onChange={(e) =>
                              updateField('titulo_publicacion', e.target.value)
                            }
                          />
                        </div>

                        <div className="space-y-1.5 sm:col-span-2 min-w-0">
                          <Label htmlFor="noesp-autores" required>
                            Nombre de los autores
                          </Label>
                          <Input
                            id="noesp-autores"
                            required
                            value={fields.autores || ''}
                            onChange={(e) => updateField('autores', e.target.value)}
                          />
                        </div>

                        <div className="space-y-1.5 min-w-0">
                          <Label htmlFor="noesp-publico" required>
                            Público objetivo no especializado
                          </Label>
                          <Input
                            id="noesp-publico"
                            required
                            value={fields.publico_objetivo || ''}
                            onChange={(e) =>
                              updateField('publico_objetivo', e.target.value)
                            }
                            placeholder="Ej: Comunidad educativa, productores rurales"
                          />
                        </div>

                        <div className="space-y-1.5 min-w-0">
                          <Label htmlFor="noesp-aliada" required>
                            Medio, canal o alianza estratégica de circulación
                          </Label>
                          <Input
                            id="noesp-aliada"
                            required
                            value={fields.entidad_aliada || ''}
                            onChange={(e) =>
                              updateField('entidad_aliada', e.target.value)
                            }
                            placeholder="Entidad o canal de circulación"
                          />
                        </div>

                        <div className="space-y-1.5 min-w-0">
                          <Label htmlFor="noesp-ruta" required>
                            Ruta de circulación
                          </Label>
                          <Select
                            value={fields.ruta_circulacion || 'regional'}
                            onValueChange={(v) => updateField('ruta_circulacion', v)}
                          >
                            <SelectTrigger id="noesp-ruta">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="nacional">Nacional</SelectItem>
                              <SelectItem value="regional">Regional</SelectItem>
                              <SelectItem value="ciudadana y comunitaria">
                                Ciudadana y comunitaria
                              </SelectItem>
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-1.5 min-w-0">
                          <Label htmlFor="noesp-bonga" required>
                            Enlace público en Bonga / Web
                          </Label>
                          <Input
                            id="noesp-bonga"
                            required
                            value={fields.url_bonga || ''}
                            onChange={(e) => updateField('url_bonga', e.target.value)}
                            placeholder="https://bonga.unisimon.edu.co/..."
                          />
                        </div>
                      </div>
                    ) : null}

                    {/* PRODUCTO 7: MAN_GUI */}
                    {productCode === 'MAN_GUI' ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1.5 sm:col-span-2 min-w-0">
                          <Label htmlFor="mangui-titulo" required>
                            Título completo del manual o guía especializada
                          </Label>
                          <Input
                            id="mangui-titulo"
                            required
                            value={fields.titulo_obra || ''}
                            onChange={(e) => updateField('titulo_obra', e.target.value)}
                          />
                        </div>

                        <div className="space-y-1.5 sm:col-span-2 min-w-0">
                          <Label htmlFor="mangui-autores" required>
                            Nombre de los autores
                          </Label>
                          <Input
                            id="mangui-autores"
                            required
                            value={fields.autores || ''}
                            onChange={(e) => updateField('autores', e.target.value)}
                          />
                        </div>

                        <div className="space-y-1.5 min-w-0">
                          <Label htmlFor="mangui-isbn" required>
                            ISBN o número de depósito legal
                          </Label>
                          <Input
                            id="mangui-isbn"
                            required
                            value={fields.isbn_deposito || ''}
                            onChange={(e) => updateField('isbn_deposito', e.target.value)}
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5 min-w-0">
                          <Label htmlFor="mangui-publico" required>
                            Público o comunidad técnica destinataria
                          </Label>
                          <Input
                            id="mangui-publico"
                            required
                            value={fields.publico_objetivo || ''}
                            onChange={(e) =>
                              updateField('publico_objetivo', e.target.value)
                            }
                          />
                        </div>

                        <div className="space-y-1.5 min-w-0">
                          <Label htmlFor="mangui-mes" required>
                            Mes de publicación
                          </Label>
                          <Select
                            value={fields.mes_publicacion || 'septiembre'}
                            onValueChange={(v) => updateField('mes_publicacion', v)}
                          >
                            <SelectTrigger id="mangui-mes">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {monthList.map((m) => (
                                <SelectItem key={m.value} value={m.value}>
                                  {m.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-1.5 min-w-0">
                          <Label htmlFor="mangui-anio" required>
                            Año de publicación
                          </Label>
                          <Input
                            id="mangui-anio"
                            required
                            value={fields.anio_publicacion || ''}
                            onChange={(e) =>
                              updateField('anio_publicacion', e.target.value)
                            }
                            className="font-mono tabular-nums"
                          />
                        </div>

                        <div className="space-y-1.5 sm:col-span-2 min-w-0">
                          <Label htmlFor="mangui-bonga" required>
                            Enlace en repositorio Bonga
                          </Label>
                          <Input
                            id="mangui-bonga"
                            required
                            value={fields.url_bonga || ''}
                            onChange={(e) => updateField('url_bonga', e.target.value)}
                          />
                        </div>
                      </div>
                    ) : null}

                    {/* PRODUCTO 8: BOL */}
                    {productCode === 'BOL' ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1.5 sm:col-span-2 min-w-0">
                          <Label htmlFor="bol-titulo" required>
                            Título completo del boletín divulgativo
                          </Label>
                          <Input
                            id="bol-titulo"
                            required
                            value={fields.titulo_boletin || ''}
                            onChange={(e) =>
                              updateField('titulo_boletin', e.target.value)
                            }
                          />
                        </div>

                        <div className="space-y-1.5 min-w-0">
                          <Label htmlFor="bol-issn" required>
                            ISSN o código seriado
                          </Label>
                          <Input
                            id="bol-issn"
                            required
                            value={fields.identificador_serie || ''}
                            onChange={(e) =>
                              updateField('identificador_serie', e.target.value)
                            }
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5 min-w-0">
                          <Label htmlFor="bol-per" required>
                            Periodicidad
                          </Label>
                          <Select
                            value={fields.periodicidad || 'semestral'}
                            onValueChange={(v) => updateField('periodicidad', v)}
                          >
                            <SelectTrigger id="bol-per">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="mensual">Mensual</SelectItem>
                              <SelectItem value="trimestral">Trimestral</SelectItem>
                              <SelectItem value="semestral">Semestral</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-1.5 min-w-0">
                          <Label htmlFor="bol-num" required>
                            Número de edición / Volumen
                          </Label>
                          <Input
                            id="bol-num"
                            required
                            value={fields.numero || ''}
                            onChange={(e) => updateField('numero', e.target.value)}
                            placeholder="Ej: Edición No. 4"
                          />
                        </div>

                        <div className="space-y-1.5 min-w-0">
                          <Label htmlFor="bol-anio" required>
                            Año de circulación
                          </Label>
                          <Input
                            id="bol-anio"
                            required
                            value={fields.anio_publicacion || ''}
                            onChange={(e) =>
                              updateField('anio_publicacion', e.target.value)
                            }
                            className="font-mono tabular-nums"
                          />
                        </div>

                        <div className="space-y-1.5 sm:col-span-2 min-w-0">
                          <Label htmlFor="bol-autores" required>
                            Autores o equipo editorial responsable
                          </Label>
                          <Input
                            id="bol-autores"
                            required
                            value={fields.autores || ''}
                            onChange={(e) => updateField('autores', e.target.value)}
                          />
                        </div>

                        <div className="space-y-1.5 sm:col-span-2 min-w-0">
                          <Label htmlFor="bol-bonga" required>
                            Enlace en repositorio Bonga
                          </Label>
                          <Input
                            id="bol-bonga"
                            required
                            value={fields.url_bonga || ''}
                            onChange={(e) => updateField('url_bonga', e.target.value)}
                          />
                        </div>
                      </div>
                    ) : null}

                    {/* SECCIÓN TRANSVERSAL DE FINANCIACIÓN / PROYECTO */}
                    {isResearchProduct ||
                    productCode === 'MAN_GUI' ||
                    productCode === 'NO_ESP' ? (
                      <div className="rounded-xl border border-border bg-surface-muted/40 p-3.5 sm:p-4 space-y-3">
                        <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-fg">
                          <Landmark
                            className="size-4 text-primary shrink-0"
                            aria-hidden="true"
                          />
                          <span>
                            {isResearchProduct
                              ? 'Datos de Financiación y Proyecto (Requerido para el 2.º Certificado de Créditos)'
                              : 'Proyecto de Investigación Origen (requerido si deriva de proyecto)'}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="space-y-1.5 min-w-0">
                            <Label htmlFor="fin-entidad" required={isResearchProduct}>
                              Entidad financiadora o patrocinadora
                            </Label>
                            <Input
                              id="fin-entidad"
                              required={isResearchProduct}
                              value={
                                fields.entidad_financiadora ??
                                (originType === 'interno'
                                  ? 'Universidad Simón Bolívar'
                                  : '')
                              }
                              onChange={(e) =>
                                updateField('entidad_financiadora', e.target.value)
                              }
                              placeholder="Ej: Universidad Simón Bolívar / Minciencias"
                            />
                          </div>

                          <div className="space-y-1.5 min-w-0">
                            <Label htmlFor="fin-anio" required={isResearchProduct}>
                              Año de financiación
                            </Label>
                            <Input
                              id="fin-anio"
                              required={isResearchProduct}
                              value={fields.anio_financiacion || ''}
                              onChange={(e) =>
                                updateField('anio_financiacion', e.target.value)
                              }
                              placeholder="2025"
                              className="font-mono tabular-nums"
                            />
                          </div>

                          <div className="space-y-1.5 sm:col-span-2 min-w-0">
                            <Label
                              htmlFor="fin-proy-nombre"
                              required={productCode === 'MAN_GUI'}
                            >
                              Nombre del proyecto de investigación{' '}
                              {productCode === 'MAN_GUI' ? '' : '(si aplica)'}
                            </Label>
                            <Input
                              id="fin-proy-nombre"
                              required={productCode === 'MAN_GUI'}
                              value={fields.proyecto_nombre || ''}
                              onChange={(e) =>
                                updateField('proyecto_nombre', e.target.value)
                              }
                              placeholder="Título oficial del proyecto"
                            />
                          </div>

                          <div className="space-y-1.5 sm:col-span-2 min-w-0">
                            <Label htmlFor="fin-proy-cod">
                              Código oficial o Acta de Inicio del proyecto
                            </Label>
                            <Input
                              id="fin-proy-cod"
                              value={fields.proyecto_codigo || ''}
                              onChange={(e) =>
                                updateField('proyecto_codigo', e.target.value)
                              }
                              placeholder="Ej: C2024010203"
                              className="font-mono"
                            />
                          </div>
                        </div>
                      </div>
                    ) : null}
                  </div>
                </MetrikSectionCard>

                {/* PASO 5: SOPORTES DOCUMENTALES Y DECLARACIÓN JURAMENTADA */}
                <MetrikSectionCard
                  eyebrow="PASO 5 DE 5 · SOPORTES Y RADICACIÓN"
                  title="Soportes Documentales y Declaración de Veracidad"
                  description="Adjunta los archivos de respaldo en PDF o Word (máx. 25 MB por archivo) y confirma la declaración juramentada."
                >
                  <div className="space-y-4">
                    {originType === 'externo' ? (
                      <Alert tone="warning">
                        <AlertTitle>Requisito obligatorio en Editorial Externa</AlertTitle>
                        <AlertDescription>
                          Adjunta el{' '}
                          <strong>Certificado expedido por la Editorial Editora</strong>{' '}
                          (que dé fe de la evaluación por pares / proceso editorial) y la
                          portada o créditos donde conste tu filiación con la Universidad
                          Simón Bolívar.
                        </AlertDescription>
                      </Alert>
                    ) : null}

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div
                        className={cn(
                          'rounded-xl border border-dashed p-3.5 space-y-2 min-w-0',
                          originType === 'externo'
                            ? 'border-warning bg-warning-soft/20'
                            : 'border-border-strong bg-surface-muted/30',
                        )}
                      >
                        <Label
                          htmlFor="cert-file-0"
                          required={originType === 'externo'}
                          className="inline-flex items-start gap-1.5 text-xs leading-snug"
                        >
                          <Upload className="size-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                          <span>
                            {originType === 'externo'
                              ? '1. Certificado de la Editorial Editora (PDF obligatorio)'
                              : '1. Ejemplar PDF o Soporte Principal (opcional en Interno)'}
                          </span>
                        </Label>
                        <Input
                          id="cert-file-0"
                          type="file"
                          accept=".pdf,.doc,.docx"
                          onChange={(e) => setFile0(e.target.files?.[0] || null)}
                          className={FILE_INPUT_CLASSES}
                        />
                        {file0 ? (
                          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary max-w-full">
                            <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
                            <span className="truncate">{file0.name}</span>
                          </div>
                        ) : null}
                      </div>

                      <div className="rounded-xl border border-dashed border-border-strong bg-surface-muted/30 p-3.5 space-y-2 min-w-0">
                        <Label
                          htmlFor="cert-file-1"
                          className="inline-flex items-start gap-1.5 text-xs leading-snug"
                        >
                          <Upload className="size-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                          <span>
                            2. Ejemplar completo / Portada, Créditos e Índice (PDF)
                          </span>
                        </Label>
                        <Input
                          id="cert-file-1"
                          type="file"
                          accept=".pdf,.doc,.docx"
                          onChange={(e) => setFile1(e.target.files?.[0] || null)}
                          className={FILE_INPUT_CLASSES}
                        />
                        {file1 ? (
                          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary max-w-full">
                            <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
                            <span className="truncate">{file1.name}</span>
                          </div>
                        ) : null}
                      </div>

                      <div className="rounded-xl border border-dashed border-border-strong bg-surface-muted/30 p-3.5 space-y-2 min-w-0">
                        <Label
                          htmlFor="cert-file-2"
                          className="inline-flex items-start gap-1.5 text-xs leading-snug"
                        >
                          <Upload className="size-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                          <span>3. Acta de Inicio Proyecto / Syllabus (si aplica)</span>
                        </Label>
                        <Input
                          id="cert-file-2"
                          type="file"
                          accept=".pdf,.doc,.docx"
                          onChange={(e) => setFile2(e.target.files?.[0] || null)}
                          className={FILE_INPUT_CLASSES}
                        />
                        {file2 ? (
                          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary max-w-full">
                            <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
                            <span className="truncate">{file2.name}</span>
                          </div>
                        ) : null}
                      </div>
                    </div>

                    {originType === 'externo' ? (
                      <div className="space-y-1.5 min-w-0">
                        <Label htmlFor="ext-cert-url">
                          O enlace oficial verificable del Certificado de la Editorial
                          Externa (si está alojado en web / repositorio)
                        </Label>
                        <Input
                          id="ext-cert-url"
                          value={fields.url_certificado_editorial_externa || ''}
                          onChange={(e) =>
                            updateField(
                              'url_certificado_editorial_externa',
                              e.target.value,
                            )
                          }
                          placeholder="https://..."
                        />
                      </div>
                    ) : null}

                    <div className="flex items-start gap-3 rounded-xl border border-primary/40 bg-primary-soft/25 p-3.5 sm:p-4">
                      <Checkbox
                        id="declaracion-juramentada"
                        checked={declaracion}
                        onCheckedChange={(checked) => setDeclaracion(checked === true)}
                        className="mt-0.5"
                      />
                      <Label
                        htmlFor="declaracion-juramentada"
                        className="text-xs sm:text-sm text-fg font-normal leading-relaxed cursor-pointer"
                      >
                        <strong className="font-semibold">Declaración juramentada:</strong>{' '}
                        Declaro bajo la gravedad de juramento que la información
                        suministrada y los soportes adjuntos son verídicos, completos y
                        corresponden a la versión final publicada de la obra. *
                      </Label>
                    </div>

                    {submitError ? (
                      <Alert tone="danger">
                        <AlertTitle>Revisa la solicitud antes de continuar</AlertTitle>
                        <AlertDescription>{submitError}</AlertDescription>
                      </Alert>
                    ) : null}

                    <div className="flex justify-end pt-1">
                      <Button
                        type="submit"
                        variant="primary"
                        size="lg"
                        loading={submitting}
                        leftIcon={<Send aria-hidden="true" />}
                        className="w-full sm:w-auto"
                      >
                        {submitting
                          ? 'Radicando solicitud y subiendo soportes...'
                          : 'Radicar Solicitud de Certificación'}
                      </Button>
                    </div>
                  </div>
                </MetrikSectionCard>
              </form>
            )}
          </TabsContent>

          {/* ============================================================== */}
          {/* PESTAÑA 2: CONSULTAR ESTADO / DESCARGAR CERTIFICADO            */}
          {/* ============================================================== */}
          <TabsContent value="consultar">
            <MetrikSectionCard
              eyebrow="TRAZABILIDAD DE CERTIFICADOS Y FIRMAS"
              title="Consulta el Estado de tus Solicitudes o Descarga Certificados Firmados"
              description="Ingresa tu código de radicado (ej. RAD-2026-XXXXXX) o tu número de documento de identidad sin puntos."
            >
              <div className="space-y-4">
                <form
                  onSubmit={(e) => {
                    void handleTrackSearch(e);
                  }}
                  className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
                >
                  <MetrikSearchInput
                    value={trackingQuery}
                    onChange={setTrackingQuery}
                    placeholder="Ej: RAD-2026-8K2P9M o 1140863408"
                    ariaLabel="Código de radicado o documento de identidad"
                    className="flex-1 min-w-0"
                  />
                  <Button
                    type="submit"
                    variant="primary"
                    loading={trackingLoading}
                    disabled={!trackingQuery.trim()}
                    leftIcon={<Search aria-hidden="true" />}
                    className="w-full sm:w-auto shrink-0"
                  >
                    Consultar
                  </Button>
                </form>

                {trackingError ? (
                  <Alert tone="danger">
                    <AlertTitle>No fue posible realizar la consulta</AlertTitle>
                    <AlertDescription>{trackingError}</AlertDescription>
                  </Alert>
                ) : null}

                {trackingResults !== null ? (
                  <MetrikDataTable
                    stackOnMobile
                    columns={trackingColumns}
                    data={trackingResults}
                    hideToolbar={trackingResults.length <= 5}
                    searchFn={(row, q) =>
                      row.trackingCode.toLowerCase().includes(q) ||
                      row.titleReference.toLowerCase().includes(q) ||
                      row.productLabel.toLowerCase().includes(q)
                    }
                    searchPlaceholder="Filtrar resultados encontrados..."
                    searchAriaLabel="Filtrar resultados de seguimiento"
                    emptyTitle="Sin solicitudes asociadas"
                    emptyDescription="No encontramos solicitudes registradas con ese código de radicado o número de documento."
                  />
                ) : null}
              </div>
            </MetrikSectionCard>
          </TabsContent>
        </Tabs>
      </div>
    </MetrikPageShell>
  );
}
