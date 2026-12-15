'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ReactNode,
} from 'react';
import {
  ArrowRight,
  BookMarked,
  BookOpen,
  Building2,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Globe2,
  GraduationCap,
  Layers,
  Megaphone,
  MessageSquareWarning,
  Newspaper,
  Paperclip,
  PenTool,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  Upload,
  Wrench,
} from 'lucide-react';
import {
  OFFICIAL_MINCIENCIAS_PRODUCTS,
  getMincienciasProduct,
  getTemplateById,
  resolveProductBundleTemplates,
  type CertificateCategory,
  type CreditSource,
  type MincienciasProductCode,
  type OriginType,
  type PublicationType,
} from '@/lib/certificateTemplateMap';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import {
  appendCertificateWorkflowEvent,
  type CertificateWorkflowEvent,
} from '@/lib/certificateHistory';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  Checkbox,
  Input,
  Label,
  MetrikResponsiveSheet,
  MetrikSearchInput,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Spinner,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
  cn,
  toast,
} from '@/components/ui/metrik-patterns';

export interface CertificateSupportFile {
  label: string;
  url: string;
  path?: string;
}

export interface CertificateGeneratedData {
  origin_type?: OriginType;
  product_code?: MincienciasProductCode;
  subtype?: PublicationType;
  credit_source?: CreditSource;
  workflow_status?: string;
  verification_code?: string;
  verification_url?: string;
  tracking_code?: string;
  projected_docx_url?: string;
  review_notes?: string;
  observed_at?: string;
  observed_by?: string;
  observed_by_email?: string;
  resolution_note?: string | null;
  resubmitted_at?: string;
  resubmitted_by?: string;
  observation_history?: Array<{
    at: string;
    by: string;
    byEmail?: string;
    kind: 'OBSERVADO' | 'SUBSANADO';
    note: string;
    previousReviewNote?: string | null;
  }>;
  workflow_history?: CertificateWorkflowEvent[];
  url_bonga?: string;
  enlace_repositorio?: string;
  enlace_publicacion?: string;
  medio_divulgacion?: string;
  isbn_digital?: string;
  isbn_impreso?: string;
  isbn_completo?: string;
  codigo_issn_isbn?: string;
  isbn_deposito?: string;
  identificador_serie?: string;
  libro_titulo?: string;
  titulo_publicacion?: string;
  titulo_obra?: string;
  titulo_boletin?: string;
  capitulo_titulo?: string;
  editorial?: string;
  ciudad?: string;
  entidad_financiadora?: string;
  proyecto_nombre?: string;
  tipo_documento?: string;
  numero_documento?: string;
  cedula?: string;
  nombre_investigador?: string;
  nombre_autor?: string;
  autores?: string;
  editores?: string;
  paginas?: string;
  correo?: string;
  rol_editorial?: string;
  tipo_codigo?: string;
  tipo_producto?: string;
  ruta_circulacion?: string;
  periodicidad?: string;
  paginas_totales?: string;
  dia_expedicion?: string;
  mes_expedicion?: string;
  anio_expedicion?: string;
  mes_publicacion?: string;
  anio_publicacion?: string;
  anio_financiacion?: string;
  bundle_total?: number;
  bundle_index?: number;
  bundle_role_label?: string;
  batch_group_id?: string;
  support_files?: CertificateSupportFile[];
  checklist_verified?: Record<string, boolean>;
  capitulos?: Array<Record<string, string>>;
  [key: string]: unknown;
}

export interface PrefillData {
  solicitudId: string;
  consecutive_number?: number | string;
  recipientName: string;
  recipientCedula?: string;
  recipientDocumentType?: string;
  titleReference: string;
  description: string;
  certificateType: string;
  publicationType: string;
  editorialType?: string;
  documentCategory?: CertificateCategory;
  requesterName: string;
  requesterEmail: string;
  requestChannel: string;
  generatedData?: CertificateGeneratedData;
}

interface CertificateFormProps {
  open?: boolean;
  onClose: () => void;
  onGenerated: () => void;
  prefillData?: PrefillData;
}

interface BookOption {
  id: string;
  title: string;
  isbn_digital: string | null;
  isbn_print: string | null;
  editorial: string | null;
  year_published: number | null;
  book_type: string | null;
  repository_url?: string | null;
  authors: string[];
  editors: string[];
  chapters: {
    id: string;
    title: string;
    authors: string[];
    start_page?: number | null;
    end_page?: number | null;
  }[];
  _chapterCount?: number;
}

interface JournalOption {
  id: string;
  name: string;
  issn_online: string | null;
  issn_print: string | null;
  editor_name: string | null;
  ojs_url: string | null;
}

interface CatalogBookRow {
  id: string;
  title: string;
  isbn_digital: string | null;
  isbn_print: string | null;
  editorial: string | null;
  year_published: number | null;
  book_type: string | null;
  repository_url?: string | null;
}

interface CatalogChapterCountRow {
  book_id: string;
}

interface JoinedPersonRef {
  full_name?: string | null;
}

interface BookAuthorJoinRow {
  role: string | null;
  people?: JoinedPersonRef | JoinedPersonRef[] | null;
}

interface BookChapterRow {
  id: string;
  title: string | null;
  chapter_number?: number | null;
  start_page?: number | null;
  end_page?: number | null;
}

interface ChapterAuthorJoinRow {
  chapter_id: string;
  people?: JoinedPersonRef | JoinedPersonRef[] | null;
}

interface SiblingCertificateRow {
  id: string;
  consecutive_number: number;
  status: string;
  certificate_type: string;
  generated_data: CertificateGeneratedData | null;
}

function extractPersonFullName(
  people?: JoinedPersonRef | JoinedPersonRef[] | null,
): string {
  if (!people) return '';
  if (Array.isArray(people)) return people[0]?.full_name || '';
  return people.full_name || '';
}

type WizardStep = 1 | 2 | 3 | 4;

const MONTH_NAMES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

const WIZARD_STEPS: { n: WizardStep; title: string }[] = [
  { n: 1, title: 'Origen y Producto' },
  { n: 2, title: 'Auditoría Requisitos' },
  { n: 3, title: 'Datos Unificados' },
  { n: 4, title: 'Proyectar y QR' },
];

function inferProductFromLegacy(certType?: string, docCat?: string): MincienciasProductCode {
  const t = (certType || '').toLowerCase();
  if (t.includes('erl') || docCat === 'erl') return 'ERL';
  if (t.includes('no-especializada') || docCat === 'no_especializada') return 'NO_ESP';
  if (t.includes('divulgacion') || t.includes('lib_div') || t.includes('cap_div')) return 'LIB_DIV';
  if (t.includes('formacion') || docCat === 'formacion') return 'LIB_FOR';
  if (t.includes('manual') || docCat === 'manual_guia') return 'MAN_GUI';
  if (t.includes('boletin') || docCat === 'boletin') return 'BOL';
  if (t.includes('cap')) return 'CAP_LIB';
  return 'LIB';
}

function getProductVectorIcon(code: MincienciasProductCode): ReactNode {
  switch (code) {
    case 'LIB':
      return <BookOpen className="size-4" aria-hidden="true" />;
    case 'CAP_LIB':
      return <Layers className="size-4" aria-hidden="true" />;
    case 'ERL':
      return <Newspaper className="size-4" aria-hidden="true" />;
    case 'NO_ESP':
      return <FileText className="size-4" aria-hidden="true" />;
    case 'LIB_DIV':
      return <BookMarked className="size-4" aria-hidden="true" />;
    case 'LIB_FOR':
      return <GraduationCap className="size-4" aria-hidden="true" />;
    case 'MAN_GUI':
      return <Wrench className="size-4" aria-hidden="true" />;
    case 'BOL':
      return <Megaphone className="size-4" aria-hidden="true" />;
  }
}

