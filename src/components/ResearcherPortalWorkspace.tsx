'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import {
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  DollarSign,
  ExternalLink,
  FileSearch,
  FilterX,
  GraduationCap,
  KeyRound,
  Languages,
  Lock,
  Megaphone,
  Plus,
  Receipt,
  Search,
  ShieldCheck,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import {
  canViewProfessorFinancialInvestment,
  scrubMonetaryMentions,
} from '@/lib/roleAccessMatrix';
import {
  CANONICAL_FACULTIES,
  extractArticleServiceActionRequired,
  isTerminalRejectedServiceStatus,
  normalizeCanonicalFaculty,
  resolveAssignedProfessional,
  type QuartileType,
  type ScientificArticle,
} from '@/lib/articlesTypesAndConstants';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Input,
  Label,
  MetrikActiveFilterBar,
  MetrikKpiStrip,
  MetrikLoadingState,
  MetrikResponsiveSheet,
  MetrikScrollableTabsList,
  MetrikSectionCard,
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

const JournalPredatoryChecker = dynamic(
  () => import('@/components/JournalPredatoryChecker'),
  { loading: () => <MetrikLoadingState kpiCount={3} rows={4} /> },
);

export interface Props {
  embeddedEmail?: string;
  embeddedDocId?: string;
  embeddedName?: string;
}

type AuthTab = 'fast' | 'code' | 'login' | 'register';
type InitialServiceType =
  | 'NONE'
  | 'SIMILITUD'
  | 'TRADUCCION'
  | 'APC'
  | 'REPORTE_METRIK';
type ActiveServiceType =
  | 'REVISTA'
  | 'SIMILITUD'
  | 'TRADUCCION'
  | 'APC'
  | 'REPORTE_METRIK';
type ExpedienteFilter = 'ALL' | 'EN_GESTION' | 'REPORTADOS' | 'CON_INVERSION';
type LookupDialogMode = 'article' | 'journal' | null;

interface ResearcherProfile {
  id?: string | null;
  foundInDb?: boolean;
  docId?: string;
  name?: string;
  email?: string;
  campus?: 'Barranquilla' | 'Cúcuta';
  faculty?: string;
  program?: string;
  groupCode?: string;
  groupName?: string;
  mincienciasCategory?: string;
  assignedProfessionalName?: string;
  assignedProfessionalEmail?: string;
  assignedArea?: string;
}

const FILE_INPUT_CLASS =
  'cursor-pointer file:mr-2.5 file:rounded-md file:border-0 file:bg-primary-soft file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-fg';

const PORTAL_STATUS_LABELS: Record<string, string> = {
  NO_SOLICITADO: 'No solicitado',
  NO_REPORTADO: 'Sin reportar',
  SOLICITADO: 'Solicitado',
  EN_REVISION: 'En revisión',
  DEVUELTO_FORMAL: 'Devuelto (ajuste formal)',
  REQUIERE_AJUSTES: 'Requiere ajustes (>20%)',
  APROBADO: 'Aprobado (≤20%)',
  RECHAZADO_MAX_INTENTOS: 'Rechazado (máx. 3 intentos)',
  RECHAZADO_PUBLICACIONES: 'Rechazado por Publicaciones',
  COTIZANDO_ENAGO: 'Cotizando ENAGO',
  PENDIENTE_VOBO_DIRECCION: 'Pendiente VoBo Dirección',
  DEVUELTA_CORRECCION: 'Devuelta para subsanar',
  APROBADA_DIRECCION: 'Aprobada Dirección',
  RECHAZADA_PUBLICACIONES: 'Rechazada por Publicaciones',
  RECHAZADA_DIRECCION: 'Rechazada por Dirección',
  EN_TRADUCCION_PROVEEDOR: 'En traducción ENAGO',
  ENTREGADA_AUTOR: 'Entregada al autor',
  REQUIERE_AJUSTE_PROVEEDOR: 'En ajuste proveedor',
  FINALIZADA: 'Finalizada',
  EN_REVISION_PUBLICACIONES: 'En revisión Publicaciones',
  EN_REVISION_PROYECTOS: 'En revisión Proyectos',
  PENDIENTE_AUTORIZACION_VICERRECTORIA: 'Pendiente Vicerrectoría',
  EN_GESTION_PAGO_TESORERIA: 'En gestión Tesorería',
  PAGADO: 'Pagado',
  DEVUELTO_CORRECCION: 'Devuelto para subsanar',
  RECHAZADO: 'Rechazado',
  RECIBIDA: 'Recibida',
  OBSERVADA: 'Observada (por subsanar)',
  VALIDADA: 'Validada',
  REPORTADA_METRIK: 'Reportada Metri-K',
};

function formatPortalStatus(status?: string | null): string {
  if (!status) return 'Sin iniciar';
  const key = status.trim().toUpperCase();
  if (PORTAL_STATUS_LABELS[key]) return PORTAL_STATUS_LABELS[key];
  return status.replace(/_/g, ' ');
}

function resolveSimilarityTone(status: string): MetrikBadgeTone {
  if (status === 'APROBADO') return 'success';
  if (status === 'DEVUELTO_FORMAL' || status === 'REQUIERE_AJUSTES') {
    return 'warning';
  }
  if (
    status === 'RECHAZADO_MAX_INTENTOS' ||
    status === 'RECHAZADO_PUBLICACIONES'
  ) {
    return 'danger';
  }
  if (status === 'SOLICITADO' || status === 'EN_REVISION') return 'info';
  return 'neutral';
}

function resolveTranslationTone(status: string): MetrikBadgeTone {
  if (status === 'FINALIZADA' || status === 'ENTREGADA_AUTOR') return 'success';
  if (
    status === 'DEVUELTA_CORRECCION' ||
    status === 'REQUIERE_AJUSTE_PROVEEDOR'
  ) {
    return 'warning';
  }
  if (
    status === 'RECHAZADA_DIRECCION' ||
    status === 'RECHAZADA_PUBLICACIONES'
  ) {
    return 'danger';
  }
  if (status !== 'NO_SOLICITADO') return 'info';
  return 'neutral';
}

function resolveApcTone(status: string): MetrikBadgeTone {
  if (status === 'PAGADO') return 'success';
  if (status === 'RECHAZADO') return 'danger';
  if (status === 'DEVUELTO_CORRECCION') return 'warning';
  if (status !== 'NO_SOLICITADO') return 'info';
  return 'neutral';
}

function resolveReportTone(active: boolean, status: string): MetrikBadgeTone {
  if (!active) return 'neutral';
  if (status === 'VALIDADA' || status === 'REPORTADA_METRIK') return 'success';
  if (status === 'OBSERVADA') return 'warning';
  return 'info';
}

function getServiceLabel(service: ActiveServiceType): string {
  switch (service) {
    case 'REVISTA':
      return 'Evaluador de Idoneidad Editorial (15 criterios)';
    case 'SIMILITUD':
      return 'Revisión de Similitud (Compilatio / iThenticate)';
    case 'TRADUCCION':
      return 'Traducción y Edición Científica (ENAGO)';
    case 'APC':
      return 'Solicitud y Soportes de Pago APC';
    case 'REPORTE_METRIK':
      return 'Notificación de Publicación y Metas Metri-K';
  }
}