export default function CertificateForm({
  open = true,
  onClose,
  onGenerated,
  prefillData,
}: CertificateFormProps) {
  const { profile } = useAuth();
  const supabase = useMemo(() => createClient(), []);
  const supportFileInputRef = useRef<HTMLInputElement | null>(null);
  const gd = prefillData?.generatedData || {};

  const initialOrigin: OriginType =
    gd.origin_type ||
    (prefillData?.editorialType === 'editorial_extranjera' ||
    (prefillData?.certificateType || '').includes('extranjera') ||
    (prefillData?.certificateType || '').includes('externa')
      ? 'externo'
      : 'interno');

  const initialProduct: MincienciasProductCode =
    gd.product_code ||
    inferProductFromLegacy(prefillData?.certificateType, prefillData?.documentCategory);

  const isSubsanacionMode = Boolean(
    prefillData?.solicitudId && (gd.workflow_status === 'observado' || gd.review_notes),
  );

  const [step, setStep] = useState<WizardStep>(() =>
    isSubsanacionMode ? 3 : prefillData ? 2 : 1,
  );
  const [originType, setOriginType] = useState<OriginType>(initialOrigin);
  const [productCode, setProductCode] = useState<MincienciasProductCode>(initialProduct);
  const [subtype, setSubtype] = useState<PublicationType>(
    (gd.subtype as PublicationType) || (initialProduct === 'CAP_LIB' ? 'capitulo' : 'libro'),
  );
  const [creditSource, setCreditSource] = useState<CreditSource>(
    (gd.credit_source as CreditSource) ||
      (gd.proyecto_nombre
        ? 'proyecto'
        : initialOrigin === 'externo'
          ? 'editorial_extranjera'
          : 'usb'),
  );
  const [includePeerReviewCert, setIncludePeerReviewCert] = useState(false);
  const [specialDeclarationTemplate, setSpecialDeclarationTemplate] = useState<string | null>(null);
  const [resolutionNote, setResolutionNote] = useState('');

  // Verification checklist state (pre-hydrated from saved checklist or required items in subsanación mode)
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>(() => {
    if (gd.checklist_verified && Object.keys(gd.checklist_verified).length > 0) {
      return { ...gd.checklist_verified };
    }
    if (isSubsanacionMode) {
      const initDef = getMincienciasProduct(initialProduct);
      const initChecklist =
        initialOrigin === 'interno'
          ? initDef?.internalChecklist || []
          : initDef?.externalChecklist || [];
      const prechecked: Record<string, boolean> = {};
      for (const item of initChecklist) {
        if (item.required) {
          prechecked[item.id] = true;
        }
      }
      return prechecked;
    }
    return {};
  });
  const [supportFiles, setSupportFiles] = useState<{ label: string; url: string; path?: string }[]>(
    Array.isArray(gd.support_files) ? gd.support_files : [],
  );
  const [uploadingSupport, setUploadingSupport] = useState(false);
  const [externalSupportUrlInput, setExternalSupportUrlInput] = useState('');

  // Internal DB catalog pre-loading
  const [books, setBooks] = useState<BookOption[]>([]);
  const [journals, setJournals] = useState<JournalOption[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [selectedBook, setSelectedBook] = useState<BookOption | null>(null);
  const [selectedChapterId, setSelectedChapterId] = useState<string | null>(null);
  const [selectedMultiChapterIds, setSelectedMultiChapterIds] = useState<string[]>([]);

  // Form fields
  const [formData, setFormData] = useState<CertificateGeneratedData>(() => {
    const today = new Date();
    return {
      dia_expedicion: String(today.getDate()),
      mes_expedicion: MONTH_NAMES[today.getMonth()],
      anio_expedicion: String(today.getFullYear()),
      mes_publicacion: 'septiembre',
      anio_publicacion: String(today.getFullYear()),
      anio_financiacion: String(today.getFullYear()),
      editorial: initialOrigin === 'interno' ? 'Ediciones Universidad Simón Bolívar' : '',
      ciudad: initialOrigin === 'interno' ? 'Barranquilla, Colombia' : '',
      entidad_financiadora: initialOrigin === 'interno' ? 'Universidad Simón Bolívar' : '',
      tipo_documento: prefillData?.recipientDocumentType || 'C.C.',
      numero_documento: prefillData?.recipientCedula || '',
      cedula: prefillData?.recipientCedula || '',
      nombre_investigador: prefillData?.recipientName || '',
      nombre_autor: prefillData?.recipientName || '',
      autores: prefillData?.recipientName || '',
      libro_titulo: prefillData?.titleReference || '',
      titulo_publicacion: prefillData?.titleReference || '',
      titulo_obra: prefillData?.titleReference || '',
      titulo_boletin: prefillData?.titleReference || '',
      rol_editorial: 'Editor General',
      tipo_codigo: 'ISSN',
      tipo_producto: 'Cartilla divulgativa',
      ruta_circulacion: 'regional',
      periodicidad: 'semestral',
      ...gd,
    };
  });

  // Requester tracking & workflow target
  const [requesterName, setRequesterName] = useState(
    prefillData?.requesterName || gd.nombre_investigador || '',
  );
  const [requesterEmail, setRequesterEmail] = useState(
    prefillData?.requesterEmail || gd.correo || '',
  );
  const [requestChannel] = useState<string>(prefillData?.requestChannel || 'formulario');
  const [workflowTarget, setWorkflowTarget] = useState<'en_firma' | 'generado'>(() =>
    getMincienciasProduct(initialProduct)?.signer === 'vicerrector' ? 'en_firma' : 'generado',
  );

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');

  const productDef = getMincienciasProduct(productCode)!;
  const activeChecklist =
    originType === 'interno' ? productDef.internalChecklist : productDef.externalChecklist;
  const allRequiredChecked = activeChecklist
    .filter((i) => i.required)
    .every((i) => Boolean(checkedItems[i.id]));

  const handleChangeOrigin = (nextOrigin: OriginType) => {
    setOriginType(nextOrigin);
    setSpecialDeclarationTemplate(null);
    if (nextOrigin === 'interno') {
      setFormData((prev) => ({
        ...prev,
        editorial: prev.editorial || 'Ediciones Universidad Simón Bolívar',
        ciudad: prev.ciudad || 'Barranquilla, Colombia',
      }));
      if (creditSource === 'editorial_extranjera') {
        setCreditSource('usb');
      }
    } else if (creditSource === 'usb' && !formData.proyecto_nombre) {
      setCreditSource('editorial_extranjera');
    }
  };

  const handleChangeProduct = (nextCode: MincienciasProductCode) => {
    setProductCode(nextCode);
    setSpecialDeclarationTemplate(null);
    const nextDef = getMincienciasProduct(nextCode);
    if (nextDef) {
      setWorkflowTarget(nextDef.signer === 'vicerrector' ? 'en_firma' : 'generado');
    }
    if (nextCode === 'CAP_LIB' && subtype === 'libro') {
      setSubtype('capitulo');
    } else if (nextCode !== 'CAP_LIB' && nextCode !== 'LIB_DIV') {
      setSubtype('libro');
    }
  };

  const loadCatalog = useCallback(async () => {
    setLoadingCatalog(true);
    try {
      const [{ data: bData }, { data: chData }, { data: jData }] = await Promise.all([
        supabase
          .from('books')
          .select(
            'id, title, isbn_digital, isbn_print, editorial, year_published, book_type, repository_url',
          )
          .order('title'),
        supabase.from('book_chapters').select('book_id'),
        supabase
          .from('journals')
          .select('id, name, issn_online, issn_print, editor_name, ojs_url')
          .order('name'),
      ]);
      const chMap = new Map<string, number>();
      ((chData as CatalogChapterCountRow[] | null) || []).forEach((c) =>
        chMap.set(c.book_id, (chMap.get(c.book_id) || 0) + 1),
      );
      const mappedBooks: BookOption[] = ((bData as CatalogBookRow[] | null) || []).map((b) => ({
        ...b,
        authors: [],
        editors: [],
        chapters: [],
        _chapterCount: chMap.get(b.id) || 0,
      }));
      setBooks(mappedBooks);
      setJournals((jData as JournalOption[] | null) || []);

      // Auto-resolve Bonga URL if opening an existing request whose book is in catalog
      setFormData((prev) => {
        if (prev.url_bonga || prev.enlace_repositorio) return prev;
        const normIsbn = (s: unknown) => String(s || '').replace(/[^0-9Xx]/g, '').toUpperCase();
        const normTxt = (s: unknown) =>
          String(s || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, ' ')
            .trim();
        const targetIsbns = [
          prev.isbn_digital,
          prev.isbn_impreso,
          prev.isbn_deposito,
          prev.codigo_issn_isbn,
        ]
          .map(normIsbn)
          .filter((x) => x.length >= 10);
        const targetTitle = normTxt(
          prev.libro_titulo || prev.titulo_obra || prev.titulo_publicacion,
        );
        const hit = mappedBooks.find((b) => {
          if (!b.repository_url) return false;
          const bi1 = normIsbn(b.isbn_digital);
          const bi2 = normIsbn(b.isbn_print);
          if (targetIsbns.some((ti) => ti === bi1 || ti === bi2)) return true;
          return targetTitle.length > 8 && normTxt(b.title) === targetTitle;
        });
        if (!hit?.repository_url) return prev;
        const cleanUrl = hit.repository_url
          .trim()
          .replace(/^http:\/\/hdl\.handle\.net\//i, 'https://hdl.handle.net/')
          .replace(/^http:\/\/bonga\.unisimon\.edu\.co\//i, 'https://bonga.unisimon.edu.co/');
        return {
          ...prev,
          url_bonga: cleanUrl,
          enlace_repositorio: cleanUrl,
          medio_divulgacion: prev.medio_divulgacion || cleanUrl,
        };
      });
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingCatalog(false);
    }
  }, [supabase]);

  // Load books/journals asynchronously once when in Step 2 or Step 3 (Interno)
  const catalogLoadedRef = useRef(false);
  useEffect(() => {
    if ((step === 2 || step === 3) && originType === 'interno' && !catalogLoadedRef.current) {
      const timerId = window.setTimeout(() => {
        catalogLoadedRef.current = true;
        void loadCatalog();
      }, 0);
      return () => window.clearTimeout(timerId);
    }
    return undefined;
  }, [step, originType, loadCatalog]);

  const handleSelectInternalBook = async (book: BookOption) => {
    setLoadingCatalog(true);
    try {
      const [{ data: authorsData }, { data: chaptersData }] = await Promise.all([
        supabase
          .from('book_authors')
          .select('role, people(full_name)')
          .eq('book_id', book.id)
          .order('author_order'),
        supabase
          .from('book_chapters')
          .select('id, title, chapter_number, start_page, end_page')
          .eq('book_id', book.id)
          .order('chapter_number'),
      ]);

      const typedChapters = (chaptersData as BookChapterRow[] | null) || [];
      const typedAuthors = (authorsData as BookAuthorJoinRow[] | null) || [];
      const chIds = typedChapters.map((c) => c.id);
      let chAuthors: ChapterAuthorJoinRow[] = [];
      if (chIds.length > 0) {
        const { data } = await supabase
          .from('chapter_authors')
          .select('chapter_id, people(full_name)')
          .in('chapter_id', chIds)
          .order('author_order');
        chAuthors = (data as ChapterAuthorJoinRow[] | null) || [];
      }

      const isEd = (r: string | null) => /editor|compilad/i.test(r || '');
      const bAuthors = typedAuthors
        .filter((a) => !isEd(a.role))
        .map((a) => extractPersonFullName(a.people))
        .filter(Boolean);
      const bEditors = typedAuthors
        .filter((a) => isEd(a.role))
        .map((a) => extractPersonFullName(a.people))
        .filter(Boolean);
      const bChapters = typedChapters.map((ch) => ({
        id: ch.id,
        title: ch.title || 'Sin título',
        start_page: ch.start_page,
        end_page: ch.end_page,
        authors: chAuthors
          .filter((ca) => ca.chapter_id === ch.id)
          .map((ca) => extractPersonFullName(ca.people))
          .filter(Boolean),
      }));

      const enriched: BookOption = {
        ...book,
        authors: bAuthors.length > 0 ? bAuthors : bEditors,
        editors: bEditors,
        chapters: bChapters,
      };
      setSelectedBook(enriched);
      setSelectedMultiChapterIds(bChapters.map((c: { id: string }) => c.id));

      const searchAuthorHint = (
        formData.nombre_autor ||
        formData.nombre_investigador ||
        requesterName ||
        ''
      )
        .trim()
        .toLowerCase();
      const matchingChaps =
        searchAuthorHint.length >= 4
          ? bChapters.filter((ch: { authors: string[] }) =>
              ch.authors.some(
                (a: string) =>
                  a.toLowerCase().includes(searchAuthorHint) ||
                  searchAuthorHint.includes(a.toLowerCase()),
              ),
            )
          : [];

      let nextChapterTitle = '';
      let nextChapterAuthors = enriched.authors.join(', ');
      let nextChapterPages = '';

      if (bChapters.length > 0 && (productCode === 'CAP_LIB' || productCode === 'LIB_DIV')) {
        if (matchingChaps.length === 1) {
          setSubtype('capitulo');
          setSelectedChapterId(matchingChaps[0].id);
          nextChapterTitle = matchingChaps[0].title.replace(/\s+/g, ' ').trim();
          nextChapterAuthors = matchingChaps[0].authors.join(', ') || nextChapterAuthors;
          nextChapterPages =
            matchingChaps[0].start_page && matchingChaps[0].end_page
              ? `${matchingChaps[0].start_page}-${matchingChaps[0].end_page}`
              : '';
        } else if (matchingChaps.length > 1) {
          setSubtype('varios_capitulos');
          setSelectedMultiChapterIds(matchingChaps.map((c: { id: string }) => c.id));
        } else if (bChapters.length > 1) {
          setSubtype('varios_capitulos');
          setSelectedMultiChapterIds(bChapters.map((c: { id: string }) => c.id));
          setSelectedChapterId(bChapters[0].id);
          nextChapterTitle = bChapters[0].title.replace(/\s+/g, ' ').trim();
        } else {
          setSubtype('capitulo');
          setSelectedChapterId(bChapters[0].id);
          nextChapterTitle = bChapters[0].title.replace(/\s+/g, ' ').trim();
          nextChapterAuthors = bChapters[0].authors.join(', ') || nextChapterAuthors;
        }
      }

      const yr = enriched.year_published
        ? String(enriched.year_published)
        : formData.anio_publicacion;
      const bongaUrl = (enriched.repository_url || '')
        .trim()
        .replace(/^http:\/\/hdl\.handle\.net\//i, 'https://hdl.handle.net/')
        .replace(/^http:\/\/bonga\.unisimon\.edu\.co\//i, 'https://bonga.unisimon.edu.co/');
      setFormData((prev) => ({
        ...prev,
        libro_titulo: enriched.title,
        titulo_obra: enriched.title,
        titulo_publicacion: enriched.title,
        capitulo_titulo: nextChapterTitle || prev.capitulo_titulo || '',
        autores: nextChapterAuthors || prev.autores,
        paginas: nextChapterPages || prev.paginas || '',
        editores: enriched.editors.join(', '),
        isbn_digital: enriched.isbn_digital || prev.isbn_digital || '',
        isbn_impreso: enriched.isbn_print || prev.isbn_impreso || '',
        isbn_deposito: enriched.isbn_digital || enriched.isbn_print || prev.isbn_deposito || '',
        editorial: enriched.editorial || 'Ediciones Universidad Simón Bolívar',
        ciudad: 'Barranquilla, Colombia',
        anio_publicacion: yr,
        anio_financiacion: yr,
        url_bonga: bongaUrl || prev.url_bonga || '',
        enlace_repositorio: bongaUrl || prev.enlace_repositorio || '',
        enlace_publicacion: bongaUrl || prev.enlace_publicacion || '',
        medio_divulgacion: bongaUrl || prev.medio_divulgacion || '',
      }));

      const autoChecks: Record<string, boolean> = {};
      productDef.internalChecklist.forEach((i) => {
        autoChecks[i.id] = true;
      });
      setCheckedItems(autoChecks);
      toast.success('Datos pre-cargados desde el catálogo Ediciones Unisimón.');
    } finally {
      setLoadingCatalog(false);
    }
  };

  const handleSelectChapter = (ch: BookOption['chapters'][0]) => {
    setSelectedChapterId(ch.id);
    const pags = ch.start_page && ch.end_page ? `${ch.start_page}-${ch.end_page}` : '';
    setFormData((prev) => ({
      ...prev,
      capitulo_titulo: ch.title,
      autores: ch.authors.join(', ') || prev.autores,
      paginas: pags || prev.paginas || '',
    }));
  };

  const handleSelectInternalJournal = (j: JournalOption) => {
    setFormData((prev) => ({
      ...prev,
      titulo_publicacion: j.name,
      titulo_boletin: j.name,
      tipo_codigo: 'ISSN',
      codigo_issn_isbn: j.issn_online || j.issn_print || '',
      identificador_serie: j.issn_online || j.issn_print || '',
      nombre_investigador: prev.nombre_investigador || j.editor_name || '',
      enlace_publicacion: j.ojs_url || prev.enlace_publicacion || '',
      url_bonga: j.ojs_url || prev.url_bonga || '',
    }));
    const autoChecks: Record<string, boolean> = {};
    productDef.internalChecklist.forEach((i) => {
      autoChecks[i.id] = true;
    });
    setCheckedItems(autoChecks);
    toast.success(`Revista "${j.name}" vinculada desde OJS.`);
  };

  const handleUploadSupportPdf = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingSupport(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('kind', 'support');
      fd.append(
        'label',
        originType === 'externo'
          ? `Certificado Editorial Externa (${file.name})`
          : file.name,
      );
      if (prefillData?.solicitudId) fd.append('certificate_id', prefillData.solicitudId);
      fd.append('file', file);

      const res = await fetch('/api/certificates/upload', { method: 'POST', body: fd });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Error subiendo soporte');
      setSupportFiles((prev) => [
        ...prev,
        { label: `Certificado Editorial (${file.name})`, url: json.url, path: json.storagePath },
      ]);
      setCheckedItems((prev) => ({ ...prev, ext_cert_editorial: true }));
      toast.success('Soporte editorial externo adjuntado.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error subiendo soporte');
    } finally {
      setUploadingSupport(false);
      if (e.target) e.target.value = '';
    }
  };

  const updateField = (key: string, val: string) => {
    setFormData((prev) => ({ ...prev, [key]: val }));
  };

  const bundleItems = useMemo(
    () =>
      specialDeclarationTemplate
        ? [
            {
              templateId: specialDeclarationTemplate,
              roleLabel: 'Declaración Juramentada de Autor',
            },
          ]
        : resolveProductBundleTemplates({
            originType,
            productCode,
            subtype,
            creditSource,
            includePeerReviewCert,
          }),
    [
      specialDeclarationTemplate,
      originType,
      productCode,
      subtype,
      creditSource,
      includePeerReviewCert,
    ],
  );

  const mergedFields = useMemo(() => {
    const seen = new Set<string>();
    return bundleItems
      .flatMap((b) => getTemplateById(b.templateId)?.fields || [])
      .filter((f) => {
        if (seen.has(f.key)) return false;
        seen.add(f.key);
        return true;
      });
  }, [bundleItems]);

  // Page limit check for NO_ESP
  const maxNoEspPages =
    formData.tipo_producto === 'Cartilla divulgativa'
      ? 25
      : formData.tipo_producto === 'Manual no especializado'
        ? 20
        : 8;
  const enteredPages = parseInt(String(formData.paginas_totales || '').replace(/\D/g, ''), 10);
  const exceedsNoEspLimit =
    productCode === 'NO_ESP' && !Number.isNaN(enteredPages) && enteredPages > maxNoEspPages;

  const handleProjectAndGenerate = async () => {
    setGenerating(true);
    setError('');

    try {
      const { generateCertificate } = await import('@/lib/certificateGenerator');

      // PostgreSQL constraint `certificates_request_channel_check` only accepts 'correo' | 'formulario' | null
      const safeDbRequestChannel: 'correo' | 'formulario' =
        requestChannel === 'correo' || requestChannel === 'formulario'
          ? requestChannel
          : 'formulario';

      const previousReviewNote =
        typeof gd.review_notes === 'string' && gd.review_notes.trim()
          ? gd.review_notes.trim()
          : typeof formData.review_notes === 'string' && formData.review_notes.trim()
            ? formData.review_notes.trim()
            : null;
      const cleanResolutionNote = resolutionNote.trim();

      const baseData: CertificateGeneratedData = {
        ...formData,
        origin_type: originType,
        product_code: productCode,
        subtype,
        credit_source: creditSource,
        support_files: supportFiles,
        checklist_verified: checkedItems,
        ...(cleanResolutionNote ? { resolution_note: cleanResolutionNote } : {}),
      };
      delete baseData.review_notes;

      if (
        subtype === 'capitulo' &&
        (productCode === 'CAP_LIB' || productCode === 'LIB_DIV') &&
        !String(baseData.capitulo_titulo || '').trim()
      ) {
        throw new Error(
          'Debes indicar o seleccionar el título del capítulo individual, o cambiar la modalidad a "Varios Capítulos (Tabla)".',
        );
      }

      if (
        selectedBook &&
        selectedBook.chapters.length > 0 &&
        (subtype === 'varios_capitulos' ||
          productCode === 'LIB' ||
          (productCode === 'LIB_DIV' && subtype === 'libro'))
      ) {
        const chosen =
          subtype === 'varios_capitulos'
            ? selectedBook.chapters.filter((c) => selectedMultiChapterIds.includes(c.id))
            : selectedBook.chapters;
        baseData.capitulos = chosen.map((ch, idx) => {
          const pags =
            ch.start_page && ch.end_page ? `${ch.start_page}-${ch.end_page}` : 'Edición digital';
          const authStr =
            ch.authors.length > 0 ? ch.authors.join(', ') : 'Autor(es) registrado(s)';
          return {
            cap_numero: String(idx + 1),
            cap_titulo: ch.title.replace(/\s+/g, ' ').trim(),
            cap_autores: authStr,
            paginas: pags,
            cap_autores_pags:
              pags !== 'Edición digital' ? `${authStr} (Págs. ${pags})` : authStr,
          };
        });
      }

      const batchGroupId =
        bundleItems.length > 1 ? baseData.batch_group_id || `PKG-${Date.now()}` : undefined;
      const recipient =
        baseData.nombre_investigador ||
        baseData.nombre_autor ||
        (baseData.autores || '').split(',')[0]?.trim() ||
        requesterName ||
        'Investigador Unisimón';
      const titleRef =
        baseData.capitulo_titulo ||
        baseData.libro_titulo ||
        baseData.titulo_publicacion ||
        baseData.titulo_obra ||
        baseData.titulo_boletin ||
        null;

      let existingSiblings: SiblingCertificateRow[] = [];
      if (prefillData?.solicitudId && bundleItems.length > 1 && gd.batch_group_id) {
        const { data: sibRows } = await supabase
          .from('certificates')
          .select('id, consecutive_number, status, certificate_type, generated_data')
          .eq('generated_data->>batch_group_id', gd.batch_group_id)
          .neq('id', prefillData.solicitudId);
        existingSiblings = (sibRows as SiblingCertificateRow[] | null) || [];
      }

      const prefillSlotIndex = (() => {
        if (!prefillData?.solicitudId) return -1;
        if (
          gd.batch_group_id &&
          typeof gd.bundle_index === 'number' &&
          gd.bundle_index >= 1 &&
          gd.bundle_index <= bundleItems.length
        ) {
          return gd.bundle_index - 1;
        }
        if (gd.batch_group_id && prefillData.certificateType) {
          const foundIdx = bundleItems.findIndex(
            (b) => b.templateId === prefillData.certificateType,
          );
          if (foundIdx >= 0) return foundIdx;
        }
        return 0;
      })();

      const usedSiblingIds = new Set<string>();
      let primaryProjectedCertId: string | undefined = prefillData?.solicitudId || undefined;
      let primaryProjectedStatus: 'en_firma' | 'generado' = workflowTarget;

      for (let i = 0; i < bundleItems.length; i++) {
        const item = bundleItems[i];
        const tpl = getTemplateById(item.templateId);
        const itemStatus: 'en_firma' | 'generado' =
          tpl?.signer === 'jefe' && workflowTarget === 'en_firma' && bundleItems.length > 1
            ? 'generado'
            : workflowTarget;

        let matchedSibling: SiblingCertificateRow | undefined;
        if (prefillData?.solicitudId && i !== prefillSlotIndex && existingSiblings.length > 0) {
          matchedSibling =
            existingSiblings.find(
              (s) => !usedSiblingIds.has(s.id) && s.generated_data?.bundle_index === i + 1,
            ) ||
            existingSiblings.find(
              (s) => !usedSiblingIds.has(s.id) && s.certificate_type === item.templateId,
            ) ||
            existingSiblings.find((s) => !usedSiblingIds.has(s.id));

          if (matchedSibling) {
            usedSiblingIds.add(matchedSibling.id);
            if (matchedSibling.status === 'expedido' || matchedSibling.status === 'atendido') {
              continue;
            }
          }
        }

        const sourceHistory =
          i === prefillSlotIndex && prefillData?.solicitudId
            ? gd.workflow_history
            : matchedSibling
              ? matchedSibling.generated_data?.workflow_history
              : [];
        const actorName =
          profile?.full_name || profile?.email || 'Departamento de Publicaciones';
        const actorRole = profile?.role || 'editor_libros';
        const nowIso = new Date().toISOString();

        const nextWorkflowHistory = appendCertificateWorkflowEvent(
          sourceHistory,
          isSubsanacionMode
            ? {
                at: nowIso,
                stage: 'SUBSANADO',
                actorName,
                actorRole,
                action:
                  itemStatus === 'en_firma'
                    ? 'Observación subsanada y certificado reenviado a Firma Vicerrectoría'
                    : 'Observación subsanada y certificado regenerado en Jefatura',
                detail:
                  cleanResolutionNote || 'Ajustes aplicados y documento regenerado.',
              }
            : {
                at: nowIso,
                stage: itemStatus === 'en_firma' ? 'EN_FIRMA' : 'PROYECTADO',
                actorName,
                actorRole,
                action:
                  itemStatus === 'en_firma'
                    ? 'Certificado proyectado y remitido a Firma Vicerrectoría'
                    : 'Certificado proyectado para firma de Jefatura de Publicaciones',
                detail: `${productDef.number}. ${productDef.shortTitle} · ${item.roleLabel} (${tpl?.templateFile || item.templateId})`,
              },
        );

        const itemPayloadData: CertificateGeneratedData = {
          ...baseData,
          workflow_status: itemStatus,
          workflow_history: nextWorkflowHistory,
          batch_group_id: batchGroupId,
          bundle_index: i + 1,
          bundle_total: bundleItems.length,
          bundle_role_label: item.roleLabel,
        };

        if (i === prefillSlotIndex && prefillData?.solicitudId) {
          if (gd.verification_code) {
            itemPayloadData.verification_code = gd.verification_code;
          }
          if (gd.verification_url) {
            itemPayloadData.verification_url = gd.verification_url;
          }
        } else if (matchedSibling) {
          if (matchedSibling.generated_data?.verification_code) {
            itemPayloadData.verification_code = matchedSibling.generated_data.verification_code;
            itemPayloadData.verification_url = matchedSibling.generated_data.verification_url;
          } else {
            delete itemPayloadData.verification_code;
            delete itemPayloadData.verification_url;
          }
        } else if (i > 0) {
          delete itemPayloadData.verification_code;
          delete itemPayloadData.verification_url;
        }

        let certId: string | undefined;
        let assignedConsecutive: string | number | undefined;

        if (i === prefillSlotIndex && prefillData?.solicitudId) {
          certId = prefillData.solicitudId;
          assignedConsecutive = prefillData.consecutive_number;
          primaryProjectedStatus = itemStatus;
          const { error: updErr } = await supabase
            .from('certificates')
            .update({
              certificate_type: item.templateId,
              recipient_name: recipient,
              recipient_cedula: baseData.numero_documento || baseData.cedula || null,
              title_reference: titleRef,
              description: `${item.roleLabel} · ${originType === 'externo' ? 'Editorial Externa' : 'Sello Unisimón'}`,
              document_category: tpl?.category || 'aval',
              publication_type: subtype,
              editorial_type:
                originType === 'externo' ? 'editorial_extranjera' : 'sello_propio',
              template_file: tpl?.templateFile || null,
              generated_data: itemPayloadData,
              requester_name: requesterName || null,
              requester_email: requesterEmail || null,
              request_channel: safeDbRequestChannel,
              status: itemStatus,
            })
            .eq('id', certId);
          if (updErr) throw updErr;
        } else if (matchedSibling) {
          certId = matchedSibling.id;
          assignedConsecutive = matchedSibling.consecutive_number;
          const { error: sibUpdErr } = await supabase
            .from('certificates')
            .update({
              certificate_type: item.templateId,
              recipient_name: recipient,
              recipient_cedula: baseData.numero_documento || baseData.cedula || null,
              title_reference: titleRef,
              description: `${item.roleLabel} · ${originType === 'externo' ? 'Editorial Externa' : 'Sello Unisimón'}`,
              document_category: tpl?.category || 'aval',
              publication_type: subtype,
              editorial_type:
                originType === 'externo' ? 'editorial_extranjera' : 'sello_propio',
              template_file: tpl?.templateFile || null,
              generated_data: itemPayloadData,
              requester_name: requesterName || null,
              requester_email: requesterEmail || null,
              request_channel: safeDbRequestChannel,
              status: itemStatus,
            })
            .eq('id', certId);
          if (sibUpdErr) throw sibUpdErr;
        } else {
          const { data: inserted, error: insErr } = await supabase
            .from('certificates')
            .insert({
              certificate_type: item.templateId,
              recipient_name: recipient,
              recipient_cedula: baseData.numero_documento || baseData.cedula || null,
              recipient_document_type: baseData.tipo_documento || 'C.C.',
              title_reference: titleRef,
              description: `${item.roleLabel} · ${originType === 'externo' ? 'Editorial Externa' : 'Sello Unisimón'}`,
              document_category: tpl?.category || 'aval',
              publication_type: subtype,
              editorial_type:
                originType === 'externo' ? 'editorial_extranjera' : 'sello_propio',
              template_file: tpl?.templateFile || null,
              generated_data: itemPayloadData,
              requester_name: requesterName || null,
              requester_email: requesterEmail || null,
              request_channel: safeDbRequestChannel,
              status: itemStatus,
            })
            .select('id, consecutive_number')
            .single();

          if (insErr) throw insErr;
          certId = inserted?.id;
          assignedConsecutive = inserted?.consecutive_number;
          if (!primaryProjectedCertId && certId) {
            primaryProjectedCertId = certId;
            primaryProjectedStatus = itemStatus;
          }
        }

        const genRes = await generateCertificate(
          item.templateId,
          itemPayloadData,
          assignedConsecutive,
          { autoDownload: true },
        );

        if (!genRes.success) {
          throw new Error(genRes.error || `Error al generar ${item.roleLabel}`);
        }

        if (certId) {
          const finalGd: CertificateGeneratedData = {
            ...itemPayloadData,
            verification_code: genRes.verificationCode,
            verification_url: genRes.verificationUrl,
          };
          const { error: finalUpdErr } = await supabase
            .from('certificates')
            .update({ generated_data: finalGd })
            .eq('id', certId);
          if (finalUpdErr) throw finalUpdErr;

          if (genRes.blob) {
            const upForm = new FormData();
            upForm.append('certificate_id', certId);
            upForm.append('kind', 'projected');
            upForm.append(
              'file',
              new File([genRes.blob], genRes.fileName, {
                type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
              }),
            );
            await fetch('/api/certificates/upload', { method: 'POST', body: upForm }).catch(
              () => {},
            );
          }
        }
      }

      if (primaryProjectedCertId && (isSubsanacionMode || workflowTarget === 'en_firma')) {
        await fetch('/api/certificates/observe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'resubmit_to_sign',
            certificateId: primaryProjectedCertId,
            targetStatus: primaryProjectedStatus,
            resolutionNote: cleanResolutionNote || undefined,
            previousReviewNote,
            isSubsanacion: isSubsanacionMode,
          }),
        }).catch(() => {});
      }

      toast.success(
        bundleItems.length > 1
          ? `${bundleItems.length} certificados proyectados con código QR.`
          : 'Certificado proyectado con código QR.',
      );
      onGenerated();
    } catch (err: unknown) {
      console.error('Error projecting certificates:', err);
      setError(
        err instanceof Error ? err.message : 'Ocurrió un error al proyectar el certificado.',
      );
    } finally {
      setGenerating(false);
    }
  };

  const filteredBooks = useMemo(
    () =>
      books
        .filter(
          (b) =>
            !catalogSearch.trim() ||
            b.title.toLowerCase().includes(catalogSearch.toLowerCase()) ||
            (b.isbn_digital || '').includes(catalogSearch) ||
            (b.isbn_print || '').includes(catalogSearch),
        )
        .slice(0, 30),
    [books, catalogSearch],
  );

  const previewChapters = useMemo(() => {
    if (!selectedBook || selectedBook.chapters.length === 0) return [];
    return subtype === 'varios_capitulos'
      ? selectedBook.chapters.filter((c) => selectedMultiChapterIds.includes(c.id))
      : selectedBook.chapters;
  }, [selectedBook, subtype, selectedMultiChapterIds]);

  const stepLabel =
    step === 1
      ? 'Origen y Producto'
      : step === 2
        ? 'Verificación de Requisitos'
        : step === 3
          ? 'Datos del Certificado'
          : 'Confirmación, QR y Firma';

  return (
    <MetrikResponsiveSheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      eyebrow={`PASO ${step} DE 4 · ${originType === 'interno' ? 'SELLO UNISIMÓN' : 'EDITORIAL EXTERNA'}`}
      title={
        isSubsanacionMode
          ? `Corregir y Reenviar Certificado${prefillData?.consecutive_number ? ` #${prefillData.consecutive_number}` : ''}`
          : prefillData
            ? 'Auditar y Proyectar Solicitud Docente'
            : 'Proyectar Certificado / Aval Oficial (Minciencias)'
      }
      description={
        <span className="inline-flex flex-wrap items-center gap-2">
          <span>{stepLabel}</span>
          <Badge tone={originType === 'interno' ? 'primary' : 'warning'} size="sm" dot>
            {originType === 'interno' ? 'Interno (Unisimón)' : 'Externo (Ed. Externa)'}
          </Badge>
        </span>
      }
      desktopClassName="sm:max-w-3xl"
      footer={
        <div className="w-full flex flex-wrap items-center justify-between gap-2">
          <div>
            {step > 1 ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                leftIcon={<ChevronLeft aria-hidden="true" />}
                onClick={() => setStep((step - 1) as WizardStep)}
              >
                Anterior
              </Button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={onClose}>
              Cancelar
            </Button>

            {step === 1 ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                rightIcon={<ChevronRight aria-hidden="true" />}
                onClick={() => setStep(2)}
              >
                Verificar Requisitos
              </Button>
            ) : null}

            {step === 2 ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={!allRequiredChecked}
                rightIcon={<ChevronRight aria-hidden="true" />}
                onClick={() => setStep(3)}
              >
                Continuar a Datos ({bundleItems.length} Cert.)
              </Button>
            ) : null}

            {step === 3 ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={exceedsNoEspLimit}
                rightIcon={<ChevronRight aria-hidden="true" />}
                onClick={() => setStep(4)}
              >
                Revisar y Proyectar
              </Button>
            ) : null}

            {step === 4 ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                loading={generating}
                leftIcon={
                  workflowTarget === 'en_firma' ? (
                    <Send aria-hidden="true" />
                  ) : (
                    <Download aria-hidden="true" />
                  )
                }
                onClick={() => {
                  void handleProjectAndGenerate();
                }}
              >
                {workflowTarget === 'en_firma'
                  ? isSubsanacionMode
                    ? `Corregir, Descargar ${bundleItems.length > 1 ? `${bundleItems.length} .docx` : '.docx'} y Reenviar a Firma`
                    : `Descargar ${bundleItems.length > 1 ? `${bundleItems.length} .docx` : '.docx'} y Enviar a Firma`
                  : `Proyectar y Descargar ${bundleItems.length > 1 ? `(${bundleItems.length} .docx)` : '.docx'}`}
              </Button>
            ) : null}
          </div>
        </div>
      }
    >
      {isSubsanacionMode && gd.review_notes ? (
        <Alert tone="warning" icon={<MessageSquareWarning aria-hidden="true" />}>
          <AlertTitle>
            Observación registrada por Revisión de Firmas / Vicerrectoría
          </AlertTitle>
          <AlertDescription>
            <div className="space-y-2.5 mt-1">
              <p className="text-xs sm:text-sm font-medium text-fg break-words">
                {gd.review_notes}
              </p>
              {gd.observed_by || gd.observed_at ? (
                <p className="text-[11px] text-fg-muted">
                  {gd.observed_by ? `Observado por ${gd.observed_by}` : 'Observación activa'}
                  {gd.observed_at
                    ? ` · ${new Date(gd.observed_at).toLocaleString('es-CO', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}`
                    : ''}
                </p>
              ) : null}
              <div className="space-y-1.5 pt-1">
                <Label
                  htmlFor="cert-resolution-note"
                  className="text-xs font-semibold text-fg"
                >
                  Nota de corrección realizada (se enviará a Firmas al reenviar)
                </Label>
                <Textarea
                  id="cert-resolution-note"
                  rows={2}
                  value={resolutionNote}
                  onChange={(e) => setResolutionNote(e.target.value)}
                  placeholder="Ej: Se corrigió el ISBN y se verificó el soporte adjunto..."
                  className="bg-surface text-xs sm:text-sm"
                />
              </div>
            </div>
          </AlertDescription>
        </Alert>
      ) : null}

      {/* Clean 4-Step Indicator */}
      <nav aria-label="Pasos del asistente" className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {WIZARD_STEPS.map((s) => {
          const isCurrent = step === s.n;
          const isCompleted = step > s.n;
          return (
            <button
              key={s.n}
              type="button"
              disabled={!isCompleted}
              onClick={() => {
                if (isCompleted) setStep(s.n);
              }}
              className={cn(
                'min-w-0 rounded-lg border px-2.5 py-2 text-left transition-colors duration-fast flex items-center gap-2',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                isCurrent
                  ? 'border-primary bg-primary-soft/50 text-fg'
                  : isCompleted
                    ? 'border-success/40 bg-success-soft/40 text-fg hover:bg-success-soft/60 cursor-pointer'
                    : 'border-border bg-surface-muted/40 text-fg-muted cursor-default',
              )}
            >
              <span
                className={cn(
                  'size-5 rounded-full font-mono text-[11px] font-bold tabular-nums inline-flex items-center justify-center shrink-0',
                  isCurrent
                    ? 'bg-primary text-white'
                    : isCompleted
                      ? 'bg-success text-white'
                      : 'bg-border text-fg-muted',
                )}
              >
                {isCompleted ? <Check className="size-3" aria-hidden="true" /> : s.n}
              </span>
              <span className="text-xs font-semibold truncate">{s.title}</span>
            </button>
          );
        })}
      </nav>

      {/* ============================================================== */}
      {/* STEP 1: ROOT ORIGIN (INTERNO VS EXTERNO) + 8 OFFICIAL PRODUCTS */}
      {/* ============================================================== */}
      {step === 1 ? (
        <div className="space-y-5 min-w-0">
          <div className="space-y-2">
            <Label className="text-xs font-semibold text-fg">
              1. Selecciona el origen editorial de la publicación
            </Label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                aria-pressed={originType === 'interno'}
                onClick={() => handleChangeOrigin('interno')}
                className={cn(
                  'min-w-0 text-left rounded-xl border p-4 transition-colors duration-fast space-y-1.5',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  originType === 'interno'
                    ? 'border-primary bg-primary-soft/35'
                    : 'border-border bg-surface hover:bg-surface-muted/60',
                )}
              >
                <div className="flex items-center gap-2 font-display text-sm font-semibold text-fg">
                  <Building2 className="size-4 text-primary shrink-0" aria-hidden="true" />
                  <span>Publicación Interna (Sello Unisimón)</span>
                </div>
                <p className="text-xs text-fg-muted leading-relaxed">
                  Ediciones Universidad Simón Bolívar fue testigo directo del proceso editorial y
                  evaluación por pares. Pre-carga desde base de datos institucional.
                </p>
              </button>

              <button
                type="button"
                aria-pressed={originType === 'externo'}
                onClick={() => handleChangeOrigin('externo')}
                className={cn(
                  'min-w-0 text-left rounded-xl border p-4 transition-colors duration-fast space-y-1.5',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  originType === 'externo'
                    ? 'border-warning bg-warning-soft/40'
                    : 'border-border bg-surface hover:bg-surface-muted/60',
                )}
              >
                <div className="flex items-center gap-2 font-display text-sm font-semibold text-fg">
                  <Globe2 className="size-4 text-warning shrink-0" aria-hidden="true" />
                  <span>Publicación Externa (Editorial Externa)</span>
                </div>
                <p className="text-xs text-fg-muted leading-relaxed">
                  Publicación editada fuera de Unisimón. Activa auditoría obligatoria del
                  Certificado de la Editorial Editora y filiación institucional.
                </p>
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <Label className="text-xs font-semibold text-fg">
              2. Selecciona el Producto Oficial Minciencias (8 habilitados en{' '}
              {originType === 'interno' ? 'Interno' : 'Externo'})
            </Label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {OFFICIAL_MINCIENCIAS_PRODUCTS.map((prod) => {
                const isSelected = !specialDeclarationTemplate && productCode === prod.code;
                return (
                  <button
                    key={prod.code}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => handleChangeProduct(prod.code)}
                    className={cn(
                      'min-w-0 text-left rounded-xl border p-3.5 transition-colors duration-fast space-y-2',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      isSelected
                        ? 'border-primary bg-primary-soft/35'
                        : 'border-border bg-surface hover:bg-surface-muted/60',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="size-7 rounded-lg bg-surface-muted text-primary inline-flex items-center justify-center shrink-0">
                        {getProductVectorIcon(prod.code)}
                      </span>
                      <Badge
                        tone={prod.certificatesCount === 2 ? 'info' : 'neutral'}
                        size="sm"
                        className="tabular-nums"
                      >
                        {prod.certificatesCount === 2 ? '2 Certificados' : '1 Certificado'}
                      </Badge>
                    </div>
                    <div className="text-xs sm:text-sm font-semibold text-fg leading-snug">
                      <span className="font-mono tabular-nums">{prod.number}.</span>{' '}
                      {prod.shortTitle}
                    </div>
                    <div className="text-[11px] text-fg-muted">
                      Firma:{' '}
                      {prod.signer === 'vicerrector' ? 'Vicerrectoría' : 'Jefatura Publicaciones'}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <Card className="border-dashed bg-surface-muted/40">
            <CardContent className="p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
              <span className="text-xs text-fg-muted">
                ¿Necesitas generar formato auxiliar de Declaración Juramentada de Autor?
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                leftIcon={<PenTool aria-hidden="true" />}
                onClick={() => {
                  setSpecialDeclarationTemplate(
                    originType === 'externo' ? 'declaracion-autor-externa' : 'declaracion-autor',
                  );
                  setStep(3);
                }}
              >
                Abrir Declaración de Autor
              </Button>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* ============================================================== */}
      {/* STEP 2: REQUIREMENTS CHECKLIST + SUPPORT FILES + DB PRELOAD    */}
      {/* ============================================================== */}
      {step === 2 ? (
        <div className="space-y-4 min-w-0">
          <div className="rounded-xl border border-border bg-surface-muted/40 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex items-center gap-2 text-xs sm:text-sm font-semibold text-fg">
              <span className="text-primary shrink-0">{getProductVectorIcon(productCode)}</span>
              <span className="truncate">
                {productDef.number}. {productDef.title}
              </span>
              <Badge tone="info" size="sm" className="tabular-nums shrink-0">
                {productDef.certificatesCount === 2 ? 'Paquete Doble' : '1 Certificado'}
              </Badge>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              rightIcon={<ArrowRight aria-hidden="true" />}
              onClick={() => setStep(1)}
            >
              Cambiar tipología
            </Button>
          </div>

          {supportFiles.length > 0 ? (
            <Alert tone="info" icon={<Paperclip aria-hidden="true" />}>
              <AlertTitle>
                Soportes adjuntos en el expediente ({supportFiles.length})
              </AlertTitle>
              <AlertDescription>
                <div className="flex flex-wrap gap-2 mt-2">
                  {supportFiles.map((sf, idx) => (
                    <Button
                      key={`${sf.url}-${idx}`}
                      asChild
                      variant="outline"
                      size="sm"
                      leftIcon={<FileText aria-hidden="true" />}
                      rightIcon={<ExternalLink aria-hidden="true" />}
                      className="bg-surface"
                    >
                      <a href={sf.url} target="_blank" rel="noopener noreferrer">
                        {sf.label}
                      </a>
                    </Button>
                  ))}
                </div>
              </AlertDescription>
            </Alert>
          ) : null}

          {originType === 'interno' ? (
            <Card className="border-primary/35 bg-primary-soft/20">
              <CardContent className="p-4 space-y-3 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-fg">
                    <Building2 className="size-4 text-primary shrink-0" aria-hidden="true" />
                    <span>Catálogo Interno Sello Unisimón (Pre-carga automática)</span>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    leftIcon={<Check aria-hidden="true" />}
                    onClick={() => {
                      const all: Record<string, boolean> = {};
                      activeChecklist.forEach((i) => {
                        all[i.id] = true;
                      });
                      setCheckedItems(all);
                    }}
                    className="bg-surface"
                  >
                    Marcar verificación completa
                  </Button>
                </div>

                {productCode === 'ERL' || productCode === 'BOL' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto">
                    {journals.map((j) => {
                      const selected = formData.titulo_publicacion === j.name;
                      return (
                        <button
                          key={j.id}
                          type="button"
                          onClick={() => handleSelectInternalJournal(j)}
                          className={cn(
                            'min-w-0 text-left rounded-lg border p-2.5 transition-colors duration-fast',
                            selected
                              ? 'border-primary bg-primary-soft/40'
                              : 'border-border bg-surface hover:bg-surface-muted/60',
                          )}
                        >
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-fg truncate">
                            <Newspaper className="size-3.5 text-primary shrink-0" aria-hidden="true" />
                            <span className="truncate">{j.name}</span>
                          </div>
                          <div className="font-mono text-[11px] text-fg-muted tabular-nums mt-0.5">
                            ISSN: {j.issn_online || j.issn_print || '—'}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="space-y-2.5 min-w-0">
                    <MetrikSearchInput
                      value={catalogSearch}
                      onChange={setCatalogSearch}
                      placeholder="Buscar libro en BD Ediciones Unisimón por título o ISBN..."
                      ariaLabel="Buscar libro en catálogo Ediciones Unisimón"
                      className="bg-surface rounded-md"
                    />

                    {loadingCatalog ? (
                      <div className="flex items-center gap-2 py-3 text-xs text-fg-muted">
                        <Spinner size="sm" />
                        <span>Cargando catálogo editorial...</span>
                      </div>
                    ) : (
                      <div className="max-h-44 overflow-y-auto space-y-1.5">
                        {filteredBooks.map((b) => {
                          const selected = selectedBook?.id === b.id;
                          return (
                            <button
                              key={b.id}
                              type="button"
                              onClick={() => {
                                void handleSelectInternalBook(b);
                              }}
                              className={cn(
                                'w-full min-w-0 text-left rounded-lg border px-3 py-2 transition-colors duration-fast flex items-center justify-between gap-2',
                                selected
                                  ? 'border-primary bg-primary-soft/45'
                                  : 'border-border bg-surface hover:bg-surface-muted/60',
                              )}
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-fg line-clamp-1">
                                  {b.title}
                                </div>
                                <div className="font-mono text-[11px] text-fg-muted tabular-nums">
                                  ISBN: {b.isbn_digital || b.isbn_print || '—'} · Año:{' '}
                                  {b.year_published || '—'}
                                  {b.repository_url ? ' · En Bonga' : ''}
                                </div>
                              </div>
                              {(b._chapterCount || 0) > 0 ? (
                                <Badge tone="primary" size="sm" className="tabular-nums shrink-0">
                                  {b._chapterCount} cap.
                                </Badge>
                              ) : null}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {selectedBook &&
                    selectedBook.chapters.length > 0 &&
                    (productCode === 'CAP_LIB' || productCode === 'LIB_DIV') ? (
                      <div className="pt-2.5 border-t border-border space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-fg">
                            Modalidad capítulos:
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            variant={subtype === 'capitulo' ? 'secondary' : 'outline'}
                            onClick={() => setSubtype('capitulo')}
                          >
                            Capítulo individual
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant={subtype === 'varios_capitulos' ? 'secondary' : 'outline'}
                            onClick={() => setSubtype('varios_capitulos')}
                          >
                            Varios capítulos ({selectedMultiChapterIds.length})
                          </Button>
                        </div>

                        <div className="max-h-36 overflow-y-auto space-y-1.5">
                          {selectedBook.chapters.map((ch) => {
                            const isChecked =
                              subtype === 'varios_capitulos'
                                ? selectedMultiChapterIds.includes(ch.id)
                                : selectedChapterId === ch.id;
                            return (
                              <button
                                key={ch.id}
                                type="button"
                                onClick={() => {
                                  if (subtype === 'varios_capitulos') {
                                    setSelectedMultiChapterIds((prev) =>
                                      prev.includes(ch.id)
                                        ? prev.filter((x) => x !== ch.id)
                                        : [...prev, ch.id],
                                    );
                                  } else {
                                    handleSelectChapter(ch);
                                  }
                                }}
                                className={cn(
                                  'w-full min-w-0 text-left rounded-lg border px-2.5 py-2 flex items-start gap-2 text-xs transition-colors duration-fast',
                                  isChecked
                                    ? 'border-primary bg-primary-soft/45'
                                    : 'border-border bg-surface hover:bg-surface-muted/60',
                                )}
                              >
                                {isChecked ? (
                                  <CheckSquare
                                    className="size-4 text-primary shrink-0 mt-0.5"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <Square
                                    className="size-4 text-fg-subtle shrink-0 mt-0.5"
                                    aria-hidden="true"
                                  />
                                )}
                                <div className="min-w-0">
                                  <div className="font-semibold text-fg line-clamp-1">
                                    {ch.title}
                                  </div>
                                  <div className="text-[11px] text-fg-muted line-clamp-1">
                                    {ch.authors.join(', ')}
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}
                  </div>
                )}
              </CardContent>
            </Card>
          ) : (
            <Card className="border-warning/40 bg-warning-soft/30">
              <CardContent className="p-4 space-y-3 min-w-0">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-fg">
                  <Globe2 className="size-4 text-warning shrink-0" aria-hidden="true" />
                  <span>Soporte Obligatorio — Certificado de la Editorial Externa Editora</span>
                </div>
                <p className="text-xs text-fg-muted">
                  Como la publicación fue editada fuera de Unisimón, verifica que el profesor haya
                  aportado el certificado oficial de la editorial editora o adjúntalo aquí:
                </p>

                <input
                  ref={supportFileInputRef}
                  type="file"
                  accept=".pdf,.doc,.docx"
                  onChange={handleUploadSupportPdf}
                  className="sr-only"
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-center">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    loading={uploadingSupport}
                    leftIcon={<Upload aria-hidden="true" />}
                    onClick={() => supportFileInputRef.current?.click()}
                    className="bg-surface"
                  >
                    Adjuntar PDF Certificado Editorial
                  </Button>

                  <div className="flex items-center gap-2 min-w-0">
                    <Input
                      value={externalSupportUrlInput}
                      onChange={(e) => setExternalSupportUrlInput(e.target.value)}
                      placeholder="O pegar URL en Bonga / Repositorio..."
                      aria-label="URL de soporte editorial externo"
                      className="bg-surface"
                    />
                    {externalSupportUrlInput.trim() ? (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setSupportFiles((prev) => [
                            ...prev,
                            {
                              label: 'Enlace Soporte Editorial Externa',
                              url: externalSupportUrlInput.trim(),
                            },
                          ]);
                          setCheckedItems((prev) => ({ ...prev, ext_cert_editorial: true }));
                          setExternalSupportUrlInput('');
                        }}
                      >
                        Añadir
                      </Button>
                    ) : null}
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Blocking Checklist */}
          <div className="space-y-2">
            <Label className="text-xs font-semibold text-fg">
              Lista de Verificación Oficial (
              {originType === 'externo' ? 'Auditoría Externa Bloqueante' : 'Verificación Interna'})
            </Label>
            <div className="space-y-2">
              {activeChecklist.map((item) => {
                const checked = Boolean(checkedItems[item.id]);
                const chkId = `chk-${item.id}`;
                return (
                  <label
                    key={item.id}
                    htmlFor={chkId}
                    className={cn(
                      'flex items-start gap-3 rounded-xl border p-3 cursor-pointer transition-colors duration-fast',
                      checked
                        ? 'border-success/50 bg-success-soft/25'
                        : 'border-border bg-surface hover:bg-surface-muted/50',
                    )}
                  >
                    <Checkbox
                      id={chkId}
                      checked={checked}
                      onCheckedChange={(val) =>
                        setCheckedItems((prev) => ({ ...prev, [item.id]: Boolean(val) }))
                      }
                      className="mt-0.5"
                    />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="text-xs font-semibold text-fg leading-relaxed">
                        {item.label}
                      </div>
                      {item.hint ? (
                        <div className="text-[11px] font-semibold text-warning">{item.hint}</div>
                      ) : null}
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}

      {/* ============================================================== */}
      {/* STEP 3: UNIFIED FORM FIELDS (SINGLE OR DUAL BUNDLE)            */}
      {/* ============================================================== */}
      {step === 3 ? (
        <div className="space-y-4 min-w-0">
          {!specialDeclarationTemplate && (productCode === 'LIB' || productCode === 'CAP_LIB') ? (
            <Card className="border-info/35 bg-info-soft/20">
              <CardContent className="p-4 space-y-3 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-fg">
                    <Sparkles className="size-4 text-info shrink-0" aria-hidden="true" />
                    <span>Paquete Doble de Investigación (Aval + Créditos)</span>
                  </div>
                  {productCode === 'CAP_LIB' ? (
                    <div className="w-full sm:w-56">
                      <Select
                        value={subtype}
                        onValueChange={(val) => setSubtype(val as PublicationType)}
                      >
                        <SelectTrigger aria-label="Modalidad de capítulo" className="bg-surface h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="capitulo">Capítulo Individual</SelectItem>
                          <SelectItem value="varios_capitulos">Varios Capítulos (Tabla)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  ) : null}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                  <div className="space-y-1.5">
                    <Label htmlFor="credit-source-select" className="text-xs">
                      Modalidad del 2.º Certificado (Créditos y Financiación)
                    </Label>
                    <Select
                      value={creditSource}
                      onValueChange={(val) => setCreditSource(val as CreditSource)}
                    >
                      <SelectTrigger id="credit-source-select" className="bg-surface">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="usb">
                          Financiado institucionalmente por Unisimón
                        </SelectItem>
                        <SelectItem value="proyecto">
                          Derivado de Proyecto Formal / Otra Entidad
                        </SelectItem>
                        {originType === 'externo' ? (
                          <SelectItem value="editorial_extranjera">
                            Patrocinado por la Editorial Externa
                          </SelectItem>
                        ) : null}
                      </SelectContent>
                    </Select>
                  </div>

                  {originType === 'interno' ? (
                    <label
                      htmlFor="chk-peer-review"
                      className="flex items-center gap-2.5 rounded-lg border border-border bg-surface px-3 py-2.5 cursor-pointer text-xs font-medium text-fg"
                    >
                      <Checkbox
                        id="chk-peer-review"
                        checked={includePeerReviewCert}
                        onCheckedChange={(v) => setIncludePeerReviewCert(Boolean(v))}
                      />
                      <span>Incluir Certificado de Evaluación por Pares (3.er doc.)</span>
                    </label>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          ) : null}

          {/* Dynamic Merged Template Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {mergedFields.map((field) => {
              const isFullWidth =
                field.type === 'textarea' ||
                /titulo|autores|asignaturas|enlace|url_bonga|proyecto_nombre/i.test(field.key);
              const fieldId = `field-${field.key}`;
              const validOptions = (field.options || []).filter((o) => Boolean(o.value));

              return (
                <div
                  key={field.key}
                  className={cn('min-w-0 space-y-1.5', isFullWidth && 'sm:col-span-2')}
                >
                  <Label htmlFor={fieldId} required={field.required} className="text-xs">
                    {field.label}
                  </Label>

                  {field.type === 'textarea' ? (
                    <Textarea
                      id={fieldId}
                      rows={2}
                      value={String(formData[field.key] ?? '')}
                      onChange={(e) => updateField(field.key, e.target.value)}
                      placeholder={field.placeholder}
                    />
                  ) : field.type === 'select' ? (
                    <Select
                      value={formData[field.key] ? String(formData[field.key]) : undefined}
                      onValueChange={(val) => updateField(field.key, val)}
                    >
                      <SelectTrigger id={fieldId}>
                        <SelectValue placeholder="Seleccione..." />
                      </SelectTrigger>
                      <SelectContent>
                        {validOptions.map((o) => (
                          <SelectItem key={o.value} value={o.value}>
                            {o.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input
                      id={fieldId}
                      type="text"
                      value={String(formData[field.key] ?? '')}
                      onChange={(e) => updateField(field.key, e.target.value)}
                      placeholder={field.placeholder}
                      state={
                        field.key === 'paginas_totales' && exceedsNoEspLimit ? 'error' : 'default'
                      }
                    />
                  )}

                  {field.key === 'paginas_totales' && exceedsNoEspLimit ? (
                    <p className="text-xs font-medium text-danger tabular-nums">
                      Alerta Minciencias: {formData.tipo_producto} admite máximo {maxNoEspPages}{' '}
                      páginas.
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>

          {/* Live Preview Table of Chapters */}
          {previewChapters.length > 0 &&
          (subtype === 'varios_capitulos' || productCode === 'LIB') ? (
            <Card className="border-primary/30 bg-primary-soft/15">
              <CardContent className="p-3.5 space-y-2.5 min-w-0">
                <div className="flex items-center gap-2 text-xs font-semibold text-fg">
                  <BookOpen className="size-4 text-primary shrink-0" aria-hidden="true" />
                  <span>
                    Tabla Automática de Capítulos ({previewChapters.length} capítulos incluidos en
                    el certificado)
                  </span>
                </div>
                <div className="max-h-48 overflow-y-auto rounded-lg border border-border bg-surface">
                  <Table stackable>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-16">Cap.</TableHead>
                        <TableHead>Título del Capítulo</TableHead>
                        <TableHead>Autor(es)</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {previewChapters.map((ch, i) => (
                        <TableRow key={ch.id}>
                          <TableCell
                            label="Cap."
                            className="font-mono text-xs font-semibold tabular-nums"
                          >
                            {i + 1}
                          </TableCell>
                          <TableCell label="Título del Capítulo" className="text-xs font-medium">
                            {ch.title.replace(/\s+/g, ' ').trim()}
                          </TableCell>
                          <TableCell label="Autor(es)" className="text-xs text-fg-muted">
                            {ch.authors.join(', ') || '—'}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          ) : null}

          {/* Internal Requester Tracking */}
          <Card className="bg-surface-muted/40">
            <CardContent className="p-3.5 space-y-2.5 min-w-0">
              <div className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                Trazabilidad del Solicitante (control interno)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="req-name" className="text-xs">
                    Nombre solicitante
                  </Label>
                  <Input
                    id="req-name"
                    value={requesterName}
                    onChange={(e) => setRequesterName(e.target.value)}
                    className="bg-surface"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="req-email" className="text-xs">
                    Correo institucional
                  </Label>
                  <Input
                    id="req-email"
                    type="email"
                    value={requesterEmail}
                    onChange={(e) => setRequesterEmail(e.target.value)}
                    className="bg-surface"
                  />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* ============================================================== */}
      {/* STEP 4: SUMMARY, QR EMBEDDING & VICERRECTORÍA SIGNATURE TARGET */}
      {/* ============================================================== */}
      {step === 4 ? (
        <div className="space-y-4 min-w-0">
          <Alert tone="success" icon={<ShieldCheck aria-hidden="true" />}>
            <AlertTitle>Código QR de Autenticidad Institucional Activado</AlertTitle>
            <AlertDescription>
              Cada documento <span className="font-mono">.docx</span> generado llevará incrustado
              automáticamente su propio código QR verificable (
              <span className="font-mono">/verificar/USB-...</span>) y quedará respaldado en el
              almacenamiento institucional.
            </AlertDescription>
          </Alert>

          <div className="space-y-2">
            <Label className="text-xs font-semibold text-fg">
              Documentos Word (.docx) que se proyectarán y descargarán ({bundleItems.length})
            </Label>
            <div className="space-y-2">
              {bundleItems.map((b, idx) => {
                const tpl = getTemplateById(b.templateId);
                return (
                  <Card key={b.templateId} className="bg-surface-muted/40">
                    <CardContent className="p-3.5 flex items-center justify-between gap-3">
                      <div className="min-w-0 flex items-center gap-3">
                        <span className="size-7 rounded-lg bg-primary text-white font-mono text-xs font-bold tabular-nums inline-flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-semibold text-fg truncate">
                            {b.roleLabel}
                          </div>
                          <div className="text-[11px] text-fg-muted truncate">
                            Plantilla: <span className="font-mono">{tpl?.templateFile}</span> ·
                            Firma:{' '}
                            {tpl?.signer === 'jefe'
                              ? 'Jefe de Publicaciones'
                              : 'Vicerrector (Dr. Luis Ortiz)'}
                          </div>
                        </div>
                      </div>
                      <FileText className="size-4 text-primary shrink-0" aria-hidden="true" />
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <Label className="text-xs font-semibold text-fg">
              Ruta de Firma del Expediente en SIGED
            </Label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                aria-pressed={workflowTarget === 'en_firma'}
                onClick={() => setWorkflowTarget('en_firma')}
                className={cn(
                  'min-w-0 text-left rounded-xl border p-4 transition-colors duration-fast space-y-1.5',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  workflowTarget === 'en_firma'
                    ? 'border-primary bg-primary-soft/35'
                    : 'border-border bg-surface hover:bg-surface-muted/60',
                )}
              >
                <div className="flex items-center gap-2 font-display text-sm font-semibold text-fg">
                  <PenTool className="size-4 text-primary shrink-0" aria-hidden="true" />
                  <span>Enviar a Firma Vicerrectoría</span>
                </div>
                <p className="text-xs text-fg-muted leading-relaxed">
                  Guarda el <span className="font-mono">.docx</span> proyectado en la bandeja de
                  Lizyany Coronado para revisión y firma digital del Vicerrector.
                </p>
              </button>

              <button
                type="button"
                aria-pressed={workflowTarget === 'generado'}
                onClick={() => setWorkflowTarget('generado')}
                className={cn(
                  'min-w-0 text-left rounded-xl border p-4 transition-colors duration-fast space-y-1.5',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  workflowTarget === 'generado'
                    ? 'border-primary bg-primary-soft/35'
                    : 'border-border bg-surface hover:bg-surface-muted/60',
                )}
              >
                <div className="flex items-center gap-2 font-display text-sm font-semibold text-fg">
                  <CheckCircle2 className="size-4 text-success shrink-0" aria-hidden="true" />
                  <span>Firma Directa Jefatura Publicaciones</span>
                </div>
                <p className="text-xs text-fg-muted leading-relaxed">
                  Deja el certificado proyectado para firma directa del Jefe de Publicaciones y
                  carga del PDF firmado en la Bandeja General.
                </p>
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {error ? (
        <Alert tone="danger">
          <AlertTitle>Atención</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
    </MetrikResponsiveSheet>
  );
}