export default function ResearcherPortalWorkspace({
  embeddedEmail = '',
  embeddedDocId = '',
  embeddedName = '',
}: Props) {
  const { profile } = useAuth();
  const canSeeMoney = canViewProfessorFinancialInvestment(profile?.role, profile?.email);
  const isEmbedded = Boolean(embeddedEmail || embeddedDocId);

  const [authTab, setAuthTab] = useState<AuthTab>('fast');
  const [lookupDocId, setLookupDocId] = useState(embeddedDocId);
  const [lookupEmail, setLookupEmail] = useState(embeddedEmail);
  const [lookupCode, setLookupCode] = useState('');

  // Account login / registration state (Decision A1)
  const [accEmail, setAccEmail] = useState('');
  const [accPassword, setAccPassword] = useState('');
  const [accFullName, setAccFullName] = useState('');
  const [accDocId, setAccDocId] = useState('');
  const [authMsg, setAuthMsg] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  // Loaded researcher & articles
  const [loading, setLoading] = useState(false);
  const [researcher, setResearcher] = useState<ResearcherProfile | null>(null);
  const [articles, setArticles] = useState<ScientificArticle[]>([]);
  const [groups, setGroups] = useState<Array<{ code: string; name: string }>>(
    [],
  );
  const [bannerMsg, setBannerMsg] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [statusFilter, setStatusFilter] = useState<ExpedienteFilter>('ALL');

  // Responsive Sheets & Metadata Lookup Dialog
  const [showNewArticleModal, setShowNewArticleModal] = useState(false);
  const [showQuickJournalChecker, setShowQuickJournalChecker] = useState(false);
  const [activeServiceModal, setActiveServiceModal] = useState<{
    article: ScientificArticle;
    service: ActiveServiceType;
  } | null>(null);

  const [lookupDialogMode, setLookupDialogMode] =
    useState<LookupDialogMode>(null);
  const [lookupDialogQuery, setLookupDialogQuery] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);

  // New Article Form State (entered ONCE)
  const [form, setForm] = useState({
    docId: '',
    authorName: '',
    authorEmail: '',
    scopusAuthorId: '',
    orcid: '',
    cvlac: '',
    googleScholar: '',
    campus: 'Barranquilla' as 'Barranquilla' | 'Cúcuta',
    faculty: CANONICAL_FACULTIES[0] || 'Ciencias de la Salud',
    program: '',
    researchCenter: '',
    groupCode: '',
    groupName: '',
    mincienciasCategory: '',
    authorRoleInArticle: 'Autor principal',
    authorFunction: 'Profesor Investigador',
    correspondingAuthorName: '',
    correspondingAuthorIsUSB: true,
    nationalLeadership: true,
    internationalCoauthorship: false,
    internationalLeadership: false,
    coauthorsText: '',
    hasStudentCoauthors: false,
    studentNames: '',
    studentPrograms: '',
    hasProject: false,
    projectName: '',
    fundingEntity: 'Universidad Simón Bolívar',
    fundingType: 'Interna',
    title: '',
    language: 'Inglés',
    journalName: '',
    publisher: '',
    issn: '',
    journalCountry: '',
    journalUrl: '',
    indexing: 'Scopus',
    quartile: 'Q1' as QuartileType,
    isOpenAccess: true,
    usesConsorcioColombia: false,
    initialService: 'NONE' as InitialServiceType,
    translationServiceType: 'Traducción + Edición',
    articleStage: 'PUBLICADO',
    doi: '',
    publicUrl: '',
    eidScopus: '',
    volume: '',
    invoiceNumber: '',
    currency: 'USD',
    invoiceAmountOriginal: '',
    serviceNotes: '',
  });

  const [uploadingField, setUploadingField] = useState<string | null>(null);
  const [uploadedFiles, setUploadedFiles] = useState<
    Record<string, { url: string; fileName: string }>
  >({});
  const [submitting, setSubmitting] = useState(false);

  // Service modal fields
  const [svcNotes, setSvcNotes] = useState('');
  const [svcTransType, setSvcTransType] = useState('Traducción + Edición');
  const [svcInvoiceNum, setSvcInvoiceNum] = useState('');
  const [svcCurrency, setSvcCurrency] = useState('USD');
  const [svcInvoiceAmount, setSvcInvoiceAmount] = useState('');
  const [svcPublisher, setSvcPublisher] = useState('');
  const [svcStage, setSvcStage] = useState('PUBLICADO');
  const [svcYear, setSvcYear] = useState(String(new Date().getFullYear()));
  const [svcMonth, setSvcMonth] = useState('');
  const [svcVolume, setSvcVolume] = useState('');
  const [svcDoi, setSvcDoi] = useState('');
  const [svcPublicUrl, setSvcPublicUrl] = useState('');
  const [svcEid, setSvcEid] = useState('');
  const [svcBonga, setSvcBonga] = useState('');

  const performLookup = useCallback(
    async (docToSearch: string, emailToSearch: string) => {
      const d = docToSearch.trim();
      const m = emailToSearch.trim().toLowerCase();
      if (!d && !m) {
        setBannerMsg({
          type: 'err',
          text: 'Ingrese su número de Cédula o correo institucional @unisimon.edu.co.',
        });
        return;
      }
      setLoading(true);
      setBannerMsg(null);
      try {
        const res = await fetch(
          `/api/public/researcher-portal?doc_id=${encodeURIComponent(d)}&email=${encodeURIComponent(m)}`,
        );
        const data: {
          error?: string;
          researcher?: ResearcherProfile;
          articles?: ScientificArticle[];
          groups?: Array<{ code: string; name: string }>;
        } = await res.json();
        if (!res.ok || !data.researcher) {
          setBannerMsg({
            type: 'err',
            text: data.error || 'Error al consultar investigador.',
          });
          return;
        }
        const r = data.researcher;
        const normalizedFac = r.faculty
          ? normalizeCanonicalFaculty(r.faculty)
          : CANONICAL_FACULTIES[0] || 'Ciencias de la Salud';
        setResearcher(r);
        setArticles(data.articles || []);
        setGroups(data.groups || []);
        setStatusFilter('ALL');
        setForm((prev) => ({
          ...prev,
          docId: r.docId || d,
          authorName: r.name || embeddedName || prev.authorName,
          authorEmail: r.email || m || prev.authorEmail,
          campus: r.campus === 'Cúcuta' ? 'Cúcuta' : 'Barranquilla',
          faculty: normalizedFac,
          program: r.program || '',
          groupCode: r.groupCode || '',
          groupName: r.groupName || '',
          mincienciasCategory: r.mincienciasCategory || '',
          correspondingAuthorName: r.name || embeddedName || '',
        }));
      } catch {
        setBannerMsg({
          type: 'err',
          text: 'Error de red al conectar con la base de investigadores.',
        });
      } finally {
        setLoading(false);
      }
    },
    [embeddedName],
  );

  useEffect(() => {
    if (!isEmbedded || (!embeddedDocId && !embeddedEmail)) return;
    const cleanMail = embeddedEmail.endsWith('@docentes.unisimon.edu.co')
      ? ''
      : embeddedEmail;
    const timer = window.setTimeout(() => {
      void performLookup(embeddedDocId, cleanMail);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [isEmbedded, embeddedDocId, embeddedEmail, performLookup]);

  const handleCodeSearch = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const cleanCode = lookupCode.trim();
    if (!cleanCode) return;
    setLoading(true);
    setBannerMsg(null);
    try {
      const res = await fetch(
        `/api/public/researcher-portal?code=${encodeURIComponent(cleanCode)}`,
      );
      const data: { articles?: ScientificArticle[] } = await res.json();
      if (data.articles && data.articles.length > 0) {
        const first = data.articles[0];
        setArticles(data.articles);
        setStatusFilter('ALL');
        setResearcher({
          foundInDb: true,
          docId: first.docId,
          name: first.authorName,
          email: first.authorEmail,
          campus: first.campus,
          faculty: first.faculty,
          program: first.program,
          groupCode: first.groupCode,
          groupName: first.groupName,
          assignedProfessionalName: first.assignedProfessionalName,
          assignedProfessionalEmail: first.assignedProfessionalEmail,
          assignedArea: first.assignedArea,
        });
      } else {
        setBannerMsg({
          type: 'err',
          text: `No se encontró ningún expediente con código ${cleanCode.toUpperCase()}.`,
        });
      }
    } catch {
      setBannerMsg({
        type: 'err',
        text: 'Error de conexión al consultar el código del expediente.',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleAccountLogin = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthMsg(null);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword({
      email: accEmail.trim().toLowerCase(),
      password: accPassword,
    });
    setAuthBusy(false);
    if (error) {
      setAuthMsg({ type: 'err', text: 'Correo o contraseña incorrectos.' });
      return;
    }
    window.location.href = '/articulos';
  };

  const handleAccountRegister = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthMsg(null);
    try {
      const res = await fetch('/api/public/researcher-portal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'register_account',
          email: accEmail,
          password: accPassword,
          fullName: accFullName,
          docId: accDocId,
        }),
      });
      const data: { error?: string; message?: string } = await res.json();
      if (!res.ok) {
        setAuthMsg({
          type: 'err',
          text: data.error || 'No se pudo crear la cuenta.',
        });
      } else {
        const msg =
          data.message ||
          'Cuenta docente creada. Ahora puede iniciar sesión con su clave.';
        setAuthMsg({ type: 'ok', text: msg });
        toast.success(msg);
        setAuthTab('login');
      }
    } catch {
      setAuthMsg({
        type: 'err',
        text: 'Error de conexión al registrar la cuenta.',
      });
    } finally {
      setAuthBusy(false);
    }
  };

  const uploadFile = async (
    fieldKey: string,
    file: File,
    articleCode = 'borrador',
  ) => {
    setUploadingField(fieldKey);
    try {
      const fd = new FormData();
      fd.append('article_code', articleCode);
      fd.append('kind', fieldKey);
      fd.append('file', file);
      const res = await fetch('/api/public/researcher-portal', {
        method: 'POST',
        body: fd,
      });
      const data: { error?: string; url?: string; fileName?: string } =
        await res.json();
      if (!res.ok || !data.url || !data.fileName) {
        toast.error(data.error || 'Error al subir archivo.');
        return;
      }
      const uploadedUrl = data.url;
      const uploadedName = data.fileName;
      setUploadedFiles((prev) => ({
        ...prev,
        [fieldKey]: { url: uploadedUrl, fileName: uploadedName },
      }));
      toast.success(`Archivo adjuntado: ${uploadedName}`);
    } catch {
      toast.error('Error de red al subir el soporte documental.');
    } finally {
      setUploadingField(null);
    }
  };

  const executeArticleMetadataLookup = async (rawQuery: string) => {
    const clean = rawQuery.trim();
    if (!clean) return;
    setLookupBusy(true);
    try {
      const res = await fetch(
        `/api/live-sync?action=lookup-article&query=${encodeURIComponent(clean)}`,
      );
      const meta: {
        found?: boolean;
        title?: string;
        journalName?: string;
        publisher?: string;
        issn?: string;
        quartile?: QuartileType;
        doi?: string;
        eid?: string;
      } = await res.json();
      if (!res.ok || !meta.found) {
        toast.error('No se encontró ese DOI o EID en Scopus ni Crossref.');
        return;
      }
      setForm((prev) => ({
        ...prev,
        title: meta.title || prev.title,
        journalName: meta.journalName || prev.journalName,
        publisher: meta.publisher || prev.publisher,
        issn: meta.issn || prev.issn,
        quartile: (meta.quartile || prev.quartile) as QuartileType,
        doi:
          meta.doi ||
          (clean.startsWith('10.') ? clean : prev.doi),
        eidScopus:
          meta.eid ||
          (clean.startsWith('2-s2.0-') ? clean : prev.eidScopus),
      }));
      setLookupDialogMode(null);
      toast.success(
        'Metadatos del artículo autocompletados desde Scopus / Crossref.',
      );
    } catch {
      toast.error('Error de conexión al consultar Scopus / Crossref.');
    } finally {
      setLookupBusy(false);
    }
  };

  const executeJournalMetadataLookup = async (rawQuery: string) => {
    const clean = rawQuery.trim();
    if (!clean) return;
    setLookupBusy(true);
    try {
      const res = await fetch(
        `/api/live-sync?action=lookup-journal&query=${encodeURIComponent(clean)}`,
      );
      const jMeta: {
        found?: boolean;
        title?: string;
        publisher?: string;
        issnOnline?: string;
        issnPrint?: string;
        quartile?: QuartileType;
        openAccess?: boolean;
        scopusUrl?: string;
      } = await res.json();
      if (!res.ok || !jMeta.found) {
        toast.error('No se encontró esa revista en Scopus / OpenAlex.');
        return;
      }
      setForm((prev) => ({
        ...prev,
        journalName: jMeta.title || prev.journalName,
        publisher: jMeta.publisher || prev.publisher,
        issn: jMeta.issnOnline || jMeta.issnPrint || prev.issn,
        quartile: (jMeta.quartile || prev.quartile) as QuartileType,
        isOpenAccess: Boolean(jMeta.openAccess),
        journalUrl: jMeta.scopusUrl || prev.journalUrl,
      }));
      setLookupDialogMode(null);
      toast.success('Revista verificada y autocompletada desde Scopus.');
    } catch {
      toast.error('Error de conexión al verificar la revista.');
    } finally {
      setLookupBusy(false);
    }
  };

  const handleLookupDialogSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (lookupDialogMode === 'article') {
      void executeArticleMetadataLookup(lookupDialogQuery);
    } else if (lookupDialogMode === 'journal') {
      void executeJournalMetadataLookup(lookupDialogQuery);
    }
  };

  const handleCreateArticle = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitting(true);
    setBannerMsg(null);
    try {
      const payload = {
        action: 'create_article',
        researcherId: researcher?.id || null,
        ...form,
        initialService:
          form.initialService === 'NONE' ? '' : form.initialService,
        manuscriptUrl: uploadedFiles.manuscript?.url,
        manuscriptName: uploadedFiles.manuscript?.fileName,
        acceptanceLetterUrl: uploadedFiles.acceptance_letter?.url,
        acceptanceLetterName: uploadedFiles.acceptance_letter?.fileName,
        invoiceFileUrl: uploadedFiles.apc_invoice?.url,
        invoiceFileName: uploadedFiles.apc_invoice?.fileName,
        pg01TransferFileUrl: uploadedFiles.pg01_transfer?.url,
        pg01TransferFileName: uploadedFiles.pg01_transfer?.fileName,
        publishedPdfUrl: uploadedFiles.published_pdf?.url,
        publishedPdfName: uploadedFiles.published_pdf?.fileName,
      };
      const res = await fetch('/api/public/researcher-portal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data: { error?: string; article?: ScientificArticle } =
        await res.json();
      if (!res.ok || !data.article) {
        toast.error(data.error || 'Error al radicar el artículo.');
        return;
      }
      const created = data.article;
      setArticles((prev) => [created, ...prev]);
      setShowNewArticleModal(false);
      setUploadedFiles({});
      const successText = `Expediente ${created.articleCode} creado exitosamente. Asignado a ${created.assignedProfessionalName} (${created.assignedArea}).`;
      setBannerMsg({ type: 'ok', text: successText });
      toast.success(`Expediente ${created.articleCode} radicado.`);
    } catch {
      toast.error('Error de conexión al radicar el expediente.');
    } finally {
      setSubmitting(false);
    }
  };

  const openServiceAction = (
    article: ScientificArticle,
    service: ActiveServiceType,
  ) => {
    if (
      service === 'SIMILITUD' &&
      isTerminalRejectedServiceStatus('SIMILITUD', article.similarityService?.status)
    ) {
      return;
    }
    if (
      service === 'TRADUCCION' &&
      isTerminalRejectedServiceStatus('TRADUCCION', article.translationService?.status)
    ) {
      return;
    }
    if (
      service === 'APC' &&
      isTerminalRejectedServiceStatus('APC', article.apcService?.status)
    ) {
      return;
    }
    setUploadedFiles({});
    setSvcNotes('');
    setSvcTransType(
      article.translationService?.serviceType || 'Traducción + Edición',
    );
    setSvcPublisher(
      article.apcService?.beneficiaryPublisher ||
        article.publisher ||
        article.journalName,
    );
    setSvcInvoiceNum(article.apcService?.invoiceNumber || '');
    setSvcCurrency(article.apcService?.currency || 'USD');
    setSvcInvoiceAmount(
      canSeeMoney && article.apcService?.invoiceAmountOriginal
        ? String(article.apcService.invoiceAmountOriginal)
        : '',
    );
    setSvcStage(
      article.publicationReport?.articleStage === 'EN_PREPARACION'
        ? 'PUBLICADO'
        : article.publicationReport?.articleStage || 'PUBLICADO',
    );
    setSvcYear(
      String(article.publicationReport?.publicationYear || article.year),
    );
    setSvcMonth(article.publicationReport?.publicationMonth || '');
    setSvcVolume(article.publicationReport?.volume || '');
    setSvcDoi(article.publicationReport?.doi || '');
    setSvcPublicUrl(article.publicationReport?.publicUrl || '');
    setSvcEid(article.publicationReport?.eidScopus || '');
    setSvcBonga(article.publicationReport?.bongaRepositoryUrl || '');
    setActiveServiceModal({ article, service });
  };

  const handleSubmitServiceOnExisting = async (
    e: FormEvent<HTMLFormElement>,
  ) => {
    e.preventDefault();
    if (!activeServiceModal) return;
    setSubmitting(true);
    try {
      const { article, service } = activeServiceModal;
      const body: Record<string, unknown> = {
        action: 'activate_or_update_service',
        articleId: article.id,
        service,
        authorNotes: svcNotes,
        observations: svcNotes,
      };
      if (service === 'SIMILITUD') {
        body.manuscriptUrl = uploadedFiles.svc_manuscript?.url;
        body.manuscriptName = uploadedFiles.svc_manuscript?.fileName;
      } else if (service === 'TRADUCCION') {
        body.serviceType = svcTransType;
        body.manuscriptUrl = uploadedFiles.svc_manuscript?.url;
        body.manuscriptName = uploadedFiles.svc_manuscript?.fileName;
      } else if (service === 'APC') {
        body.beneficiaryPublisher = svcPublisher;
        body.invoiceNumber = svcInvoiceNum;
        body.currency = svcCurrency;
        body.invoiceAmountOriginal = svcInvoiceAmount;
        body.acceptanceLetterUrl = uploadedFiles.svc_acceptance?.url;
        body.acceptanceLetterName = uploadedFiles.svc_acceptance?.fileName;
        body.invoiceFileUrl = uploadedFiles.svc_invoice?.url;
        body.invoiceFileName = uploadedFiles.svc_invoice?.fileName;
        body.pg01TransferFileUrl = uploadedFiles.svc_pg01?.url;
        body.pg01TransferFileName = uploadedFiles.svc_pg01?.fileName;
      } else if (service === 'REPORTE_METRIK') {
        body.articleStage = svcStage;
        body.publicationYear = svcYear;
        body.publicationMonth = svcMonth;
        body.volume = svcVolume;
        body.doi = svcDoi;
        body.publicUrl = svcPublicUrl;
        body.eidScopus = svcEid;
        body.bongaRepositoryUrl = svcBonga;
        body.publishedPdfUrl = uploadedFiles.svc_pdf?.url;
        body.publishedPdfName = uploadedFiles.svc_pdf?.fileName;
      }

      const res = await fetch('/api/public/researcher-portal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data: { error?: string; article?: ScientificArticle } =
        await res.json();
      if (!res.ok || !data.article) {
        toast.error(data.error || 'Error al actualizar el servicio.');
        return;
      }
      const updated = data.article;
      setArticles((prev) =>
        prev.map((a) => (a.id === updated.id ? updated : a)),
      );
      setActiveServiceModal(null);
      const msg = `Solicitud actualizada en el expediente ${updated.articleCode} sin volver a diligenciar datos del artículo.`;
      setBannerMsg({ type: 'ok', text: msg });
      toast.success(`Solicitud radicada en ${updated.articleCode}.`);
    } catch {
      toast.error('Error de conexión al actualizar el servicio.');
    } finally {
      setSubmitting(false);
    }
  };

  const facultyOptions = useMemo(() => {
    if (form.faculty && !CANONICAL_FACULTIES.includes(form.faculty)) {
      return [form.faculty, ...CANONICAL_FACULTIES];
    }
    return CANONICAL_FACULTIES;
  }, [form.faculty]);

  const liveAssignedPreview = resolveAssignedProfessional(
    form.faculty,
    form.campus,
  );

  // Single-pass KPI calculation (Vercel Best Practices: js-combine-iterations)
  const stats = useMemo(() => {
    let activeServices = 0;
    let reportedPublished = 0;
    let withInvestment = 0;
    let q1q2 = 0;
    let simApproved = 0;
    let totalUsd = 0;
    let totalCop = 0;

    for (const art of articles) {
      if (art.quartile === 'Q1' || art.quartile === 'Q2') q1q2 += 1;
      if (art.similarityService.status === 'APROBADO') simApproved += 1;

      const inProgress =
        (art.similarityService.active &&
          art.similarityService.status !== 'APROBADO') ||
        (art.translationService.active &&
          art.translationService.status !== 'FINALIZADA') ||
        (art.apcService.active && art.apcService.status !== 'PAGADO');
      if (inProgress) activeServices += 1;

      if (art.publicationReport.active) reportedPublished += 1;

      const usd = Number(art.translationCostUSD || 0);
      const cop = Number(art.apcCostCOP || 0);
      totalUsd += usd;
      totalCop += cop;
      if (usd > 0 || cop > 0) withInvestment += 1;
    }

    return {
      total: articles.length,
      activeServices,
      reportedPublished,
      withInvestment,
      q1q2,
      simApproved,
      totalUsd,
      totalCop,
    };
  }, [articles]);

  const kpiItems = useMemo<MetrikKpiItem[]>(() => {
    const investmentMain =
      stats.totalCop > 0
        ? `$${stats.totalCop.toLocaleString('es-CO')} COP`
        : stats.totalUsd > 0
          ? `$${stats.totalUsd.toLocaleString('en-US')} USD`
          : '$0';

    const investmentHint =
      stats.totalCop > 0 && stats.totalUsd > 0
        ? `+ $${stats.totalUsd.toLocaleString('en-US')} USD en ENAGO`
        : stats.withInvestment > 0
          ? `${stats.withInvestment} expediente(s) con apoyo`
          : 'Sin costo financiero acumulado';

    return [
      {
        id: 'total_expedientes',
        label: 'Expedientes Registrados',
        value: stats.total,
        hint:
          stats.q1q2 > 0
            ? `${stats.q1q2} en cuartiles Q1 / Q2`
            : 'Expediente maestro único',
        icon: <BookOpen aria-hidden="true" />,
        active: statusFilter === 'ALL',
        onClick: () => setStatusFilter('ALL'),
      },
      {
        id: 'en_gestion',
        label: 'Servicios en Trámite',
        value: stats.activeServices,
        hint: `${stats.simApproved} similitud aprobada`,
        icon: <Clock aria-hidden="true" />,
        active: statusFilter === 'EN_GESTION',
        onClick: () =>
          setStatusFilter((prev) =>
            prev === 'EN_GESTION' ? 'ALL' : 'EN_GESTION',
          ),
      },
      {
        id: 'reportados_metrik',
        label: 'Publicación / Metri-K',
        value: stats.reportedPublished,
        hint: 'Postulados, aceptados o indexados',
        icon: <Megaphone aria-hidden="true" />,
        active: statusFilter === 'REPORTADOS',
        onClick: () =>
          setStatusFilter((prev) =>
            prev === 'REPORTADOS' ? 'ALL' : 'REPORTADOS',
          ),
      },
      ...(canSeeMoney
        ? [
            {
              id: 'inversion_acumulada',
              label: 'Inversión Institucional',
              value: investmentMain,
              hint: investmentHint,
              icon: <DollarSign aria-hidden="true" />,
              active: statusFilter === 'CON_INVERSION',
              onClick: () =>
                setStatusFilter((prev) =>
                  prev === 'CON_INVERSION' ? 'ALL' : 'CON_INVERSION',
                ),
            },
          ]
        : []),
    ];
  }, [stats, statusFilter, canSeeMoney]);

  const filteredArticles = useMemo(() => {
    if (statusFilter === 'ALL') return articles;
    return articles.filter((art) => {
      if (statusFilter === 'EN_GESTION') {
        return (
          (art.similarityService.active &&
            art.similarityService.status !== 'APROBADO') ||
          (art.translationService.active &&
            art.translationService.status !== 'FINALIZADA') ||
          (art.apcService.active && art.apcService.status !== 'PAGADO')
        );
      }
      if (statusFilter === 'REPORTADOS') {
        return art.publicationReport.active;
      }
      if (statusFilter === 'CON_INVERSION') {
        return (
          Number(art.translationCostUSD || 0) > 0 ||
          Number(art.apcCostCOP || 0) > 0
        );
      }
      return true;
    });
  }, [articles, statusFilter]);

  const filterSummaryLabel = useMemo(() => {
    if (statusFilter === 'EN_GESTION') {
      return `Mostrando ${filteredArticles.length} de ${articles.length} expedientes con servicios editoriales en trámite.`;
    }
    if (statusFilter === 'REPORTADOS') {
      return `Mostrando ${filteredArticles.length} de ${articles.length} expedientes con reporte de publicación Metri-K.`;
    }
    if (statusFilter === 'CON_INVERSION') {
      return `Mostrando ${filteredArticles.length} de ${articles.length} expedientes con inversión institucional (ENAGO / APC).`;
    }
    return '';
  }, [statusFilter, filteredArticles.length, articles.length]);

  return (
    <div className="w-full max-w-full min-w-0 space-y-4 sm:space-y-6">
      {/* Estado de carga inicial en modo embebido */}
      {isEmbedded && loading && !researcher ? (
        <MetrikLoadingState kpiCount={4} rows={3} />
      ) : null}

      {/* Panel de Identificación Híbrida (solo en portal público cuando no está embebido) */}
      {!isEmbedded && !researcher ? (
        <MetrikSectionCard
          eyebrow="ACCESO UNIFICADO · INVESTIGADORES UNISIMÓN"
          title="Identificación del Investigador o Consulta de Expediente"
          description="Ingrese con su cédula o correo institucional para cargar automáticamente su perfil, consulte por código ART o acceda con clave docente."
        >
          <Tabs
            value={authTab}
            onValueChange={(next) => {
              setAuthTab(next as AuthTab);
              setAuthMsg(null);
            }}
            className="w-full min-w-0 space-y-4"
          >
            <MetrikScrollableTabsList>
              <TabsTrigger value="fast" className="gap-1.5">
                <UserCheck className="size-4 shrink-0" aria-hidden="true" />
                <span>Ingreso Ágil (Cédula / Correo)</span>
              </TabsTrigger>
              <TabsTrigger value="code" className="gap-1.5">
                <Search className="size-4 shrink-0" aria-hidden="true" />
                <span>Consultar Código ART</span>
              </TabsTrigger>
              <TabsTrigger value="login" className="gap-1.5">
                <Lock className="size-4 shrink-0" aria-hidden="true" />
                <span>Iniciar Sesión con Clave</span>
              </TabsTrigger>
              <TabsTrigger value="register" className="gap-1.5">
                <KeyRound className="size-4 shrink-0" aria-hidden="true" />
                <span>Crear Cuenta Docente</span>
              </TabsTrigger>
            </MetrikScrollableTabsList>

            <TabsContent value="fast" className="pt-1">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void performLookup(lookupDocId, lookupEmail);
                }}
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 items-end min-w-0"
              >
                <div className="space-y-1.5 min-w-0">
                  <Label htmlFor="portal-fast-docid">
                    Número de Cédula (Autocompleta BD)
                  </Label>
                  <Input
                    id="portal-fast-docid"
                    value={lookupDocId}
                    onChange={(e) => setLookupDocId(e.target.value)}
                    placeholder="Ej: 72239372"
                    inputMode="numeric"
                    className="font-mono tabular-nums"
                  />
                </div>
                <div className="space-y-1.5 min-w-0">
                  <Label htmlFor="portal-fast-email">
                    Correo Institucional (@unisimon.edu.co)
                  </Label>
                  <Input
                    id="portal-fast-email"
                    type="email"
                    value={lookupEmail}
                    onChange={(e) => setLookupEmail(e.target.value)}
                    placeholder="nombre.apellido@unisimon.edu.co"
                  />
                </div>
                <Button
                  type="submit"
                  variant="primary"
                  loading={loading}
                  disabled={loading}
                  fullWidth
                >
                  {loading ? 'Consultando BD...' : 'Ingresar a Mis Artículos'}
                </Button>
              </form>
            </TabsContent>

            <TabsContent value="code" className="pt-1">
              <form
                onSubmit={handleCodeSearch}
                className="flex flex-col sm:flex-row sm:items-end gap-3 min-w-0"
              >
                <div className="flex-1 min-w-0 space-y-1.5">
                  <Label htmlFor="portal-lookup-code">
                    Código Único del Expediente de Artículo
                  </Label>
                  <Input
                    id="portal-lookup-code"
                    value={lookupCode}
                    onChange={(e) => setLookupCode(e.target.value)}
                    placeholder="Ej: ART-2026-0001"
                    className="font-mono tabular-nums"
                  />
                </div>
                <Button
                  type="submit"
                  variant="primary"
                  loading={loading}
                  disabled={loading || !lookupCode.trim()}
                  className="w-full sm:w-auto shrink-0"
                >
                  Consultar Estado
                </Button>
              </form>
            </TabsContent>

            <TabsContent value="login" className="pt-1">
              <form
                onSubmit={handleAccountLogin}
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 items-end min-w-0"
              >
                <div className="space-y-1.5 min-w-0">
                  <Label htmlFor="portal-login-email" required>
                    Correo Institucional
                  </Label>
                  <Input
                    id="portal-login-email"
                    type="email"
                    required
                    value={accEmail}
                    onChange={(e) => setAccEmail(e.target.value)}
                    placeholder="investigador@unisimon.edu.co"
                  />
                </div>
                <div className="space-y-1.5 min-w-0">
                  <Label htmlFor="portal-login-password" required>
                    Contraseña
                  </Label>
                  <Input
                    id="portal-login-password"
                    type="password"
                    required
                    value={accPassword}
                    onChange={(e) => setAccPassword(e.target.value)}
                    placeholder="Ingrese su contraseña"
                  />
                </div>
                <Button
                  type="submit"
                  variant="primary"
                  loading={authBusy}
                  disabled={authBusy}
                  fullWidth
                >
                  {authBusy ? 'Validando...' : 'Iniciar Sesión'}
                </Button>
              </form>
            </TabsContent>

            <TabsContent value="register" className="pt-1">
              <form
                onSubmit={handleAccountRegister}
                className="space-y-3 min-w-0"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                  <div className="space-y-1.5 min-w-0">
                    <Label htmlFor="portal-reg-name" required>
                      Nombre Completo
                    </Label>
                    <Input
                      id="portal-reg-name"
                      required
                      value={accFullName}
                      onChange={(e) => setAccFullName(e.target.value)}
                      placeholder="Nombre y Apellidos"
                    />
                  </div>
                  <div className="space-y-1.5 min-w-0">
                    <Label htmlFor="portal-reg-docid" required>
                      Cédula
                    </Label>
                    <Input
                      id="portal-reg-docid"
                      required
                      value={accDocId}
                      onChange={(e) => setAccDocId(e.target.value)}
                      placeholder="Documento sin puntos"
                      inputMode="numeric"
                      className="font-mono tabular-nums"
                    />
                  </div>
                  <div className="space-y-1.5 min-w-0">
                    <Label htmlFor="portal-reg-email" required>
                      Correo @unisimon.edu.co
                    </Label>
                    <Input
                      id="portal-reg-email"
                      type="email"
                      required
                      value={accEmail}
                      onChange={(e) => setAccEmail(e.target.value)}
                      placeholder="docente@unisimon.edu.co"
                    />
                  </div>
                  <div className="space-y-1.5 min-w-0">
                    <Label htmlFor="portal-reg-password" required>
                      Crear Contraseña
                    </Label>
                    <Input
                      id="portal-reg-password"
                      type="password"
                      required
                      minLength={6}
                      value={accPassword}
                      onChange={(e) => setAccPassword(e.target.value)}
                      placeholder="Mínimo 6 caracteres"
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <Button
                    type="submit"
                    variant="primary"
                    loading={authBusy}
                    disabled={authBusy}
                    className="w-full sm:w-auto"
                  >
                    {authBusy ? 'Creando...' : 'Crear Cuenta Docente'}
                  </Button>
                </div>
              </form>
            </TabsContent>
          </Tabs>

          {authMsg ? (
            <Alert
              tone={authMsg.type === 'ok' ? 'success' : 'danger'}
              className="mt-4"
            >
              <AlertDescription>{authMsg.text}</AlertDescription>
            </Alert>
          ) : null}
        </MetrikSectionCard>
      ) : null}

      {/* Mensajes de estado o confirmación */}
      {bannerMsg ? (
        <Alert tone={bannerMsg.type === 'ok' ? 'success' : 'danger'}>
          <div className="flex items-start justify-between gap-3 w-full min-w-0">
            <AlertDescription className="font-medium break-words">
              {bannerMsg.text}
            </AlertDescription>
            <button
              type="button"
              onClick={() => setBannerMsg(null)}
              aria-label="Cerrar notificación"
              className="inline-flex size-6 shrink-0 items-center justify-center rounded-sm text-fg-subtle hover:bg-surface-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        </Alert>
      ) : null}

      {/* Ficha del Investigador + KPIs + Acciones Rápidas + Expedientes */}
      {researcher ? (
        <div className="space-y-4 sm:space-y-6 min-w-0">
          {/* Ficha Institucional del Investigador */}
          <Card className="w-full max-w-full min-w-0 rounded-xl">
            <CardContent className="p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 min-w-0">
              <div className="min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    tone={researcher.foundInDb ? 'success' : 'warning'}
                    size="sm"
                    dot
                  >
                    {researcher.foundInDb
                      ? 'Investigador Verificado en BD Institucional'
                      : 'Registro Nuevo / Externo'}
                  </Badge>
                  {researcher.mincienciasCategory ? (
                    <Badge tone="info" size="sm">
                      {researcher.mincienciasCategory}
                    </Badge>
                  ) : null}
                  {researcher.campus ? (
                    <Badge tone="neutral" size="sm">
                      Sede {researcher.campus}
                    </Badge>
                  ) : null}
                </div>

                <h2 className="font-display text-lg sm:text-xl font-bold text-fg break-words">
                  {researcher.name || 'Investigador(a) Unisimón'}
                </h2>

                <div className="text-xs sm:text-sm text-fg-muted break-words">
                  <span className="font-mono tabular-nums">
                    CC {researcher.docId || '—'}
                  </span>
                  {researcher.email ? ` · ${researcher.email}` : ''}
                  {researcher.faculty ? ` · ${researcher.faculty}` : ''}
                  {researcher.groupName
                    ? ` · Grupo: ${researcher.groupName}${researcher.groupCode ? ` (${researcher.groupCode})` : ''}`
                    : ''}
                </div>

                {researcher.assignedProfessionalName ? (
                  <div className="inline-flex flex-wrap items-center gap-1.5 text-xs font-medium text-primary">
                    <UserCheck
                      className="size-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span>
                      Profesional de Publicaciones asignado:{' '}
                      <strong className="font-semibold text-fg">
                        {researcher.assignedProfessionalName}
                      </strong>
                      {researcher.assignedProfessionalEmail
                        ? ` (${researcher.assignedProfessionalEmail})`
                        : ''}
                    </span>
                  </div>
                ) : null}
              </div>

              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 shrink-0">
                <Button
                  type="button"
                  variant="primary"
                  leftIcon={<Plus aria-hidden="true" />}
                  onClick={() => {
                    setForm((prev) => ({ ...prev, initialService: 'NONE' }));
                    setShowNewArticleModal(true);
                  }}
                  className="w-full sm:w-auto"
                >
                  Registrar Nuevo Artículo
                </Button>

                {!isEmbedded ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setResearcher(null);
                      setArticles([]);
                      setStatusFilter('ALL');
                    }}
                    className="w-full sm:w-auto"
                  >
                    Cambiar Investigador
                  </Button>
                ) : null}
              </div>
            </CardContent>
          </Card>

          {/* Tira ejecutiva de KPIs interactivos */}
          <MetrikKpiStrip items={kpiItems} columns={4} />

          {/* 6 Acciones Rápidas Táctiles */}
          <MetrikSectionCard
            eyebrow="SERVICIOS EDITORIALES · ACCESO DIRECTO"
            title="Solicitar Servicios al Departamento de Publicaciones"
            description="Inicie un nuevo expediente con el servicio preseleccionado o utilice las herramientas de evaluación editorial y certificados."
          >
            <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => {
                  setForm((prev) => ({ ...prev, initialService: 'SIMILITUD' }));
                  setShowNewArticleModal(true);
                }}
                className="min-h-[68px] rounded-xl border border-border bg-surface p-3 text-left flex items-start gap-2.5 transition-colors duration-fast hover:bg-surface-muted/70 hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-w-0"
              >
                <span
                  aria-hidden="true"
                  className="rounded-lg bg-info-soft p-2 text-info shrink-0"
                >
                  <FileSearch className="size-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-fg leading-snug">
                    Solicitar Similitud
                  </span>
                  <span className="block text-[11px] text-fg-muted mt-0.5 leading-tight tabular-nums">
                    Compilatio / iThenticate &le; 20%
                  </span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setForm((prev) => ({
                    ...prev,
                    initialService: 'TRADUCCION',
                  }));
                  setShowNewArticleModal(true);
                }}
                className="min-h-[68px] rounded-xl border border-border bg-surface p-3 text-left flex items-start gap-2.5 transition-colors duration-fast hover:bg-surface-muted/70 hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-w-0"
              >
                <span
                  aria-hidden="true"
                  className="rounded-lg bg-info-soft p-2 text-info shrink-0"
                >
                  <Languages className="size-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-fg leading-snug">
                    Solicitar Traducción
                  </span>
                  <span className="block text-[11px] text-fg-muted mt-0.5 leading-tight">
                    Traducción y Estilo ENAGO
                  </span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setForm((prev) => ({ ...prev, initialService: 'APC' }));
                  setShowNewArticleModal(true);
                }}
                className="min-h-[68px] rounded-xl border border-border bg-surface p-3 text-left flex items-start gap-2.5 transition-colors duration-fast hover:bg-surface-muted/70 hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-w-0"
              >
                <span
                  aria-hidden="true"
                  className="rounded-lg bg-primary-soft p-2 text-primary shrink-0"
                >
                  <Receipt className="size-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-fg leading-snug">
                    Solicitar Pago APC
                  </span>
                  <span className="block text-[11px] text-fg-muted mt-0.5 leading-tight">
                    Financiación Q1–Q4 Scopus
                  </span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => setShowQuickJournalChecker(true)}
                className="min-h-[68px] rounded-xl border border-border bg-surface p-3 text-left flex items-start gap-2.5 transition-colors duration-fast hover:bg-surface-muted/70 hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-w-0"
              >
                <span
                  aria-hidden="true"
                  className="rounded-lg bg-warning-soft p-2 text-fg shrink-0"
                >
                  <ShieldCheck className="size-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-fg leading-snug">
                    Verificador de Revistas
                  </span>
                  <span className="block text-[11px] text-fg-muted mt-0.5 leading-tight tabular-nums">
                    Idoneidad Editorial (15 criterios)
                  </span>
                </span>
              </button>

              <Link
                href="/solicitar-certificado"
                className="min-h-[68px] rounded-xl border border-border bg-surface p-3 text-left flex items-start gap-2.5 transition-colors duration-fast hover:bg-surface-muted/70 hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-w-0"
              >
                <span
                  aria-hidden="true"
                  className="rounded-lg bg-surface-muted p-2 text-fg shrink-0"
                >
                  <Award className="size-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-fg leading-snug">
                    Solicitar Certificado
                  </span>
                  <span className="block text-[11px] text-fg-muted mt-0.5 leading-tight">
                    Avales y Certificados Minciencias
                  </span>
                </span>
              </Link>

              <button
                type="button"
                onClick={() => {
                  setForm((prev) => ({
                    ...prev,
                    initialService: 'REPORTE_METRIK',
                  }));
                  setShowNewArticleModal(true);
                }}
                className="min-h-[68px] rounded-xl border border-border bg-surface p-3 text-left flex items-start gap-2.5 transition-colors duration-fast hover:bg-surface-muted/70 hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-w-0"
              >
                <span
                  aria-hidden="true"
                  className="rounded-lg bg-primary-soft p-2 text-primary shrink-0"
                >
                  <Megaphone className="size-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-fg leading-snug">
                    Reportar Publicación
                  </span>
                  <span className="block text-[11px] text-fg-muted mt-0.5 leading-tight">
                    Cumplimiento Metas Metri-K
                  </span>
                </span>
              </button>
            </div>
          </MetrikSectionCard>

          <MetrikActiveFilterBar
            visible={statusFilter !== 'ALL'}
            summary={filterSummaryLabel}
            onReset={() => setStatusFilter('ALL')}
          />

          {/* Lista de Expedientes Únicos del Investigador */}
          {articles.length === 0 ? (
            <Card className="w-full max-w-full min-w-0 rounded-xl">
              <CardContent className="p-6">
                <EmptyState
                  icon={<Sparkles aria-hidden="true" />}
                  title="Aún no tiene expedientes de artículos registrados"
                  description="Registre su artículo una sola vez. Sobre ese mismo expediente podrá evaluar idoneidad de la revista, pedir revisión de similitud (hasta 3 intentos), solicitar traducción ENAGO, gestionar pago APC o reportar su publicación indexada."
                  action={
                    <Button
                      type="button"
                      variant="outline"
                      leftIcon={<Plus aria-hidden="true" />}
                      onClick={() => {
                        setForm((prev) => ({
                          ...prev,
                          initialService: 'NONE',
                        }));
                        setShowNewArticleModal(true);
                      }}
                    >
                      Crear Mi Primer Expediente de Artículo
                    </Button>
                  }
                />
              </CardContent>
            </Card>
          ) : filteredArticles.length === 0 ? (
            <Card className="w-full max-w-full min-w-0 rounded-xl">
              <CardContent className="p-6">
                <EmptyState
                  icon={<FilterX aria-hidden="true" />}
                  title="Sin expedientes para este filtro"
                  description="No hay expedientes que coincidan con el indicador seleccionado."
                  action={
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      leftIcon={<FilterX aria-hidden="true" />}
                      onClick={() => setStatusFilter('ALL')}
                    >
                      Mostrar todos los expedientes
                    </Button>
                  }
                />
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4 min-w-0">
              {filteredArticles.map((art) => {
                const sim = art.similarityService;
                const tr = art.translationService;
                const apc = art.apcService;
                const rep = art.publicationReport;
                const lastSimAttempt =
                  sim.attempts.length > 0
                    ? sim.attempts[sim.attempts.length - 1]
                    : undefined;
                const actionReq = extractArticleServiceActionRequired(art);
                const simDiag = actionReq.items.find((i) => i.service === 'SIMILITUD');
                const trDiag = actionReq.items.find((i) => i.service === 'TRADUCCION');
                const apcDiag = actionReq.items.find((i) => i.service === 'APC');
                const repDiag = actionReq.items.find(
                  (i) => i.service === 'REPORTE_METRIK',
                );

                const simTerminalRejected = isTerminalRejectedServiceStatus(
                  'SIMILITUD',
                  sim.status,
                );
                const simNeedsSubsanar =
                  sim.status === 'DEVUELTO_FORMAL' ||
                  sim.status === 'REQUIERE_AJUSTES';
                const simReasonRaw =
                  simDiag?.reason ||
                  (sim.status === 'DEVUELTO_FORMAL' ||
                  sim.status === 'RECHAZADO_PUBLICACIONES'
                    ? sim.formalReturn?.comments || lastSimAttempt?.observations || ''
                    : simNeedsSubsanar || simTerminalRejected
                      ? lastSimAttempt?.observations || sim.formalReturn?.comments || ''
                      : '');
                const simReason = simReasonRaw
                  ? canSeeMoney
                    ? simReasonRaw.trim()
                    : scrubMonetaryMentions(simReasonRaw)
                  : '';

                const trTerminalRejected = isTerminalRejectedServiceStatus(
                  'TRADUCCION',
                  tr.status,
                );
                const trNeedsSubsanar = tr.status === 'DEVUELTA_CORRECCION';
                const trReasonRaw =
                  trDiag?.reason ||
                  (trNeedsSubsanar || trTerminalRejected
                    ? tr.directorDecision?.comments ||
                      tr.publicationsReview?.comments ||
                      ''
                    : '');
                const trReason = trReasonRaw
                  ? canSeeMoney
                    ? trReasonRaw.trim()
                    : scrubMonetaryMentions(trReasonRaw)
                  : '';

                const apcTerminalRejected = isTerminalRejectedServiceStatus(
                  'APC',
                  apc.status,
                );
                const apcNeedsSubsanar = apc.status === 'DEVUELTO_CORRECCION';
                const apcReasonRaw =
                  apcDiag?.reason ||
                  (apcNeedsSubsanar || apcTerminalRejected
                    ? apc.vicerrectoriaAuth?.comments ||
                      apc.directorVoBo?.comments ||
                      apc.projectsReview?.comments ||
                      apc.publicationsReview?.comments ||
                      ''
                    : '');
                const apcReason = apcReasonRaw
                  ? canSeeMoney
                    ? apcReasonRaw.trim()
                    : scrubMonetaryMentions(apcReasonRaw)
                  : '';

                const repNeedsSubsanar = rep.active && rep.status === 'OBSERVADA';
                const repReasonRaw =
                  repDiag?.reason || (repNeedsSubsanar ? rep.observations || '' : '');
                const repReason = repReasonRaw
                  ? canSeeMoney
                    ? repReasonRaw.trim()
                    : scrubMonetaryMentions(repReasonRaw)
                  : '';

                const investmentDisplay =
                  art.apcCostCOP === 0 && art.translationCostUSD === 0
                    ? '$0 (Sin costo financiero)'
                    : [
                        art.translationCostUSD > 0
                          ? `$${art.translationCostUSD.toLocaleString('en-US')} USD (ENAGO)`
                          : '',
                        art.apcCostCOP > 0
                          ? `$${art.apcCostCOP.toLocaleString('es-CO')} COP (APC)`
                          : '',
                      ]
                        .filter(Boolean)
                        .join(' + ');

                return (
                  <Card
                    key={art.id}
                    className="w-full max-w-full min-w-0 rounded-xl"
                  >
                    <CardContent className="p-4 sm:p-5 space-y-4 min-w-0">
                      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3 min-w-0">
                        <div className="min-w-0 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge
                              tone="solid"
                              size="sm"
                              className="font-mono tabular-nums"
                            >
                              {art.articleCode}
                            </Badge>
                            <Badge tone="primary" size="sm">
                              {art.indexing} · {art.quartile}
                            </Badge>
                            {art.hasStudentCoauthors ? (
                              <Badge tone="info" size="sm">
                                <GraduationCap
                                  className="size-3 mr-1"
                                  aria-hidden="true"
                                />
                                Coautoría Estudiantes
                              </Badge>
                            ) : null}
                            <span className="text-xs text-fg-muted">
                              Atiende:{' '}
                              <strong className="font-semibold text-fg">
                                {art.assignedProfessionalName}
                              </strong>
                            </span>
                          </div>

                          <h3 className="font-display text-base sm:text-lg font-semibold text-fg leading-snug break-words">
                            {art.title}
                          </h3>

                          <div className="inline-flex flex-wrap items-center gap-1.5 text-xs sm:text-sm text-fg-muted break-words">
                            <BookOpen
                              className="size-3.5 text-fg-subtle shrink-0"
                              aria-hidden="true"
                            />
                            <strong className="font-semibold text-fg">
                              {art.journalName}
                            </strong>
                            {art.issn ? (
                              <span className="font-mono text-xs tabular-nums">
                                (ISSN {art.issn})
                              </span>
                            ) : null}
                            {art.publisher ? (
                              <span>· {art.publisher}</span>
                            ) : null}
                          </div>
                        </div>

                        {/* Tarjeta de Inversión Institucional Acumulada (oculta a profesores por directriz de Vicerrectoría) */}
                        {canSeeMoney ? (
                          <div className="rounded-lg border border-border bg-surface-muted/50 px-3.5 py-2.5 sm:text-right shrink-0">
                            <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                              Inversión Institucional Acumulada
                            </div>
                            <div className="font-display text-sm font-bold text-primary tabular-nums mt-0.5">
                              {investmentDisplay}
                            </div>
                          </div>
                        ) : null}
                      </div>

                      {/* Línea de Tiempo Interactiva de Etapas sobre el mismo Expediente */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2.5 min-w-0">
                        {/* Etapa 0: Test Idoneidad Revista */}
                        <div className="rounded-xl border border-border bg-bg/60 p-3 flex flex-col justify-between gap-3 min-w-0">
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-fg">
                              <ShieldCheck
                                className="size-4 text-primary shrink-0"
                                aria-hidden="true"
                              />
                              <span className="truncate">Idoneidad Revista</span>
                            </div>
                            <div>
                              {art.predatoryCheck?.completed ? (
                                art.predatoryCheck.verdict === 'IDONEA' ? (
                                  <Badge tone="success" size="sm" dot>
                                    Revista Idónea
                                  </Badge>
                                ) : art.predatoryCheck.verdict ===
                                  'SEGUNDA_VERIFICACION' ? (
                                  <Badge tone="warning" size="sm" dot>
                                    2.ª Verificación
                                  </Badge>
                                ) : (
                                  <Badge tone="danger" size="sm" dot>
                                    No Idónea
                                  </Badge>
                                )
                              ) : (
                                <span className="text-xs text-fg-muted">
                                  Pendiente evaluar (15 preg.)
                                </span>
                              )}
                            </div>
                          </div>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            fullWidth
                            onClick={() => openServiceAction(art, 'REVISTA')}
                            className="bg-surface"
                          >
                            {art.predatoryCheck?.completed
                              ? 'Ver / Actualizar Test'
                              : 'Evaluar Revista'}
                          </Button>
                        </div>

                        {/* Etapa 1: Similitud iThenticate */}
                        <div
                          className={cn(
                            'rounded-xl border p-3 flex flex-col justify-between gap-3 min-w-0',
                            sim.status === 'APROBADO'
                              ? 'border-primary/40 bg-primary-soft/20'
                              : simTerminalRejected
                                ? 'border-danger/35 bg-danger-soft/15'
                                : simNeedsSubsanar
                                  ? 'border-warning/45 bg-warning-soft/20'
                                  : 'border-border bg-bg/60',
                          )}
                        >
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-fg">
                              <FileSearch
                                className="size-4 text-info shrink-0"
                                aria-hidden="true"
                              />
                              <span className="truncate">
                                1. Similitud (&le; 20%)
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge
                                tone={resolveSimilarityTone(sim.status)}
                                size="sm"
                              >
                                {formatPortalStatus(sim.status)}
                              </Badge>
                              {sim.latestPercentage != null ? (
                                <span className="font-mono text-[11px] font-semibold text-fg tabular-nums">
                                  {sim.latestPercentage}% ({sim.currentAttempt}/3)
                                </span>
                              ) : null}
                            </div>
                            {simReason ? (
                              <div
                                className={cn(
                                  'rounded-lg border px-2 py-1.5 text-[11px] leading-snug break-words space-y-0.5',
                                  simTerminalRejected
                                    ? 'border-danger/40 bg-danger-soft/35 text-fg'
                                    : 'border-warning/45 bg-warning-soft/50 text-fg',
                                )}
                              >
                                {simDiag?.stageLabel ? (
                                  <div className="font-semibold text-fg">
                                    {simDiag.stageLabel}:
                                  </div>
                                ) : null}
                                <div>{simReason}</div>
                              </div>
                            ) : null}
                            {lastSimAttempt?.reportPdfUrl ? (
                              <a
                                href={lastSimAttempt.reportPdfUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-info hover:underline"
                              >
                                <span>Reporte iThenticate</span>
                                <ExternalLink
                                  className="size-3 shrink-0"
                                  aria-hidden="true"
                                />
                              </a>
                            ) : null}
                          </div>
                          {simTerminalRejected ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              fullWidth
                              disabled
                            >
                              Solicitud cerrada / No aprobada
                            </Button>
                          ) : simNeedsSubsanar ? (
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              fullWidth
                              onClick={() => openServiceAction(art, 'SIMILITUD')}
                            >
                              Subsanar Manuscrito
                            </Button>
                          ) : sim.status !== 'APROBADO' &&
                            sim.currentAttempt < 3 ? (
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              fullWidth
                              onClick={() => openServiceAction(art, 'SIMILITUD')}
                            >
                              {!sim.active || sim.currentAttempt === 0
                                ? 'Solicitar Similitud'
                                : `Subir Intento ${sim.currentAttempt + 1}/3`}
                            </Button>
                          ) : null}
                        </div>

                        {/* Etapa 2: Traducción ENAGO */}
                        <div
                          className={cn(
                            'rounded-xl border p-3 flex flex-col justify-between gap-3 min-w-0',
                            tr.status === 'FINALIZADA' ||
                              tr.status === 'ENTREGADA_AUTOR'
                              ? 'border-primary/40 bg-primary-soft/20'
                              : trTerminalRejected
                                ? 'border-danger/35 bg-danger-soft/15'
                                : trNeedsSubsanar
                                  ? 'border-warning/45 bg-warning-soft/20'
                                  : 'border-border bg-bg/60',
                          )}
                        >
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-fg">
                              <Languages
                                className="size-4 text-info shrink-0"
                                aria-hidden="true"
                              />
                              <span className="truncate">
                                2. Traducción ENAGO
                              </span>
                            </div>
                            <div className="space-y-1">
                              <Badge
                                tone={resolveTranslationTone(tr.status)}
                                size="sm"
                              >
                                {formatPortalStatus(tr.status)}
                              </Badge>
                              {(tr.inquiryCode || tr.unisilCode) ? (
                                <div className="font-mono text-[11px] text-fg-muted truncate tabular-nums">
                                  {[tr.inquiryCode, tr.unisilCode]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </div>
                              ) : null}
                            </div>
                            {trReason ? (
                              <div
                                className={cn(
                                  'rounded-lg border px-2 py-1.5 text-[11px] leading-snug break-words space-y-0.5',
                                  trTerminalRejected
                                    ? 'border-danger/40 bg-danger-soft/35 text-fg'
                                    : 'border-warning/45 bg-warning-soft/50 text-fg',
                                )}
                              >
                                {trDiag?.stageLabel ? (
                                  <div className="font-semibold text-fg">
                                    {trDiag.stageLabel}:
                                  </div>
                                ) : null}
                                <div>{trReason}</div>
                              </div>
                            ) : null}
                            {tr.translatedFileUrl ? (
                              <a
                                href={tr.translatedFileUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-info hover:underline"
                              >
                                <span>Descargar Traducción</span>
                                <ExternalLink
                                  className="size-3 shrink-0"
                                  aria-hidden="true"
                                />
                              </a>
                            ) : null}
                          </div>
                          {trTerminalRejected ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              fullWidth
                              disabled
                            >
                              Solicitud cerrada / No aprobada
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              variant={
                                tr.active && !trNeedsSubsanar
                                  ? 'outline'
                                  : 'secondary'
                              }
                              size="sm"
                              fullWidth
                              onClick={() => openServiceAction(art, 'TRADUCCION')}
                              className={cn(
                                tr.active && !trNeedsSubsanar && 'bg-surface',
                              )}
                            >
                              {trNeedsSubsanar
                                ? 'Subsanar Traducción'
                                : !tr.active
                                  ? 'Solicitar Traducción'
                                  : 'Solicitar / Actualizar'}
                            </Button>
                          )}
                        </div>

                        {/* Etapa 3: Pago APC */}
                        <div
                          className={cn(
                            'rounded-xl border p-3 flex flex-col justify-between gap-3 min-w-0',
                            apc.status === 'PAGADO'
                              ? 'border-primary/40 bg-primary-soft/20'
                              : apcTerminalRejected
                                ? 'border-danger/35 bg-danger-soft/15'
                                : apcNeedsSubsanar
                                  ? 'border-warning/45 bg-warning-soft/20'
                                  : 'border-border bg-bg/60',
                          )}
                        >
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-fg">
                              <Receipt
                                className="size-4 text-primary shrink-0"
                                aria-hidden="true"
                              />
                              <span className="truncate">3. Pago APC</span>
                            </div>
                            <div>
                              <Badge tone={resolveApcTone(apc.status)} size="sm">
                                {formatPortalStatus(apc.status)}
                              </Badge>
                            </div>
                            {apcReason ? (
                              <div
                                className={cn(
                                  'rounded-lg border px-2 py-1.5 text-[11px] leading-snug break-words space-y-0.5',
                                  apcTerminalRejected
                                    ? 'border-danger/40 bg-danger-soft/35 text-fg'
                                    : 'border-warning/45 bg-warning-soft/50 text-fg',
                                )}
                              >
                                {apcDiag?.stageLabel ? (
                                  <div className="font-semibold text-fg">
                                    {apcDiag.stageLabel}:
                                  </div>
                                ) : null}
                                <div>{apcReason}</div>
                              </div>
                            ) : null}
                            {apc.paymentSupportUrl ? (
                              <a
                                href={apc.paymentSupportUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
                              >
                                <span>Soporte de Pago APC</span>
                                <ExternalLink
                                  className="size-3 shrink-0"
                                  aria-hidden="true"
                                />
                              </a>
                            ) : null}
                          </div>
                          {apcTerminalRejected ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              fullWidth
                              disabled
                            >
                              Solicitud cerrada / No aprobada
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              variant={
                                apc.active && !apcNeedsSubsanar
                                  ? 'outline'
                                  : 'secondary'
                              }
                              size="sm"
                              fullWidth
                              onClick={() => openServiceAction(art, 'APC')}
                              className={cn(
                                apc.active && !apcNeedsSubsanar && 'bg-surface',
                              )}
                            >
                              {apcNeedsSubsanar
                                ? 'Subsanar Soportes APC'
                                : !apc.active
                                  ? 'Solicitar Pago APC'
                                  : 'Actualizar / Soportes'}
                            </Button>
                          )}
                        </div>

                        {/* Etapa 4: Reporte Publicación / Metas Metri-K */}
                        <div
                          className={cn(
                            'rounded-xl border p-3 flex flex-col justify-between gap-3 min-w-0',
                            repNeedsSubsanar
                              ? 'border-warning/45 bg-warning-soft/20'
                              : rep.active
                                ? 'border-primary/40 bg-primary-soft/20'
                                : 'border-border bg-bg/60',
                          )}
                        >
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-fg">
                              <Megaphone
                                className="size-4 text-primary shrink-0"
                                aria-hidden="true"
                              />
                              <span className="truncate">
                                4. Reporte Publicación
                              </span>
                            </div>
                            <div>
                              <Badge
                                tone={resolveReportTone(rep.active, rep.status)}
                                size="sm"
                              >
                                {rep.active
                                  ? `${rep.articleStage} · ${formatPortalStatus(rep.status)}`
                                  : 'Sin notificar'}
                              </Badge>
                            </div>
                            {repReason ? (
                              <div className="rounded-lg border border-warning/45 bg-warning-soft/50 px-2 py-1.5 text-[11px] leading-snug break-words text-fg space-y-0.5">
                                {repDiag?.stageLabel ? (
                                  <div className="font-semibold text-fg">
                                    {repDiag.stageLabel}:
                                  </div>
                                ) : null}
                                <div>{repReason}</div>
                              </div>
                            ) : null}
                            {rep.doi ? (
                              <div className="font-mono text-[11px] text-primary truncate">
                                DOI: {rep.doi}
                              </div>
                            ) : null}
                          </div>
                          <Button
                            type="button"
                            variant={
                              rep.active && !repNeedsSubsanar
                                ? 'outline'
                                : 'secondary'
                            }
                            size="sm"
                            fullWidth
                            onClick={() =>
                              openServiceAction(art, 'REPORTE_METRIK')
                            }
                            className={cn(
                              rep.active && !repNeedsSubsanar && 'bg-surface',
                            )}
                          >
                            {repNeedsSubsanar
                              ? 'Subsanar Reporte'
                              : rep.active
                                ? 'Actualizar DOI / Estado'
                                : 'Notificar Publicación'}
                          </Button>
                        </div>

                        {/* Etapa 5: Solicitud de Certificado / Aval */}
                        <div className="rounded-xl border border-border bg-bg/60 p-3 flex flex-col justify-between gap-3 min-w-0">
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-fg">
                              <Award
                                className="size-4 text-fg-muted shrink-0"
                                aria-hidden="true"
                              />
                              <span className="truncate">
                                5. Certificado / Aval
                              </span>
                            </div>
                            <p className="text-xs text-fg-muted leading-snug">
                              Certificación o aval institucional Minciencias
                            </p>
                          </div>
                          <Button
                            asChild
                            variant="outline"
                            size="sm"
                            fullWidth
                            className="bg-surface"
                          >
                            <Link
                              href={`/solicitar-certificado?origin=externo&title=${encodeURIComponent(art.title)}&year=${encodeURIComponent(String(art.year || new Date().getFullYear()))}`}
                            >
                              Solicitar Certificado
                            </Link>
                          </Button>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {/* SHEET 1: Evaluador Rápido de Revistas sin crear expediente previo */}
      <MetrikResponsiveSheet
        open={showQuickJournalChecker}
        onOpenChange={setShowQuickJournalChecker}
        eyebrow="LISTA DE VERIFICACIÓN · IDONEIDAD EDITORIAL (15 CRITERIOS)"
        title="Verificador de Revistas Científicas"
        description="Consulta cobertura activa en Scopus, SCImago y DOAJ antes de postular su manuscrito o solicitar APC."
        desktopClassName="sm:max-w-4xl"
      >
        <JournalPredatoryChecker compact />
      </MetrikResponsiveSheet>

      {/* SHEET 2: Crear Nuevo Expediente Único de Artículo (Cero Redundancia) */}
      <MetrikResponsiveSheet
        open={showNewArticleModal}
        onOpenChange={setShowNewArticleModal}
        eyebrow="EXPEDIENTE ÚNICO · CERO REDUNDANCIA"
        title="Nuevo Expediente Único de Artículo Científico"
        description="Diligencie los datos maestros una sola vez. Nunca tendrá que repetirlos al pedir Similitud, Traducción, APC o Reporte Metri-K."
        desktopClassName="sm:max-w-3xl"
      >
        <form onSubmit={handleCreateArticle} className="space-y-4 min-w-0">
          {/* Bloque 1: Autor y Adscripción */}
          <div className="rounded-xl border border-border bg-surface-muted/40 p-4 space-y-3 min-w-0">
            <div className="font-mono text-[11px] uppercase tracking-widest text-primary font-semibold">
              1. Datos del Autor e Investigación (Autocompletados desde BD)
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
              <div className="space-y-1">
                <Label htmlFor="new-art-docid" required>
                  Cédula
                </Label>
                <Input
                  id="new-art-docid"
                  required
                  value={form.docId}
                  onChange={(e) => setForm({ ...form, docId: e.target.value })}
                  className="font-mono tabular-nums bg-surface"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="new-art-author" required>
                  Nombres y Apellidos
                </Label>
                <Input
                  id="new-art-author"
                  required
                  value={form.authorName}
                  onChange={(e) =>
                    setForm({ ...form, authorName: e.target.value })
                  }
                  className="bg-surface"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="new-art-email" required>
                  Correo @unisimon.edu.co
                </Label>
                <Input
                  id="new-art-email"
                  type="email"
                  required
                  value={form.authorEmail}
                  onChange={(e) =>
                    setForm({ ...form, authorEmail: e.target.value })
                  }
                  className="bg-surface"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="new-art-campus" required>
                  Sede
                </Label>
                <Select
                  value={form.campus}
                  onValueChange={(v) =>
                    setForm({
                      ...form,
                      campus: v as 'Barranquilla' | 'Cúcuta',
                    })
                  }
                >
                  <SelectTrigger id="new-art-campus" className="bg-surface">
                    <SelectValue placeholder="Seleccione sede" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Barranquilla">Barranquilla</SelectItem>
                    <SelectItem value="Cúcuta">Cúcuta</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="new-art-faculty" required>
                  Facultad / Departamento
                </Label>
                <Select
                  value={form.faculty}
                  onValueChange={(v) => setForm({ ...form, faculty: v })}
                >
                  <SelectTrigger id="new-art-faculty" className="bg-surface">
                    <SelectValue placeholder="Seleccione facultad" />
                  </SelectTrigger>
                  <SelectContent>
                    {facultyOptions.map((f) => (
                      <SelectItem key={f} value={f}>
                        {f}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="new-art-program">Programa Académico</Label>
                <Input
                  id="new-art-program"
                  value={form.program}
                  onChange={(e) =>
                    setForm({ ...form, program: e.target.value })
                  }
                  placeholder="Ej: Medicina, Psicología..."
                  className="bg-surface"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="new-art-group">Grupo de Investigación</Label>
                <Input
                  id="new-art-group"
                  list="usb-groups-list"
                  value={form.groupName}
                  onChange={(e) => {
                    const val = e.target.value;
                    const matched = groups.find(
                      (g) => g.name.toLowerCase() === val.toLowerCase(),
                    );
                    setForm({
                      ...form,
                      groupName: val,
                      groupCode: matched ? matched.code : form.groupCode,
                    });
                  }}
                  placeholder="Nombre del grupo..."
                  className="bg-surface"
                />
                <datalist id="usb-groups-list">
                  {groups.map((g) => (
                    <option key={g.code} value={g.name}>
                      {g.code}
                    </option>
                  ))}
                </datalist>
              </div>

              <div className="space-y-1">
                <Label htmlFor="new-art-orcid">ORCID</Label>
                <Input
                  id="new-art-orcid"
                  value={form.orcid}
                  onChange={(e) => setForm({ ...form, orcid: e.target.value })}
                  placeholder="https://orcid.org/0000-..."
                  className="font-mono bg-surface"
                />
              </div>
            </div>

            <div className="text-xs text-fg-muted">
              Se enrutará automáticamente a:{' '}
              <strong className="font-semibold text-fg">
                {liveAssignedPreview.professionalName}
              </strong>{' '}
              ({liveAssignedPreview.professionalEmail})
            </div>
          </div>

          {/* Bloque 2: Artículo, Revista, Liderazgo y Coautoría Estudiantil */}
          <div className="rounded-xl border border-border bg-surface-muted/40 p-4 space-y-3 min-w-0">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
              <div className="font-mono text-[11px] uppercase tracking-widest text-primary font-semibold">
                2. Datos del Artículo, Revista Destino y Coautoría
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  leftIcon={<Sparkles aria-hidden="true" />}
                  onClick={() => {
                    setLookupDialogQuery(form.doi || form.eidScopus || '');
                    setLookupDialogMode('article');
                  }}
                  className="bg-surface"
                >
                  Autocompletar DOI / EID
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  loading={lookupBusy && lookupDialogMode === null}
                  leftIcon={<Search aria-hidden="true" />}
                  onClick={() => {
                    const candidate = (
                      form.issn ||
                      form.journalName ||
                      ''
                    ).trim();
                    if (candidate) {
                      void executeJournalMetadataLookup(candidate);
                    } else {
                      setLookupDialogQuery('');
                      setLookupDialogMode('journal');
                    }
                  }}
                  className="bg-surface"
                >
                  Verificar ISSN / Revista
                </Button>
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="new-art-title" required>
                Título Completo del Artículo
              </Label>
              <Input
                id="new-art-title"
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="Título exacto del manuscrito o artículo publicado"
                className="bg-surface"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
              <div className="space-y-1">
                <Label htmlFor="new-art-journal" required>
                  Revista Destino
                </Label>
                <Input
                  id="new-art-journal"
                  required
                  value={form.journalName}
                  onChange={(e) =>
                    setForm({ ...form, journalName: e.target.value })
                  }
                  placeholder="Nombre oficial de la revista"
                  className="bg-surface"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="new-art-publisher">Editorial (Publisher)</Label>
                <Input
                  id="new-art-publisher"
                  value={form.publisher}
                  onChange={(e) =>
                    setForm({ ...form, publisher: e.target.value })
                  }
                  placeholder="Elsevier, Springer, Taylor & Francis..."
                  className="bg-surface"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="new-art-issn">ISSN</Label>
                <Input
                  id="new-art-issn"
                  value={form.issn}
                  onChange={(e) => setForm({ ...form, issn: e.target.value })}
                  placeholder="XXXX-XXXX"
                  className="font-mono tabular-nums bg-surface"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="new-art-indexing" required>
                  Indexación
                </Label>
                <Select
                  value={form.indexing}
                  onValueChange={(v) => setForm({ ...form, indexing: v })}
                >
                  <SelectTrigger id="new-art-indexing" className="bg-surface">
                    <SelectValue placeholder="Seleccione indexación" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Scopus">Scopus</SelectItem>
                    <SelectItem value="WoS">Web of Science (WoS)</SelectItem>
                    <SelectItem value="Scopus y WoS">
                      Ambos (Scopus y WoS)
                    </SelectItem>
                    <SelectItem value="Publindex">Publindex</SelectItem>
                    <SelectItem value="Otra">Otra</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="new-art-quartile" required>
                  Cuartil
                </Label>
                <Select
                  value={form.quartile}
                  onValueChange={(v) =>
                    setForm({ ...form, quartile: v as QuartileType })
                  }
                >
                  <SelectTrigger id="new-art-quartile" className="bg-surface">
                    <SelectValue placeholder="Seleccione cuartil" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Q1">Q1</SelectItem>
                    <SelectItem value="Q2">Q2</SelectItem>
                    <SelectItem value="Q3">Q3</SelectItem>
                    <SelectItem value="Q4">Q4</SelectItem>
                    <SelectItem value="S/C">S/C</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="new-art-url">URL Oficial Revista</Label>
                <Input
                  id="new-art-url"
                  value={form.journalUrl}
                  onChange={(e) =>
                    setForm({ ...form, journalUrl: e.target.value })
                  }
                  placeholder="https://..."
                  className="bg-surface"
                />
              </div>
            </div>

            {/* Opciones de coautoría y proyecto */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <div className="flex items-center gap-2">
                <Checkbox
                  id="chk-corr-usb"
                  checked={form.correspondingAuthorIsUSB}
                  onCheckedChange={(checked) =>
                    setForm({
                      ...form,
                      correspondingAuthorIsUSB: checked === true,
                    })
                  }
                />
                <Label
                  htmlFor="chk-corr-usb"
                  className="text-xs font-normal cursor-pointer"
                >
                  Autor de correspondencia es Unisimón
                </Label>
              </div>

              <div className="flex items-center gap-2">
                <Checkbox
                  id="chk-open-access"
                  checked={form.isOpenAccess}
                  onCheckedChange={(checked) =>
                    setForm({ ...form, isOpenAccess: checked === true })
                  }
                />
                <Label
                  htmlFor="chk-open-access"
                  className="text-xs font-normal cursor-pointer"
                >
                  Revista Open Access
                </Label>
              </div>

              <div className="flex items-center gap-2">
                <Checkbox
                  id="chk-intl-coauthor"
                  checked={form.internationalCoauthorship}
                  onCheckedChange={(checked) =>
                    setForm({
                      ...form,
                      internationalCoauthorship: checked === true,
                    })
                  }
                />
                <Label
                  htmlFor="chk-intl-coauthor"
                  className="text-xs font-normal cursor-pointer"
                >
                  Coautoría Internacional
                </Label>
              </div>

              <div className="flex items-center gap-2">
                <Checkbox
                  id="chk-student-coauthor"
                  checked={form.hasStudentCoauthors}
                  onCheckedChange={(checked) =>
                    setForm({
                      ...form,
                      hasStudentCoauthors: checked === true,
                    })
                  }
                />
                <Label
                  htmlFor="chk-student-coauthor"
                  className="text-xs font-semibold text-info cursor-pointer"
                >
                  Incluye Coautoría con Estudiantes
                </Label>
              </div>

              <div className="flex items-center gap-2 sm:col-span-2">
                <Checkbox
                  id="chk-has-project"
                  checked={form.hasProject}
                  onCheckedChange={(checked) =>
                    setForm({ ...form, hasProject: checked === true })
                  }
                />
                <Label
                  htmlFor="chk-has-project"
                  className="text-xs font-normal cursor-pointer"
                >
                  Derivado de Proyecto de Investigación
                </Label>
              </div>
            </div>

            {form.hasStudentCoauthors ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 min-w-0">
                <div className="space-y-1">
                  <Label htmlFor="new-art-students">
                    Estudiante(s) coautor(es)
                  </Label>
                  <Input
                    id="new-art-students"
                    value={form.studentNames}
                    onChange={(e) =>
                      setForm({ ...form, studentNames: e.target.value })
                    }
                    placeholder="Nombre(s) de estudiante(s)"
                    className="bg-surface"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="new-art-student-programs">
                    Programa(s) académico(s)
                  </Label>
                  <Input
                    id="new-art-student-programs"
                    value={form.studentPrograms}
                    onChange={(e) =>
                      setForm({ ...form, studentPrograms: e.target.value })
                    }
                    placeholder="Programa(s) de los estudiantes"
                    className="bg-surface"
                  />
                </div>
              </div>
            ) : null}

            {form.hasProject ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 min-w-0">
                <div className="space-y-1">
                  <Label htmlFor="new-art-project">
                    Proyecto de investigación
                  </Label>
                  <Input
                    id="new-art-project"
                    value={form.projectName}
                    onChange={(e) =>
                      setForm({ ...form, projectName: e.target.value })
                    }
                    placeholder="Nombre o código del proyecto"
                    className="bg-surface"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="new-art-funding">Entidad financiadora</Label>
                  <Input
                    id="new-art-funding"
                    value={form.fundingEntity}
                    onChange={(e) =>
                      setForm({ ...form, fundingEntity: e.target.value })
                    }
                    placeholder="Entidad financiadora / patrocinadora"
                    className="bg-surface"
                  />
                </div>
              </div>
            ) : null}
          </div>

          {/* Bloque 3: Proceso a activar ahora */}
          <div className="rounded-xl border border-primary/40 bg-primary-soft/20 p-4 space-y-3 min-w-0">
            <div className="space-y-1.5">
              <Label htmlFor="new-art-initial-service">
                3. ¿Qué proceso desea activar ahora? (Opcional)
              </Label>
              <Select
                value={form.initialService}
                onValueChange={(v) =>
                  setForm({
                    ...form,
                    initialService: v as InitialServiceType,
                  })
                }
              >
                <SelectTrigger
                  id="new-art-initial-service"
                  className="bg-surface"
                >
                  <SelectValue placeholder="Seleccione trámite inicial" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="SIMILITUD">
                    Solicitar Revisión de Similitud (iThenticate &le; 20%)
                  </SelectItem>
                  <SelectItem value="TRADUCCION">
                    Solicitar Traducción / Revisión de Idioma (ENAGO)
                  </SelectItem>
                  <SelectItem value="APC">
                    Solicitar Pago de APC (Artículo aceptado)
                  </SelectItem>
                  <SelectItem value="REPORTE_METRIK">
                    Notificar Artículo Postulado / Aceptado / Publicado /
                    Indexado ($0)
                  </SelectItem>
                  <SelectItem value="NONE">
                    Solo crear expediente y evaluar revista primero
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            {(form.initialService === 'SIMILITUD' ||
              form.initialService === 'TRADUCCION') ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                {form.initialService === 'TRADUCCION' ? (
                  <div className="space-y-1">
                    <Label htmlFor="new-art-trans-type">
                      Modalidad de Servicio ENAGO
                    </Label>
                    <Select
                      value={form.translationServiceType}
                      onValueChange={(v) =>
                        setForm({ ...form, translationServiceType: v })
                      }
                    >
                      <SelectTrigger
                        id="new-art-trans-type"
                        className="bg-surface"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Traducción + Edición">
                          Traducción + Edición
                        </SelectItem>
                        <SelectItem value="Corrección de estilo">
                          Corrección de estilo (Inglés)
                        </SelectItem>
                        <SelectItem value="Edición sustantiva">
                          Edición sustantiva
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                ) : null}

                <div className="space-y-1">
                  <Label htmlFor="new-art-manuscript">
                    Adjuntar Manuscrito (.docx / .pdf)
                  </Label>
                  <Input
                    id="new-art-manuscript"
                    type="file"
                    accept=".doc,.docx,.pdf"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void uploadFile('manuscript', f);
                    }}
                    className={cn('bg-surface', FILE_INPUT_CLASS)}
                  />
                  {uploadedFiles.manuscript ? (
                    <div className="inline-flex items-center gap-1 text-xs font-semibold text-primary truncate">
                      <CheckCircle2
                        className="size-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span className="truncate">
                        {uploadedFiles.manuscript.fileName}
                      </span>
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}

            {form.initialService === 'APC' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                <div className="space-y-1">
                  <Label htmlFor="new-art-inv-num">
                    N.º Factura (Invoice)
                  </Label>
                  <Input
                    id="new-art-inv-num"
                    value={form.invoiceNumber}
                    onChange={(e) =>
                      setForm({ ...form, invoiceNumber: e.target.value })
                    }
                    className="font-mono bg-surface"
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="new-art-inv-amount">
                    Moneda y Monto Factura
                  </Label>
                  <div className="grid grid-cols-3 gap-2">
                    <Select
                      value={form.currency}
                      onValueChange={(v) => setForm({ ...form, currency: v })}
                    >
                      <SelectTrigger className="bg-surface">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="USD">USD</SelectItem>
                        <SelectItem value="CHF">CHF</SelectItem>
                        <SelectItem value="EUR">EUR</SelectItem>
                        <SelectItem value="GBP">GBP</SelectItem>
                      </SelectContent>
                    </Select>
                    <Input
                      id="new-art-inv-amount"
                      type="number"
                      step="0.01"
                      value={form.invoiceAmountOriginal}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          invoiceAmountOriginal: e.target.value,
                        })
                      }
                      placeholder="Ej: 2500"
                      className="col-span-2 tabular-nums bg-surface"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="new-art-acceptance">Carta Aceptación</Label>
                  <Input
                    id="new-art-acceptance"
                    type="file"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void uploadFile('acceptance_letter', f);
                    }}
                    className={cn('bg-surface', FILE_INPUT_CLASS)}
                  />
                  {uploadedFiles.acceptance_letter ? (
                    <div className="inline-flex items-center gap-1 text-xs font-semibold text-primary truncate">
                      <CheckCircle2
                        className="size-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span className="truncate">
                        {uploadedFiles.acceptance_letter.fileName}
                      </span>
                    </div>
                  ) : null}
                </div>

                <div className="space-y-1">
                  <Label htmlFor="new-art-invoice-file">Factura APC</Label>
                  <Input
                    id="new-art-invoice-file"
                    type="file"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void uploadFile('apc_invoice', f);
                    }}
                    className={cn('bg-surface', FILE_INPUT_CLASS)}
                  />
                  {uploadedFiles.apc_invoice ? (
                    <div className="inline-flex items-center gap-1 text-xs font-semibold text-primary truncate">
                      <CheckCircle2
                        className="size-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span className="truncate">
                        {uploadedFiles.apc_invoice.fileName}
                      </span>
                    </div>
                  ) : null}
                </div>

                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="new-art-pg01">
                    Formato Transferencia Internacional / PG01
                  </Label>
                  <Input
                    id="new-art-pg01"
                    type="file"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void uploadFile('pg01_transfer', f);
                    }}
                    className={cn('bg-surface', FILE_INPUT_CLASS)}
                  />
                  {uploadedFiles.pg01_transfer ? (
                    <div className="inline-flex items-center gap-1 text-xs font-semibold text-primary truncate">
                      <CheckCircle2
                        className="size-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span className="truncate">
                        {uploadedFiles.pg01_transfer.fileName}
                      </span>
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}

            {form.initialService === 'REPORTE_METRIK' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                <div className="space-y-1">
                  <Label htmlFor="new-art-stage" required>
                    Estado del Artículo
                  </Label>
                  <Select
                    value={form.articleStage}
                    onValueChange={(v) =>
                      setForm({ ...form, articleStage: v })
                    }
                  >
                    <SelectTrigger id="new-art-stage" className="bg-surface">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="POSTULADO">
                        Postulado (Corte Mayo)
                      </SelectItem>
                      <SelectItem value="ACEPTADO">Aceptado</SelectItem>
                      <SelectItem value="PUBLICADO">Publicado</SelectItem>
                      <SelectItem value="INDEXADO">
                        Indexado en Scopus / WoS (Corte Noviembre)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="new-art-doi">DOI</Label>
                  <Input
                    id="new-art-doi"
                    value={form.doi}
                    onChange={(e) => setForm({ ...form, doi: e.target.value })}
                    placeholder="10.xxxx/..."
                    className="font-mono bg-surface"
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="new-art-eid">EID Scopus (Opcional)</Label>
                  <Input
                    id="new-art-eid"
                    value={form.eidScopus}
                    onChange={(e) =>
                      setForm({ ...form, eidScopus: e.target.value })
                    }
                    placeholder="2-s2.0-..."
                    className="font-mono bg-surface"
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="new-art-bonga-pdf">
                    PDF para Repositorio Bonga
                  </Label>
                  <Input
                    id="new-art-bonga-pdf"
                    type="file"
                    accept=".pdf"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void uploadFile('published_pdf', f);
                    }}
                    className={cn('bg-surface', FILE_INPUT_CLASS)}
                  />
                  {uploadedFiles.published_pdf ? (
                    <div className="inline-flex items-center gap-1 text-xs font-semibold text-primary truncate">
                      <CheckCircle2
                        className="size-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span className="truncate">
                        {uploadedFiles.published_pdf.fileName}
                      </span>
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowNewArticleModal(false)}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={submitting || Boolean(uploadingField)}
              disabled={submitting || Boolean(uploadingField)}
            >
              {submitting
                ? 'Radicando...'
                : uploadingField
                  ? 'Subiendo adjunto...'
                  : 'Guardar Expediente y Radicar'}
            </Button>
          </div>
        </form>
      </MetrikResponsiveSheet>

      {/* SHEET 3: Activar / Actualizar un Servicio sobre Artículo Existente */}
      <MetrikResponsiveSheet
        open={activeServiceModal !== null}
        onOpenChange={(open) => {
          if (!open) setActiveServiceModal(null);
        }}
        eyebrow={
          activeServiceModal
            ? `${activeServiceModal.article.articleCode} · DATOS REUTILIZADOS AUTOMÁTICAMENTE`
            : undefined
        }
        title={
          activeServiceModal
            ? activeServiceModal.article.title
            : 'Gestionar Servicio Editorial'
        }
        description={
          activeServiceModal
            ? `${getServiceLabel(activeServiceModal.service)} · Atiende: ${activeServiceModal.article.assignedProfessionalName}`
            : undefined
        }
        desktopClassName={
          activeServiceModal?.service === 'REVISTA'
            ? 'sm:max-w-4xl'
            : 'sm:max-w-xl'
        }
      >
        {activeServiceModal ? (
          activeServiceModal.service === 'REVISTA' ? (
            <JournalPredatoryChecker
              compact
              initialJournalName={activeServiceModal.article.journalName}
              initialPublisher={activeServiceModal.article.publisher}
              initialIssn={activeServiceModal.article.issn}
              initialQuartile={activeServiceModal.article.quartile}
              initialAnswers={
                activeServiceModal.article.predatoryCheck?.answers || {}
              }
              initialResponsibilityAccepted={
                activeServiceModal.article.predatoryCheck
                  ?.responsibilityAccepted || false
              }
              onSaveResult={async ({ answers, responsibilityAccepted }) => {
                try {
                  const res = await fetch('/api/public/researcher-portal', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      action: 'activate_or_update_service',
                      articleId: activeServiceModal.article.id,
                      service: 'REVISTA',
                      answers,
                      responsibilityAccepted,
                    }),
                  });
                  const data: { error?: string; article?: ScientificArticle } =
                    await res.json();
                  if (!res.ok || !data.article) {
                    toast.error(
                      data.error || 'No se pudo guardar la evaluación.',
                    );
                    return;
                  }
                  const updated = data.article;
                  setArticles((prev) =>
                    prev.map((a) => (a.id === updated.id ? updated : a)),
                  );
                  setActiveServiceModal(null);
                  setBannerMsg({
                    type: 'ok',
                    text: `Evaluación de revista guardada en ${updated.articleCode}.`,
                  });
                  toast.success(
                    `Evaluación guardada en ${updated.articleCode}.`,
                  );
                } catch {
                  toast.error('Error de conexión al guardar la evaluación.');
                }
              }}
            />
          ) : (
            <form
              onSubmit={handleSubmitServiceOnExisting}
              className="space-y-4 min-w-0"
            >
              {(() => {
                const modalDiag = extractArticleServiceActionRequired(
                  activeServiceModal.article,
                ).items.find((i) => i.service === activeServiceModal.service);
                if (!modalDiag || modalDiag.kind !== 'SUBSANAR') return null;
                const cleanReason = canSeeMoney
                  ? modalDiag.reason
                  : scrubMonetaryMentions(modalDiag.reason);
                return (
                  <Alert tone="warning">
                    <div className="space-y-1 min-w-0">
                      <AlertTitle>
                        Subsanación requerida ({modalDiag.stageLabel})
                      </AlertTitle>
                      <AlertDescription className="text-xs leading-relaxed break-words">
                        {cleanReason}
                      </AlertDescription>
                    </div>
                  </Alert>
                );
              })()}

              {activeServiceModal.service === 'SIMILITUD' ? (
                <div className="space-y-3">
                  <Alert tone="info">
                    <AlertDescription>
                      {activeServiceModal.article.similarityService?.status ===
                      'DEVUELTO_FORMAL' ? (
                        <>
                          Enviando <strong>subsanación formal</strong> (sin
                          consumir intento) al profesional{' '}
                          <strong>
                            {activeServiceModal.article.assignedProfessionalName}
                          </strong>
                          . Meta institucional: <strong>&le; 20%</strong>.
                        </>
                      ) : (
                        <>
                          Enviando{' '}
                          <strong>
                            Intento{' '}
                            {(activeServiceModal.article.similarityService
                              ?.attempts?.length || 0) + 1}{' '}
                            de 3
                          </strong>{' '}
                          al profesional{' '}
                          <strong>
                            {activeServiceModal.article.assignedProfessionalName}
                          </strong>
                          . Meta institucional: <strong>&le; 20%</strong>.
                        </>
                      )}
                    </AlertDescription>
                  </Alert>

                  <div className="space-y-1.5">
                    <Label htmlFor="svc-sim-manuscript" required>
                      Adjuntar Manuscrito (.docx / .pdf)
                    </Label>
                    <Input
                      id="svc-sim-manuscript"
                      type="file"
                      required
                      accept=".doc,.docx,.pdf"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          void uploadFile(
                            'svc_manuscript',
                            f,
                            activeServiceModal.article.articleCode,
                          );
                        }
                      }}
                      className={FILE_INPUT_CLASS}
                    />
                    {uploadedFiles.svc_manuscript ? (
                      <div className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
                        <CheckCircle2
                          className="size-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span>{uploadedFiles.svc_manuscript.fileName}</span>
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {activeServiceModal.service === 'TRADUCCION' ? (
                <div className="space-y-3">
                  {(activeServiceModal.article.quartile === 'Q3' ||
                    activeServiceModal.article.quartile === 'Q4') ? (
                    <Alert tone="warning">
                      <AlertTitle>Nota Lineamiento 2026</AlertTitle>
                      <AlertDescription>
                        La revista está registrada en{' '}
                        {activeServiceModal.article.quartile}. El servicio ENAGO
                        prioriza revistas Q1 y Q2; su solicitud quedará sujeta a
                        revisión de Dirección de Investigación.
                      </AlertDescription>
                    </Alert>
                  ) : null}

                  <div className="space-y-1.5">
                    <Label htmlFor="svc-trans-type" required>
                      Tipo de Servicio ENAGO
                    </Label>
                    <Select
                      value={svcTransType}
                      onValueChange={setSvcTransType}
                    >
                      <SelectTrigger id="svc-trans-type">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Traducción + Edición">
                          Traducción + Edición
                        </SelectItem>
                        <SelectItem value="Corrección de estilo">
                          Corrección de estilo
                        </SelectItem>
                        <SelectItem value="Edición sustantiva">
                          Edición sustantiva
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="svc-trans-manuscript" required>
                      Manuscrito para Cotizar en ENAGO
                    </Label>
                    <Input
                      id="svc-trans-manuscript"
                      type="file"
                      required
                      accept=".doc,.docx,.pdf"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          void uploadFile(
                            'svc_manuscript',
                            f,
                            activeServiceModal.article.articleCode,
                          );
                        }
                      }}
                      className={FILE_INPUT_CLASS}
                    />
                    {uploadedFiles.svc_manuscript ? (
                      <div className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
                        <CheckCircle2
                          className="size-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span>{uploadedFiles.svc_manuscript.fileName}</span>
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {activeServiceModal.service === 'APC' ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                    <div className="space-y-1">
                      <Label htmlFor="svc-apc-publisher" required>
                        Editorial Beneficiaria
                      </Label>
                      <Input
                        id="svc-apc-publisher"
                        required
                        value={svcPublisher}
                        onChange={(e) => setSvcPublisher(e.target.value)}
                      />
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="svc-apc-inv-num" required>
                        Número de Factura
                      </Label>
                      <Input
                        id="svc-apc-inv-num"
                        required
                        value={svcInvoiceNum}
                        onChange={(e) => setSvcInvoiceNum(e.target.value)}
                        className="font-mono"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="svc-apc-currency">Moneda</Label>
                      <Select
                        value={svcCurrency}
                        onValueChange={setSvcCurrency}
                      >
                        <SelectTrigger id="svc-apc-currency">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="USD">USD</SelectItem>
                          <SelectItem value="CHF">CHF</SelectItem>
                          <SelectItem value="EUR">EUR</SelectItem>
                          <SelectItem value="GBP">GBP</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="svc-apc-amount" required>
                        Valor Factura en Divisa
                      </Label>
                      <Input
                        id="svc-apc-amount"
                        type="number"
                        step="0.01"
                        required
                        value={svcInvoiceAmount}
                        onChange={(e) => setSvcInvoiceAmount(e.target.value)}
                        className="tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <div className="space-y-1">
                      <Label htmlFor="svc-apc-acc">
                        1. Carta Oficial de Aceptación
                      </Label>
                      <Input
                        id="svc-apc-acc"
                        type="file"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            void uploadFile(
                              'svc_acceptance',
                              f,
                              activeServiceModal.article.articleCode,
                            );
                          }
                        }}
                        className={FILE_INPUT_CLASS}
                      />
                      {uploadedFiles.svc_acceptance ? (
                        <div className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
                          <CheckCircle2
                            className="size-3.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span>{uploadedFiles.svc_acceptance.fileName}</span>
                        </div>
                      ) : null}
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="svc-apc-inv">
                        2. Factura / Invoice APC
                      </Label>
                      <Input
                        id="svc-apc-inv"
                        type="file"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            void uploadFile(
                              'svc_invoice',
                              f,
                              activeServiceModal.article.articleCode,
                            );
                          }
                        }}
                        className={FILE_INPUT_CLASS}
                      />
                      {uploadedFiles.svc_invoice ? (
                        <div className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
                          <CheckCircle2
                            className="size-3.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span>{uploadedFiles.svc_invoice.fileName}</span>
                        </div>
                      ) : null}
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="svc-apc-pg01">
                        3. Formato Transferencia Internacional / PG01
                      </Label>
                      <Input
                        id="svc-apc-pg01"
                        type="file"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            void uploadFile(
                              'svc_pg01',
                              f,
                              activeServiceModal.article.articleCode,
                            );
                          }
                        }}
                        className={FILE_INPUT_CLASS}
                      />
                      {uploadedFiles.svc_pg01 ? (
                        <div className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
                          <CheckCircle2
                            className="size-3.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span>{uploadedFiles.svc_pg01.fileName}</span>
                        </div>
                      ) : null}
                    </div>
                  </div>
                </div>
              ) : null}

              {activeServiceModal.service === 'REPORTE_METRIK' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                  <div className="space-y-1">
                    <Label htmlFor="svc-rep-stage" required>
                      Estado Actual
                    </Label>
                    <Select value={svcStage} onValueChange={setSvcStage}>
                      <SelectTrigger id="svc-rep-stage">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="POSTULADO">
                          Postulado (Corte Semestre 1 - Mayo)
                        </SelectItem>
                        <SelectItem value="ACEPTADO">Aceptado</SelectItem>
                        <SelectItem value="PUBLICADO">Publicado</SelectItem>
                        <SelectItem value="INDEXADO">
                          Indexado en Scopus / WoS (Corte Noviembre)
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="svc-rep-year">Año / Mes Publicación</Label>
                    <div className="grid grid-cols-3 gap-2">
                      <Input
                        id="svc-rep-year"
                        type="number"
                        value={svcYear}
                        onChange={(e) => setSvcYear(e.target.value)}
                        className="tabular-nums"
                      />
                      <Input
                        value={svcMonth}
                        onChange={(e) => setSvcMonth(e.target.value)}
                        placeholder="Ej: Octubre"
                        aria-label="Mes de publicación"
                        className="col-span-2"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="svc-rep-doi">DOI</Label>
                    <Input
                      id="svc-rep-doi"
                      value={svcDoi}
                      onChange={(e) => setSvcDoi(e.target.value)}
                      placeholder="10.xxxx/..."
                      className="font-mono"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="svc-rep-vol">Volumen / Número</Label>
                    <Input
                      id="svc-rep-vol"
                      value={svcVolume}
                      onChange={(e) => setSvcVolume(e.target.value)}
                      placeholder="Vol. 18(2)"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="svc-rep-eid">EID Scopus</Label>
                    <Input
                      id="svc-rep-eid"
                      value={svcEid}
                      onChange={(e) => setSvcEid(e.target.value)}
                      placeholder="2-s2.0-..."
                      className="font-mono"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="svc-rep-url">
                      URL Pública del Artículo
                    </Label>
                    <Input
                      id="svc-rep-url"
                      value={svcPublicUrl}
                      onChange={(e) => setSvcPublicUrl(e.target.value)}
                      placeholder="https://..."
                    />
                  </div>

                  <div className="space-y-1 sm:col-span-2">
                    <Label htmlFor="svc-rep-bonga">
                      URL Repositorio Institucional Bonga (Opcional)
                    </Label>
                    <Input
                      id="svc-rep-bonga"
                      value={svcBonga}
                      onChange={(e) => setSvcBonga(e.target.value)}
                      placeholder="https://bonga.unisimon.edu.co/..."
                    />
                  </div>

                  <div className="space-y-1 sm:col-span-2">
                    <Label htmlFor="svc-rep-pdf">
                      PDF Publicado / Versión Aceptada (Repositorio Bonga)
                    </Label>
                    <Input
                      id="svc-rep-pdf"
                      type="file"
                      accept=".pdf"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          void uploadFile(
                            'svc_pdf',
                            f,
                            activeServiceModal.article.articleCode,
                          );
                        }
                      }}
                      className={FILE_INPUT_CLASS}
                    />
                    {uploadedFiles.svc_pdf ? (
                      <div className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
                        <CheckCircle2
                          className="size-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span>{uploadedFiles.svc_pdf.fileName}</span>
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : null}

              <div className="space-y-1.5">
                <Label htmlFor="svc-author-notes">
                  Comentarios u Observaciones del Investigador
                </Label>
                <Textarea
                  id="svc-author-notes"
                  rows={3}
                  value={svcNotes}
                  onChange={(e) => setSvcNotes(e.target.value)}
                  placeholder="Indicaciones adicionales para el profesional de Publicaciones..."
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setActiveServiceModal(null)}
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  loading={submitting || Boolean(uploadingField)}
                  disabled={submitting || Boolean(uploadingField)}
                >
                  {submitting
                    ? 'Enviando...'
                    : uploadingField
                      ? 'Subiendo archivo...'
                      : extractArticleServiceActionRequired(
                            activeServiceModal.article,
                          ).items.some(
                            (i) =>
                              i.service === activeServiceModal.service &&
                              i.kind === 'SUBSANAR',
                          )
                        ? 'Enviar subsanación y reanudar trámite'
                        : 'Radicar en este Expediente'}
                </Button>
              </div>
            </form>
          )
        ) : null}
      </MetrikResponsiveSheet>

      {/* DIALOG: Consulta de Metadatos en Scopus / Crossref / OpenAlex (Reemplaza window.prompt) */}
      <Dialog
        open={lookupDialogMode !== null}
        onOpenChange={(open) => {
          if (!open) setLookupDialogMode(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {lookupDialogMode === 'article'
                ? 'Autocompletar Artículo por DOI o EID Scopus'
                : 'Verificar ISSN o Nombre de Revista en Scopus'}
            </DialogTitle>
            <DialogDescription>
              {lookupDialogMode === 'article'
                ? 'Ingrese el DOI (ej. 10.1038/s41598-026-43638-x) o el EID de Scopus (ej. 2-s2.0-85185721685) para consultar título, revista, editorial, ISSN y cuartil.'
                : 'Ingrese el código ISSN o el nombre oficial de la revista destino para consultar su cobertura en Scopus y OpenAlex.'}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleLookupDialogSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="dialog-scopus-query" required>
                {lookupDialogMode === 'article'
                  ? 'DOI o EID de Scopus'
                  : 'ISSN o Nombre de la Revista'}
              </Label>
              <Input
                id="dialog-scopus-query"
                required
                value={lookupDialogQuery}
                onChange={(e) => setLookupDialogQuery(e.target.value)}
                placeholder={
                  lookupDialogMode === 'article'
                    ? '10.1038/... o 2-s2.0-...'
                    : 'XXXX-XXXX o nombre de la revista'
                }
                className="font-mono"
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setLookupDialogMode(null)}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                variant="primary"
                loading={lookupBusy}
                disabled={lookupBusy || !lookupDialogQuery.trim()}
              >
                Consultar y Autocompletar
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
