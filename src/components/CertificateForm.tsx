'use client';

import { useState, useEffect } from 'react';
import {
  X, FileText, Download, ChevronRight, ChevronLeft, Check, Loader2,
  BookOpen, Search, Newspaper, CheckSquare, Square, Building2, Globe2,
  ShieldCheck, Upload, ExternalLink, AlertTriangle, Sparkles, Send,
} from 'lucide-react';
import {
  OFFICIAL_MINCIENCIAS_PRODUCTS,
  getMincienciasProduct,
  resolveProductBundleTemplates,
  getTemplateById,
  monthOptions,
  type CertificateCategory,
  type CreditSource,
  type MincienciasProductCode,
  type OriginType,
  type PublicationType,
} from '@/lib/certificateTemplateMap';
import { generateCertificate } from '@/lib/certificateGenerator';
import { createClient } from '@/lib/supabase/client';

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
  generatedData?: Record<string, any>;
}

interface CertificateFormProps {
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
  chapters: { id: string; title: string; authors: string[]; start_page?: number | null; end_page?: number | null }[];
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

type WizardStep = 1 | 2 | 3 | 4;

const MONTH_NAMES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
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

export default function CertificateForm({ onClose, onGenerated, prefillData }: CertificateFormProps) {
  const supabase = createClient();
  const gd = prefillData?.generatedData || {};

  const initialOrigin: OriginType =
    gd.origin_type ||
    (prefillData?.editorialType === 'editorial_extranjera' || (prefillData?.certificateType || '').includes('extranjera') || (prefillData?.certificateType || '').includes('externa')
      ? 'externo'
      : 'interno');

  const initialProduct: MincienciasProductCode =
    gd.product_code || inferProductFromLegacy(prefillData?.certificateType, prefillData?.documentCategory);

  const [step, setStep] = useState<WizardStep>(prefillData ? 2 : 1);
  const [originType, setOriginType] = useState<OriginType>(initialOrigin);
  const [productCode, setProductCode] = useState<MincienciasProductCode>(initialProduct);
  const [subtype, setSubtype] = useState<PublicationType>(
    (gd.subtype as PublicationType) ||
    (initialProduct === 'CAP_LIB' ? 'capitulo' : 'libro')
  );
  const [creditSource, setCreditSource] = useState<CreditSource>(
    (gd.credit_source as CreditSource) ||
    (gd.proyecto_nombre ? 'proyecto' : initialOrigin === 'externo' ? 'editorial_extranjera' : 'usb')
  );
  const [includePeerReviewCert, setIncludePeerReviewCert] = useState(false);
  const [specialDeclarationTemplate, setSpecialDeclarationTemplate] = useState<string | null>(null);

  // Verification checklist state
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});
  const [supportFiles, setSupportFiles] = useState<{ label: string; url: string; path?: string }[]>(
    Array.isArray(gd.support_files) ? gd.support_files : []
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
  const today = new Date();
  const [formData, setFormData] = useState<Record<string, any>>({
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
  });

  // Requester tracking & workflow target
  const [requesterName, setRequesterName] = useState(prefillData?.requesterName || gd.nombre_investigador || '');
  const [requesterEmail, setRequesterEmail] = useState(prefillData?.requesterEmail || gd.correo || '');
  const [requestChannel, setRequestChannel] = useState<string>(prefillData?.requestChannel || 'portal_web');
  const [workflowTarget, setWorkflowTarget] = useState<'en_firma' | 'generado'>('en_firma');

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');

  const productDef = getMincienciasProduct(productCode)!;
  const activeChecklist = originType === 'interno' ? productDef.internalChecklist : productDef.externalChecklist;
  const allRequiredChecked = activeChecklist.filter(i => i.required).every(i => Boolean(checkedItems[i.id]));

  // Sync default workflowTarget with product signer authority
  useEffect(() => {
    setWorkflowTarget(productDef.signer === 'vicerrector' ? 'en_firma' : 'generado');
  }, [productDef.signer]);

  // Sync subtype when productCode changes
  useEffect(() => {
    if (productCode === 'CAP_LIB' && subtype === 'libro') {
      setSubtype('capitulo');
    } else if (productCode !== 'CAP_LIB' && productCode !== 'LIB_DIV') {
      setSubtype('libro');
    }
    if (originType === 'interno') {
      setFormData((prev: Record<string, any>) => ({
        ...prev,
        editorial: prev.editorial || 'Ediciones Universidad Simón Bolívar',
        ciudad: prev.ciudad || 'Barranquilla, Colombia',
      }));
      if (creditSource === 'editorial_extranjera') setCreditSource('usb');
    } else {
      if (creditSource === 'usb' && !formData.proyecto_nombre) setCreditSource('editorial_extranjera');
    }
  }, [productCode, originType]);

  // Load books/journals when in Step 2 (Interno)
  useEffect(() => {
    if (step === 2 && originType === 'interno') {
      loadCatalog();
    }
  }, [step, originType, productCode]);

  const loadCatalog = async () => {
    setLoadingCatalog(true);
    try {
      const [{ data: bData }, { data: chData }, { data: jData }] = await Promise.all([
        supabase.from('books').select('id, title, isbn_digital, isbn_print, editorial, year_published, book_type, repository_url').order('title'),
        supabase.from('book_chapters').select('book_id'),
        supabase.from('journals').select('id, name, issn_online, issn_print, editor_name, ojs_url').order('name'),
      ]);
      const chMap = new Map<string, number>();
      (chData || []).forEach((c: any) => chMap.set(c.book_id, (chMap.get(c.book_id) || 0) + 1));
      const mappedBooks: BookOption[] = (bData || []).map((b: any) => ({
        ...b,
        authors: [],
        editors: [],
        chapters: [],
        _chapterCount: chMap.get(b.id) || 0,
      }));
      setBooks(mappedBooks);
      setJournals(jData || []);

      // Auto-resolve Bonga URL if opening an existing request whose book is in catalog
      setFormData((prev: Record<string, any>) => {
        if (prev.url_bonga || prev.enlace_repositorio) return prev;
        const normIsbn = (s: any) => String(s || '').replace(/[^0-9Xx]/g, '').toUpperCase();
        const normTxt = (s: any) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
        const targetIsbns = [prev.isbn_digital, prev.isbn_impreso, prev.isbn_deposito, prev.codigo_issn_isbn]
          .map(normIsbn)
          .filter((x) => x.length >= 10);
        const targetTitle = normTxt(prev.libro_titulo || prev.titulo_obra || prev.titulo_publicacion);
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
    }
    setLoadingCatalog(false);
  };

  const handleSelectInternalBook = async (book: BookOption) => {
    setLoadingCatalog(true);
    try {
      const [{ data: authorsData }, { data: chaptersData }] = await Promise.all([
        supabase.from('book_authors').select('role, people(full_name)').eq('book_id', book.id).order('author_order'),
        supabase.from('book_chapters').select('id, title, chapter_number, start_page, end_page').eq('book_id', book.id).order('chapter_number'),
      ]);

      const chIds = (chaptersData || []).map((c: any) => c.id);
      let chAuthors: any[] = [];
      if (chIds.length > 0) {
        const { data } = await supabase.from('chapter_authors').select('chapter_id, people(full_name)').in('chapter_id', chIds).order('author_order');
        chAuthors = data || [];
      }

      const isEd = (r: string) => /editor|compilad/i.test(r || '');
      const bAuthors = (authorsData || []).filter((a: any) => !isEd(a.role)).map((a: any) => a.people?.full_name).filter(Boolean);
      const bEditors = (authorsData || []).filter((a: any) => isEd(a.role)).map((a: any) => a.people?.full_name).filter(Boolean);
      const bChapters = (chaptersData || []).map((ch: any) => ({
        id: ch.id,
        title: ch.title || 'Sin título',
        start_page: ch.start_page,
        end_page: ch.end_page,
        authors: chAuthors.filter((ca: any) => ca.chapter_id === ch.id).map((ca: any) => ca.people?.full_name).filter(Boolean),
      }));

      const enriched: BookOption = {
        ...book,
        authors: bAuthors.length > 0 ? bAuthors : bEditors,
        editors: bEditors,
        chapters: bChapters,
      };
      setSelectedBook(enriched);
      setSelectedMultiChapterIds(bChapters.map((c: { id: string }) => c.id));

      // Smart chapter mode selection when the book has chapters in DB:
      // 1) If in CAP_LIB or LIB_DIV and book has >1 chapter, Check if requester/author matches specific chapter(s);
      //    otherwise default to 'varios_capitulos' (full chapter table) or auto-select Chapter 1 so capitulo_titulo is NEVER empty!
      const searchAuthorHint = (formData.nombre_autor || formData.nombre_investigador || requesterName || '').trim().toLowerCase();
      const matchingChaps = searchAuthorHint.length >= 4
        ? bChapters.filter((ch: { authors: string[] }) =>
            ch.authors.some((a: string) => a.toLowerCase().includes(searchAuthorHint) || searchAuthorHint.includes(a.toLowerCase()))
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
          nextChapterPages = matchingChaps[0].start_page && matchingChaps[0].end_page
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

      const yr = enriched.year_published ? String(enriched.year_published) : formData.anio_publicacion;
      const bongaUrl = (enriched.repository_url || '')
        .trim()
        .replace(/^http:\/\/hdl\.handle\.net\//i, 'https://hdl.handle.net/')
        .replace(/^http:\/\/bonga\.unisimon\.edu\.co\//i, 'https://bonga.unisimon.edu.co/');
      setFormData((prev: Record<string, any>) => ({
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

      // Auto-check internal items since loaded directly from Unisimón DB
      const autoChecks: Record<string, boolean> = {};
      productDef.internalChecklist.forEach(i => { autoChecks[i.id] = true; });
      setCheckedItems(autoChecks);
    } finally {
      setLoadingCatalog(false);
    }
  };

  const handleSelectChapter = (ch: BookOption['chapters'][0]) => {
    setSelectedChapterId(ch.id);
    const pags = ch.start_page && ch.end_page ? `${ch.start_page}-${ch.end_page}` : '';
    setFormData((prev: Record<string, any>) => ({
      ...prev,
      capitulo_titulo: ch.title,
      autores: ch.authors.join(', ') || prev.autores,
      paginas: pags || prev.paginas || '',
    }));
  };

  const handleSelectInternalJournal = (j: JournalOption) => {
    setFormData((prev: Record<string, any>) => ({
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
    productDef.internalChecklist.forEach(i => { autoChecks[i.id] = true; });
    setCheckedItems(autoChecks);
  };

  const handleUploadSupportPdf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingSupport(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('kind', 'support');
      fd.append('label', originType === 'externo' ? `Certificado Editorial Externa (${file.name})` : file.name);
      if (prefillData?.solicitudId) fd.append('certificate_id', prefillData.solicitudId);
      fd.append('file', file);

      const res = await fetch('/api/certificates/upload', { method: 'POST', body: fd });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Error subiendo soporte');
      setSupportFiles(prev => [...prev, { label: `Certificado Editorial (${file.name})`, url: json.url, path: json.storagePath }]);
      setCheckedItems(prev => ({ ...prev, ext_cert_editorial: true }));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setUploadingSupport(false);
    }
  };

  const updateField = (key: string, val: any) => {
    setFormData((prev: Record<string, any>) => ({ ...prev, [key]: val }));
  };

  const bundleItems = specialDeclarationTemplate
    ? [{ templateId: specialDeclarationTemplate, roleLabel: 'Declaración Juramentada de Autor' }]
    : resolveProductBundleTemplates({
        originType,
        productCode,
        subtype,
        creditSource,
        includePeerReviewCert,
      });

  // Page limit check for NO_ESP
  const maxNoEspPages =
    formData.tipo_producto === 'Cartilla divulgativa' ? 25
    : formData.tipo_producto === 'Manual no especializado' ? 20
    : 8;
  const enteredPages = parseInt(String(formData.paginas_totales || '').replace(/\D/g, ''), 10);
  const exceedsNoEspLimit = productCode === 'NO_ESP' && !isNaN(enteredPages) && enteredPages > maxNoEspPages;

  const handleProjectAndGenerate = async () => {
    setGenerating(true);
    setError('');

    try {
      // Prepare multi-chapters array if needed
      const baseData: Record<string, any> = {
        ...formData,
        origin_type: originType,
        product_code: productCode,
        subtype,
        credit_source: creditSource,
        support_files: supportFiles,
        checklist_verified: checkedItems,
      };

      if (subtype === 'capitulo' && (productCode === 'CAP_LIB' || productCode === 'LIB_DIV') && !String(baseData.capitulo_titulo || '').trim()) {
        throw new Error('Debes indicar o seleccionar el título del capítulo individual, o cambiar la modalidad a "Varios Capítulos (Tabla)".');
      }

      if (
        selectedBook &&
        selectedBook.chapters.length > 0 &&
        (subtype === 'varios_capitulos' || productCode === 'LIB' || (productCode === 'LIB_DIV' && subtype === 'libro'))
      ) {
        const chosen =
          subtype === 'varios_capitulos'
            ? selectedBook.chapters.filter(c => selectedMultiChapterIds.includes(c.id))
            : selectedBook.chapters;
        baseData.capitulos = chosen.map((ch, idx) => {
          const pags = ch.start_page && ch.end_page ? `${ch.start_page}-${ch.end_page}` : 'Edición digital';
          const authStr = ch.authors.length > 0 ? ch.authors.join(', ') : 'Autor(es) registrado(s)';
          return {
            cap_numero: String(idx + 1),
            cap_titulo: ch.title.replace(/\s+/g, ' ').trim(),
            cap_autores: authStr,
            paginas: pags,
            cap_autores_pags: pags !== 'Edición digital' ? `${authStr} (Págs. ${pags})` : authStr,
          };
        });
      }

      const batchGroupId = bundleItems.length > 1 ? (baseData.batch_group_id || `PKG-${Date.now()}`) : undefined;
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

      for (let i = 0; i < bundleItems.length; i++) {
        const item = bundleItems[i];
        const tpl = getTemplateById(item.templateId);
        // Determine status per certificate: if template is signed by Jefe, can be 'generado' or follow workflowTarget
        const itemStatus =
          tpl?.signer === 'jefe' && workflowTarget === 'en_firma' && bundleItems.length > 1
            ? 'generado'
            : workflowTarget;

        const itemPayloadData: Record<string, any> = {
          ...baseData,
          batch_group_id: batchGroupId,
          bundle_index: i + 1,
          bundle_total: bundleItems.length,
          bundle_role_label: item.roleLabel,
        };
        // Each certificate in a bundle MUST get its own unique QR verification code unless re-generating single
        if (i > 0) {
          delete itemPayloadData.verification_code;
        }

        let certId: string | undefined;
        let assignedConsecutive: string | number | undefined;

        if (i === 0 && prefillData?.solicitudId) {
          // Update existing professor request row into Certificate #1
          certId = prefillData.solicitudId;
          assignedConsecutive = prefillData.consecutive_number;
          await supabase.from('certificates').update({
            certificate_type: item.templateId,
            recipient_name: recipient,
            recipient_cedula: baseData.numero_documento || baseData.cedula || null,
            title_reference: titleRef,
            description: `${item.roleLabel} · ${originType === 'externo' ? 'Editorial Externa' : 'Sello Unisimón'}`,
            document_category: tpl?.category || 'aval',
            publication_type: subtype,
            editorial_type: originType === 'externo' ? 'editorial_extranjera' : 'sello_propio',
            template_file: tpl?.templateFile || null,
            generated_data: itemPayloadData,
            requester_name: requesterName || null,
            requester_email: requesterEmail || null,
            request_channel: requestChannel || 'portal_web',
            status: itemStatus,
          }).eq('id', certId);
        } else {
          // Insert new certificate row
          const { data: inserted, error: insErr } = await supabase.from('certificates').insert({
            certificate_type: item.templateId,
            recipient_name: recipient,
            recipient_cedula: baseData.numero_documento || baseData.cedula || null,
            recipient_document_type: baseData.tipo_documento || 'C.C.',
            title_reference: titleRef,
            description: `${item.roleLabel} · ${originType === 'externo' ? 'Editorial Externa' : 'Sello Unisimón'}`,
            document_category: tpl?.category || 'aval',
            publication_type: subtype,
            editorial_type: originType === 'externo' ? 'editorial_extranjera' : 'sello_propio',
            template_file: tpl?.templateFile || null,
            generated_data: itemPayloadData,
            requester_name: requesterName || null,
            requester_email: requesterEmail || null,
            request_channel: requestChannel || 'portal_web',
            status: itemStatus,
          }).select('id, consecutive_number').single();

          if (insErr) throw insErr;
          certId = inserted?.id;
          assignedConsecutive = inserted?.consecutive_number;
        }

        // Generate .docx with embedded QR code + auto-download locally
        const genRes = await generateCertificate(item.templateId, itemPayloadData, assignedConsecutive, {
          autoDownload: true,
        });

        if (!genRes.success) {
          throw new Error(genRes.error || `Error al generar ${item.roleLabel}`);
        }

        // Save verification_code in DB AND upload projected .docx to Supabase Storage so Lizyany can download it!
        if (certId) {
          const finalGd = {
            ...itemPayloadData,
            verification_code: genRes.verificationCode,
            verification_url: genRes.verificationUrl,
          };
          await supabase.from('certificates').update({ generated_data: finalGd }).eq('id', certId);

          if (genRes.blob) {
            const upForm = new FormData();
            upForm.append('certificate_id', certId);
            upForm.append('kind', 'projected');
            upForm.append('file', new File([genRes.blob], genRes.fileName, {
              type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            }));
            await fetch('/api/certificates/upload', { method: 'POST', body: upForm }).catch(() => {});
          }
        }
      }

      onGenerated();
    } catch (err: any) {
      console.error('Error projecting certificates:', err);
      setError(err.message || 'Ocurrió un error al proyectar el certificado.');
    } finally {
      setGenerating(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    width: '100%', padding: '9px 12px', borderRadius: '9px',
    border: '1.5px solid #CBD5E1', fontSize: '13px', color: '#0F172A', outline: 'none',
  };

  const labelStyle: React.CSSProperties = {
    display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '4px',
  };

  const filteredBooks = books.filter(b =>
    !catalogSearch.trim() ||
    b.title.toLowerCase().includes(catalogSearch.toLowerCase()) ||
    (b.isbn_digital || '').includes(catalogSearch) ||
    (b.isbn_print || '').includes(catalogSearch)
  ).slice(0, 30);

  return (
    <div style={{
      position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.55)', backdropFilter: 'blur(4px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '16px',
    }}>
      <div style={{
        background: 'white', borderRadius: '18px', width: '100%', maxWidth: '880px',
        maxHeight: '92vh', display: 'flex', flexDirection: 'column',
        boxShadow: '0 24px 64px rgba(0,0,0,0.25)', overflow: 'hidden',
      }}>
        {/* Header */}
        <div style={{
          padding: '18px 24px', borderBottom: '1px solid #E2E8F0',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#F8FAFC',
        }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800, color: '#0F172A' }}>
                {prefillData ? 'Auditar y Proyectar Solicitud Docente' : 'Proyectar Certificado / Aval Oficial (Minciencias 2024)'}
              </h3>
              <span style={{
                padding: '2px 9px', borderRadius: '999px', fontSize: '11px', fontWeight: 700,
                background: originType === 'interno' ? '#DCFCE7' : '#FFEDD5',
                color: originType === 'interno' ? '#166534' : '#C2410C',
              }}>
                {originType === 'interno' ? '🏛️ Interno (Unisimón)' : '🌐 Externo (Ed. Externa)'}
              </span>
            </div>
            <div style={{ fontSize: '12px', color: '#64748B', marginTop: '3px' }}>
              Paso {step} de 4 · {step === 1 ? 'Origen y Producto' : step === 2 ? 'Verificación de Requisitos' : step === 3 ? 'Datos del Certificado' : 'Confirmación, QR y Firma'}
            </div>
          </div>
          <button onClick={onClose} style={{ border: 'none', background: '#E2E8F0', borderRadius: '8px', padding: '7px', cursor: 'pointer' }}>
            <X size={18} color="#334155" />
          </button>
        </div>

        {/* Step Progress Bar */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '4px', padding: '0 24px', background: '#F8FAFC', paddingBottom: '10px' }}>
          {[
            { n: 1, t: '1. Origen y Producto' },
            { n: 2, t: '2. Auditoría Requisitos' },
            { n: 3, t: '3. Datos Unificados' },
            { n: 4, t: '4. Proyectar + QR' },
          ].map(s => (
            <div
              key={s.n}
              onClick={() => { if (s.n < step) setStep(s.n as WizardStep); }}
              style={{
                padding: '6px 10px', borderRadius: '8px', fontSize: '11.5px', fontWeight: 700, textAlign: 'center',
                cursor: s.n < step ? 'pointer' : 'default',
                background: step === s.n ? '#09843B' : step > s.n ? '#DCFCE7' : '#E2E8F0',
                color: step === s.n ? 'white' : step > s.n ? '#166534' : '#64748B',
              }}
            >
              {s.t}
            </div>
          ))}
        </div>

        {/* Body */}
        <div style={{ padding: '22px 24px', overflowY: 'auto', flex: 1 }}>
          {/* ============================================================== */}
          {/* STEP 1: ROOT ORIGIN (INTERNO VS EXTERNO) + 8 OFFICIAL PRODUCTS */}
          {/* ============================================================== */}
          {step === 1 && (
            <div style={{ display: 'grid', gap: '20px' }}>
              <div>
                <label style={{ ...labelStyle, fontSize: '13px', marginBottom: '8px' }}>
                  1. Selecciona el origen editorial de la publicación:
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '12px' }}>
                  <div
                    onClick={() => { setOriginType('interno'); setSpecialDeclarationTemplate(null); }}
                    style={{
                      padding: '16px', borderRadius: '14px', cursor: 'pointer',
                      border: originType === 'interno' ? '2.5px solid #09843B' : '1.5px solid #E2E8F0',
                      background: originType === 'interno' ? '#F0FDF4' : 'white',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 800, fontSize: '14.5px', color: '#0F172A', marginBottom: '4px' }}>
                      <Building2 size={20} color="#09843B" /> Publicación Interna (Sello Unisimón)
                    </div>
                    <p style={{ margin: 0, fontSize: '12px', color: '#475569', lineHeight: 1.45 }}>
                      Ediciones Universidad Simón Bolívar fue testigo directo del proceso editorial y evaluación por pares. Pre-carga desde base de datos sin exigir certificado externo.
                    </p>
                  </div>

                  <div
                    onClick={() => { setOriginType('externo'); setSpecialDeclarationTemplate(null); }}
                    style={{
                      padding: '16px', borderRadius: '14px', cursor: 'pointer',
                      border: originType === 'externo' ? '2.5px solid #EA580C' : '1.5px solid #E2E8F0',
                      background: originType === 'externo' ? '#FFF7ED' : 'white',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 800, fontSize: '14.5px', color: '#0F172A', marginBottom: '4px' }}>
                      <Globe2 size={20} color="#EA580C" /> Publicación Externa (Editorial Externa)
                    </div>
                    <p style={{ margin: 0, fontSize: '12px', color: '#475569', lineHeight: 1.45 }}>
                      Publicación con editorial externa. Activa auditoría obligatoria del <strong>Certificado de la Editorial Editora</strong> + filiación institucional Unisimón.
                    </p>
                  </div>
                </div>
              </div>

              <div>
                <label style={{ ...labelStyle, fontSize: '13px', marginBottom: '8px' }}>
                  2. Selecciona el Producto Oficial a certificar (habilitados los 8 en {originType === 'interno' ? 'Interno' : 'Externo'}):
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))', gap: '10px' }}>
                  {OFFICIAL_MINCIENCIAS_PRODUCTS.map(prod => {
                    const isSelected = !specialDeclarationTemplate && productCode === prod.code;
                    return (
                      <div
                        key={prod.code}
                        onClick={() => { setProductCode(prod.code); setSpecialDeclarationTemplate(null); }}
                        style={{
                          padding: '12px 14px', borderRadius: '12px', cursor: 'pointer',
                          border: isSelected ? '2px solid #09843B' : '1.5px solid #E2E8F0',
                          background: isSelected ? '#F0FDF4' : 'white',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                          <span style={{ fontSize: '19px' }}>{prod.icon}</span>
                          <span style={{
                            padding: '2px 7px', borderRadius: '999px', fontSize: '10px', fontWeight: 800,
                            background: prod.certificatesCount === 2 ? '#EDE9FE' : '#E2E8F0',
                            color: prod.certificatesCount === 2 ? '#6D28D9' : '#334155',
                          }}>
                            {prod.certificatesCount === 2 ? '2 Certificados' : '1 Certificado'}
                          </span>
                        </div>
                        <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#0F172A', lineHeight: 1.3 }}>
                          {prod.number}. {prod.shortTitle}
                        </div>
                        <div style={{ fontSize: '10.5px', color: '#64748B', marginTop: '4px' }}>
                          Firma: {prod.signer === 'vicerrector' ? 'Vicerrector' : 'Jefe Publicaciones'}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Optional Declaration helper */}
              <div style={{ paddingTop: '8px', borderTop: '1px dashed #E2E8F0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                <span style={{ fontSize: '12px', color: '#64748B' }}>¿Necesitas generar formato auxiliar de Declaración Juramentada de Autor?</span>
                <button
                  type="button"
                  onClick={() => {
                    setSpecialDeclarationTemplate(originType === 'externo' ? 'declaracion-autor-externa' : 'declaracion-autor');
                    setStep(3);
                  }}
                  style={{
                    padding: '6px 12px', borderRadius: '8px', border: '1px solid #CBD5E1',
                    background: '#F8FAFC', fontSize: '11.5px', fontWeight: 700, color: '#475569', cursor: 'pointer',
                  }}
                >
                  ✍️ Abrir Declaración de Autor
                </button>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* STEP 2: REQUIREMENTS CHECKLIST + SUPPORT FILES + DB PRELOAD    */}
          {/* ============================================================== */}
          {step === 2 && (
            <div style={{ display: 'grid', gap: '18px' }}>
              {/* Allow quick switch of Origin/Product if opened via prefillData */}
              <div style={{
                display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px',
                padding: '10px 14px', borderRadius: '10px', background: '#F8FAFC', border: '1px solid #E2E8F0',
              }}>
                <div style={{ fontSize: '13px', fontWeight: 700, color: '#0F172A' }}>
                  {productDef.icon} {productDef.number}. {productDef.title} ({productDef.certificatesCount === 2 ? 'Paquete de 2 Certificados' : '1 Certificado'})
                </div>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  style={{ border: 'none', background: 'transparent', color: '#09843B', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}
                >
                  Cambiar origen o tipología →
                </button>
              </div>

              {/* Professor's attached support files (from Portal or Forms) */}
              {supportFiles.length > 0 && (
                <div style={{ padding: '14px 16px', borderRadius: '12px', background: '#EFF6FF', border: '1px solid #BFDBFE' }}>
                  <div style={{ fontSize: '12px', fontWeight: 800, color: '#1E40AF', marginBottom: '8px' }}>
                    📎 Soportes adjuntos en el expediente ({supportFiles.length}) — Haz clic para revisar:
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                    {supportFiles.map((sf, idx) => (
                      <a
                        key={idx}
                        href={sf.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          display: 'inline-flex', alignItems: 'center', gap: '6px',
                          padding: '6px 12px', borderRadius: '8px', background: 'white',
                          border: '1px solid #93C5FD', color: '#1D4ED8', fontSize: '12px',
                          fontWeight: 700, textDecoration: 'none',
                        }}
                      >
                        <FileText size={13} /> {sf.label} <ExternalLink size={11} />
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {/* INTERNAL MODE: Search Unisimón Catalog */}
              {originType === 'interno' && (
                <div style={{ padding: '16px', borderRadius: '14px', background: '#F0FDF4', border: '1px solid #BBF7D0' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
                    <div style={{ fontSize: '13px', fontWeight: 800, color: '#14532D' }}>
                      🏛️ Catálogo Interno Sello Unisimón (Testigo Directo — Pre-carga automática)
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const all: Record<string, boolean> = {};
                        activeChecklist.forEach(i => { all[i.id] = true; });
                        setCheckedItems(all);
                      }}
                      style={{
                        padding: '5px 10px', borderRadius: '8px', border: '1px solid #86EFAC',
                        background: 'white', color: '#15803D', fontSize: '11.5px', fontWeight: 700, cursor: 'pointer',
                      }}
                    >
                      ✓ Marcar verificación interna completa
                    </button>
                  </div>

                  {productCode === 'ERL' || productCode === 'BOL' ? (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '8px', maxHeight: '160px', overflowY: 'auto' }}>
                      {journals.map(j => (
                        <button
                          key={j.id}
                          type="button"
                          onClick={() => handleSelectInternalJournal(j)}
                          style={{
                            textAlign: 'left', padding: '9px 12px', borderRadius: '9px', cursor: 'pointer',
                            border: formData.titulo_publicacion === j.name ? '2px solid #09843B' : '1px solid #CBD5E1',
                            background: 'white',
                          }}
                        >
                          <div style={{ fontSize: '12px', fontWeight: 700, color: '#0F172A' }}>
                            <Newspaper size={13} style={{ verticalAlign: 'middle', marginRight: '4px' }} /> {j.name}
                          </div>
                          <div style={{ fontSize: '10.5px', color: '#64748B' }}>ISSN: {j.issn_online || j.issn_print || '—'}</div>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <>
                      <div style={{ position: 'relative', marginBottom: '10px' }}>
                        <Search size={15} color="#64748B" style={{ position: 'absolute', left: '11px', top: '50%', transform: 'translateY(-50%)' }} />
                        <input
                          value={catalogSearch}
                          onChange={e => setCatalogSearch(e.target.value)}
                          placeholder="Buscar libro en BD Ediciones Unisimón por título o ISBN..."
                          style={{ ...inputStyle, paddingLeft: '34px' }}
                        />
                      </div>
                      {loadingCatalog ? (
                        <div style={{ fontSize: '12px', color: '#15803D', padding: '8px' }}>Cargando catálogo editorial...</div>
                      ) : (
                        <div style={{ maxHeight: '160px', overflowY: 'auto', display: 'grid', gap: '6px' }}>
                          {filteredBooks.map(b => (
                            <button
                              key={b.id}
                              type="button"
                              onClick={() => handleSelectInternalBook(b)}
                              style={{
                                textAlign: 'left', padding: '8px 12px', borderRadius: '8px', cursor: 'pointer',
                                border: selectedBook?.id === b.id ? '2px solid #09843B' : '1px solid #E2E8F0',
                                background: 'white', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                              }}
                            >
                              <div>
                                <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#0F172A' }}>{b.title}</div>
                                <div style={{ fontSize: '11px', color: '#64748B' }}>
                                  ISBN: {b.isbn_digital || b.isbn_print || '—'} · Año: {b.year_published || '—'}
                                  {b.repository_url ? ' · 🔗 En Bonga' : ''}
                                </div>
                              </div>
                              {(b._chapterCount || 0) > 0 && (
                                <span style={{ fontSize: '10.5px', fontWeight: 700, color: '#09843B', background: '#DCFCE7', padding: '2px 8px', borderRadius: '999px' }}>
                                  {b._chapterCount} cap.
                                </span>
                              )}
                            </button>
                          ))}
                        </div>
                      )}

                      {selectedBook && selectedBook.chapters.length > 0 && (productCode === 'CAP_LIB' || productCode === 'LIB_DIV') && (
                        <div style={{ marginTop: '12px', paddingTop: '10px', borderTop: '1px solid #BBF7D0' }}>
                          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '8px' }}>
                            <span style={{ fontSize: '12px', fontWeight: 700, color: '#14532D' }}>Modalidad capítulos:</span>
                            <button
                              type="button"
                              onClick={() => setSubtype('capitulo')}
                              style={{
                                padding: '4px 10px', borderRadius: '6px', fontSize: '11px', fontWeight: 700, cursor: 'pointer',
                                border: '1px solid #09843B', background: subtype === 'capitulo' ? '#09843B' : 'white', color: subtype === 'capitulo' ? 'white' : '#09843B',
                              }}
                            >
                              Capítulo individual
                            </button>
                            <button
                              type="button"
                              onClick={() => setSubtype('varios_capitulos')}
                              style={{
                                padding: '4px 10px', borderRadius: '6px', fontSize: '11px', fontWeight: 700, cursor: 'pointer',
                                border: '1px solid #09843B', background: subtype === 'varios_capitulos' ? '#09843B' : 'white', color: subtype === 'varios_capitulos' ? 'white' : '#09843B',
                              }}
                            >
                              Varios capítulos ({selectedMultiChapterIds.length})
                            </button>
                          </div>

                          <div style={{ maxHeight: '130px', overflowY: 'auto', display: 'grid', gap: '4px' }}>
                            {selectedBook.chapters.map(ch => {
                              const isChecked = subtype === 'varios_capitulos'
                                ? selectedMultiChapterIds.includes(ch.id)
                                : selectedChapterId === ch.id;
                              return (
                                <div
                                  key={ch.id}
                                  onClick={() => {
                                    if (subtype === 'varios_capitulos') {
                                      setSelectedMultiChapterIds(prev =>
                                        prev.includes(ch.id) ? prev.filter(x => x !== ch.id) : [...prev, ch.id]
                                      );
                                    } else {
                                      handleSelectChapter(ch);
                                    }
                                  }}
                                  style={{
                                    padding: '7px 10px', borderRadius: '7px', background: isChecked ? '#DCFCE7' : 'white',
                                    border: '1px solid #BBF7D0', cursor: 'pointer', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '8px',
                                  }}
                                >
                                  {isChecked ? <CheckSquare size={14} color="#09843B" /> : <Square size={14} color="#64748B" />}
                                  <div>
                                    <div style={{ fontWeight: 700, color: '#0F172A' }}>{ch.title}</div>
                                    <div style={{ fontSize: '10.5px', color: '#475569' }}>{ch.authors.join(', ')}</div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* EXTERNAL MODE: Upload or Link External Publisher Certificate */}
              {originType === 'externo' && (
                <div style={{ padding: '16px', borderRadius: '14px', background: '#FFF7ED', border: '1.5px solid #FDBA74' }}>
                  <div style={{ fontSize: '13px', fontWeight: 800, color: '#9A3412', marginBottom: '6px' }}>
                    🌐 Soporte Obligatorio — Certificado de la Editorial Externa Editora
                  </div>
                  <p style={{ margin: '0 0 12px', fontSize: '12px', color: '#7C2D12' }}>
                    Como la publicación fue editada fuera de Unisimón, verifica que el profesor haya aportado el certificado oficial de la editorial editora (o adjúntalo / enlázalo al expediente aquí):
                  </p>
                  <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
                    <label style={{
                      display: 'inline-flex', alignItems: 'center', gap: '6px',
                      padding: '8px 14px', borderRadius: '9px', background: '#EA580C',
                      color: 'white', fontSize: '12px', fontWeight: 700, cursor: 'pointer',
                    }}>
                      {uploadingSupport ? <Loader2 size={14} /> : <Upload size={14} />}
                      Adjuntar PDF Certificado Editorial Externa
                      <input type="file" accept=".pdf,.doc,.docx" onChange={handleUploadSupportPdf} style={{ display: 'none' }} />
                    </label>
                    <div style={{ display: 'flex', gap: '6px', flex: 1, minWidth: '240px' }}>
                      <input
                        value={externalSupportUrlInput}
                        onChange={e => setExternalSupportUrlInput(e.target.value)}
                        placeholder="O pegar URL en Bonga / Repositorio..."
                        style={inputStyle}
                      />
                      {externalSupportUrlInput.trim() && (
                        <button
                          type="button"
                          onClick={() => {
                            setSupportFiles(prev => [...prev, { label: 'Enlace Soporte Editorial Externa', url: externalSupportUrlInput.trim() }]);
                            setCheckedItems(prev => ({ ...prev, ext_cert_editorial: true }));
                            setExternalSupportUrlInput('');
                          }}
                          style={{
                            padding: '8px 12px', borderRadius: '9px', border: 'none',
                            background: '#0F172A', color: 'white', fontSize: '12px', fontWeight: 700, cursor: 'pointer',
                          }}
                        >
                          Añadir
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* CHECKLIST (BLOCKING) */}
              <div>
                <div style={{ fontSize: '13px', fontWeight: 800, color: '#0F172A', marginBottom: '8px' }}>
                  Lista de Verificación Oficial ({originType === 'externo' ? 'Auditoría Externa Bloqueante' : 'Verificación Interna'}):
                </div>
                <div style={{ display: 'grid', gap: '8px' }}>
                  {activeChecklist.map(item => {
                    const checked = Boolean(checkedItems[item.id]);
                    return (
                      <label
                        key={item.id}
                        onClick={() => setCheckedItems(prev => ({ ...prev, [item.id]: !checked }))}
                        style={{
                          display: 'flex', alignItems: 'flex-start', gap: '10px', padding: '12px 14px',
                          borderRadius: '11px', cursor: 'pointer',
                          border: checked ? '1.5px solid #22C55E' : '1.5px solid #CBD5E1',
                          background: checked ? '#F0FDF4' : 'white',
                        }}
                      >
                        <div style={{ marginTop: '2px' }}>
                          {checked ? <CheckSquare size={18} color="#16A34A" /> : <Square size={18} color="#94A3B8" />}
                        </div>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#0F172A' }}>{item.label}</div>
                          {item.hint && <div style={{ fontSize: '11px', color: '#EA580C', fontWeight: 700 }}>{item.hint}</div>}
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* STEP 3: UNIFIED FORM FIELDS (HANDLES SINGLE OR DUAL BUNDLE!)   */}
          {/* ============================================================== */}
          {step === 3 && (
            <div style={{ display: 'grid', gap: '18px' }}>
              {/* Dual-certificate configuration bar for LIB and CAP_LIB */}
              {!specialDeclarationTemplate && (productCode === 'LIB' || productCode === 'CAP_LIB') && (
                <div style={{
                  padding: '14px 16px', borderRadius: '12px', background: '#F5F3FF', border: '1.5px solid #DDD6FE',
                  display: 'grid', gap: '10px',
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                    <span style={{ fontSize: '13px', fontWeight: 800, color: '#5B21B6', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <Sparkles size={15} /> Configuración del Paquete Doble de Investigación (Aval + Créditos)
                    </span>
                    {productCode === 'CAP_LIB' && (
                      <select
                        value={subtype}
                        onChange={e => setSubtype(e.target.value as PublicationType)}
                        style={{ ...inputStyle, width: 'auto', padding: '5px 10px', fontSize: '12px', fontWeight: 700 }}
                      >
                        <option value="capitulo">Capítulo Individual</option>
                        <option value="varios_capitulos">Varios Capítulos (Tabla)</option>
                      </select>
                    )}
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px', alignItems: 'center' }}>
                    <div>
                      <label style={labelStyle}>Modalidad del 2.º Certificado (Créditos y Financiación):</label>
                      <select
                        value={creditSource}
                        onChange={e => setCreditSource(e.target.value as CreditSource)}
                        style={inputStyle}
                      >
                        <option value="usb">Financiado institucionalmente por Unisimón</option>
                        <option value="proyecto">Derivado de Proyecto Formal / Otra Entidad Financiadora</option>
                        {originType === 'externo' && (
                          <option value="editorial_extranjera">Patrocinado / Financiado por la Editorial Externa</option>
                        )}
                      </select>
                    </div>

                    {originType === 'interno' && (
                      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', fontWeight: 700, color: '#4C1D95', cursor: 'pointer', marginTop: '16px' }}>
                        <input
                          type="checkbox"
                          checked={includePeerReviewCert}
                          onChange={e => setIncludePeerReviewCert(e.target.checked)}
                          style={{ width: '16px', height: '16px', accentColor: '#6D28D9' }}
                        />
                        Incluir también Certificado de Evaluación por Pares (3.er doc.)
                      </label>
                    )}
                  </div>
                </div>
              )}

              {/* Union of all fields needed by the resolved bundle templates (deduplicated by field.key!) */}
              {(() => {
                const seen = new Set<string>();
                const mergedFields = bundleItems.flatMap(b => getTemplateById(b.templateId)?.fields || []).filter(f => {
                  if (seen.has(f.key)) return false;
                  seen.add(f.key);
                  return true;
                });

                return (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '14px' }}>
                    {mergedFields.map(field => {
                      const isFullWidth = field.type === 'textarea' || /titulo|autores|asignaturas|enlace|url_bonga|proyecto_nombre/i.test(field.key);
                      return (
                        <div key={field.key} style={{ gridColumn: isFullWidth ? '1 / -1' : undefined }}>
                          <label style={labelStyle}>
                            {field.label} {field.required ? '*' : ''}
                          </label>
                          {field.type === 'textarea' ? (
                            <textarea
                              rows={2}
                              value={formData[field.key] || ''}
                              onChange={e => updateField(field.key, e.target.value)}
                              placeholder={field.placeholder}
                              style={inputStyle}
                            />
                          ) : field.type === 'select' ? (
                            <select
                              value={formData[field.key] || ''}
                              onChange={e => updateField(field.key, e.target.value)}
                              style={inputStyle}
                            >
                              <option value="">Seleccione...</option>
                              {(field.options || []).map(o => (
                                <option key={o.value} value={o.value}>{o.label}</option>
                              ))}
                            </select>
                          ) : (
                            <input
                              type="text"
                              value={formData[field.key] || ''}
                              onChange={e => updateField(field.key, e.target.value)}
                              placeholder={field.placeholder}
                              style={inputStyle}
                            />
                          )}
                          {field.key === 'paginas_totales' && exceedsNoEspLimit && (
                            <div style={{ fontSize: '11px', color: '#DC2626', fontWeight: 700, marginTop: '4px' }}>
                              Alerta Minciencias: {formData.tipo_producto} admite máximo {maxNoEspPages} páginas.
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })()}

              {/* Live Preview Table of Chapters & Authors per Chapter when book is compilatory */}
              {selectedBook && selectedBook.chapters.length > 0 && (subtype === 'varios_capitulos' || productCode === 'LIB') && (
                <div style={{ padding: '14px 16px', borderRadius: '12px', background: '#F0FDF4', border: '1.5px solid #86EFAC' }}>
                  <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#14532D', marginBottom: '8px' }}>
                    📚 Tabla Automática de Capítulos y Autores por Capítulo ({subtype === 'varios_capitulos' ? selectedMultiChapterIds.length : selectedBook.chapters.length} capítulos se incluirán en el certificado):
                  </div>
                  <div style={{ maxHeight: '190px', overflowY: 'auto', background: 'white', borderRadius: '9px', border: '1px solid #BBF7D0' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11.5px' }}>
                      <thead>
                        <tr style={{ background: '#064E27', color: 'white' }}>
                          <th style={{ padding: '6px 8px', width: '42px', textAlign: 'center' }}>Cap.</th>
                          <th style={{ padding: '6px 10px', textAlign: 'left' }}>Título del Capítulo</th>
                          <th style={{ padding: '6px 10px', textAlign: 'left' }}>Autor(es) por Capítulo</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(subtype === 'varios_capitulos'
                          ? selectedBook.chapters.filter(c => selectedMultiChapterIds.includes(c.id))
                          : selectedBook.chapters
                        ).map((ch, i) => (
                          <tr key={ch.id} style={{ borderBottom: '1px solid #E2E8F0', background: i % 2 === 0 ? '#F8FAFC' : 'white' }}>
                            <td style={{ padding: '6px 8px', textAlign: 'center', fontWeight: 800, color: '#064E27' }}>{i + 1}</td>
                            <td style={{ padding: '6px 10px', fontWeight: 600, color: '#0F172A' }}>{ch.title.replace(/\s+/g, ' ').trim()}</td>
                            <td style={{ padding: '6px 10px', color: '#334155' }}>{ch.authors.join(', ') || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Internal Requester Tracking */}
              <div style={{ padding: '14px 16px', borderRadius: '12px', background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                <div style={{ fontSize: '12px', fontWeight: 800, color: '#475569', marginBottom: '8px' }}>
                  Datos de Trazabilidad del Solicitante (control interno):
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px' }}>
                  <div>
                    <label style={labelStyle}>Nombre solicitante</label>
                    <input value={requesterName} onChange={e => setRequesterName(e.target.value)} style={inputStyle} />
                  </div>
                  <div>
                    <label style={labelStyle}>Correo institucional</label>
                    <input value={requesterEmail} onChange={e => setRequesterEmail(e.target.value)} style={inputStyle} />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* STEP 4: SUMMARY, QR EMBEDDING & VICERRECTORÍA SIGNATURE TARGET */}
          {/* ============================================================== */}
          {step === 4 && (
            <div style={{ display: 'grid', gap: '18px' }}>
              <div style={{
                padding: '16px 20px', borderRadius: '14px',
                background: 'linear-gradient(135deg, #F0FDF4, #DCFCE7)', border: '1.5px solid #86EFAC',
                display: 'flex', alignItems: 'center', gap: '14px',
              }}>
                <ShieldCheck size={34} color="#09843B" />
                <div>
                  <div style={{ fontSize: '14px', fontWeight: 800, color: '#14532D' }}>
                    Código QR de Autenticidad Institucional Activado
                  </div>
                  <div style={{ fontSize: '12.5px', color: '#166534' }}>
                    Cada documento <code>.docx</code> generado llevará incrustado automáticamente su propio <strong>Código QR verificable</strong> (<code>/verificar/USB-...</code>) y quedará respaldado en la nube institucional.
                  </div>
                </div>
              </div>

              {/* Bundle list */}
              <div>
                <div style={{ fontSize: '13px', fontWeight: 800, color: '#0F172A', marginBottom: '8px' }}>
                  Documentos Word (`.docx`) que se proyectarán y descargarán ahora ({bundleItems.length}):
                </div>
                <div style={{ display: 'grid', gap: '8px' }}>
                  {bundleItems.map((b, idx) => {
                    const tpl = getTemplateById(b.templateId);
                    return (
                      <div key={b.templateId} style={{
                        padding: '12px 16px', borderRadius: '12px', border: '1px solid #E2E8F0',
                        background: '#F8FAFC', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px',
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <span style={{
                            width: '26px', height: '26px', borderRadius: '8px', background: '#09843B',
                            color: 'white', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: '12px',
                          }}>
                            {idx + 1}
                          </span>
                          <div>
                            <div style={{ fontSize: '13px', fontWeight: 800, color: '#0F172A' }}>{b.roleLabel}</div>
                            <div style={{ fontSize: '11.5px', color: '#64748B' }}>
                              Plantilla: {tpl?.templateFile} · Firma: {tpl?.signer === 'jefe' ? 'Jefe de Publicaciones' : 'Vicerrector (Dr. Luis Ortiz)'}
                            </div>
                          </div>
                        </div>
                        <FileText size={18} color="#09843B" />
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Workflow Destination Selector */}
              <div>
                <div style={{ fontSize: '13px', fontWeight: 800, color: '#0F172A', marginBottom: '8px' }}>
                  Ruta de Firma del Expediente en PubManager:
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(270px, 1fr))', gap: '12px' }}>
                  <div
                    onClick={() => setWorkflowTarget('en_firma')}
                    style={{
                      padding: '14px 16px', borderRadius: '12px', cursor: 'pointer',
                      border: workflowTarget === 'en_firma' ? '2px solid #AD1457' : '1.5px solid #E2E8F0',
                      background: workflowTarget === 'en_firma' ? '#FCE4EC' : 'white',
                    }}
                  >
                    <div style={{ fontWeight: 800, fontSize: '13.5px', color: '#880E4F', marginBottom: '4px' }}>
                      ✍️ Enviar a Bandeja de Firma Vicerrectoría (Lizyany Coronado)
                    </div>
                    <div style={{ fontSize: '12px', color: '#6A1B4D' }}>
                      Guarda el <code>.docx</code> proyectado en la bandeja de <strong>Lizyany Coronado</strong> para revisión, firma del Vicerrector y carga del PDF firmado.
                    </div>
                  </div>

                  <div
                    onClick={() => setWorkflowTarget('generado')}
                    style={{
                      padding: '14px 16px', borderRadius: '12px', cursor: 'pointer',
                      border: workflowTarget === 'generado' ? '2px solid #09843B' : '1.5px solid #E2E8F0',
                      background: workflowTarget === 'generado' ? '#F0FDF4' : 'white',
                    }}
                  >
                    <div style={{ fontWeight: 800, fontSize: '13.5px', color: '#14532D', marginBottom: '4px' }}>
                      ✅ Firma Directa Jefatura de Publicaciones
                    </div>
                    <div style={{ fontSize: '12px', color: '#166534' }}>
                      Deja el certificado proyectado para firma directa del Jefe de Publicaciones y posterior carga del PDF firmado en la Bandeja General.
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {error && (
            <div style={{
              marginTop: '14px', padding: '12px 16px', borderRadius: '10px',
              background: '#FEF2F2', border: '1px solid #FECACA', color: '#B91C1C',
              fontSize: '12.5px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '8px',
            }}>
              <AlertTriangle size={16} /> {error}
            </div>
          )}
        </div>

        {/* Footer Navigation */}
        <div style={{
          padding: '16px 24px', borderTop: '1px solid #E2E8F0', background: '#F8FAFC',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        }}>
          <div>
            {step > 1 && (
              <button
                type="button"
                onClick={() => setStep((step - 1) as WizardStep)}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: '6px',
                  padding: '9px 16px', borderRadius: '10px', border: '1px solid #CBD5E1',
                  background: 'white', fontSize: '13px', fontWeight: 700, color: '#334155', cursor: 'pointer',
                }}
              >
                <ChevronLeft size={16} /> Anterior
              </button>
            )}
          </div>

          <div style={{ display: 'flex', gap: '10px' }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                padding: '9px 16px', borderRadius: '10px', border: '1px solid #CBD5E1',
                background: 'white', fontSize: '13px', fontWeight: 600, color: '#64748B', cursor: 'pointer',
              }}
            >
              Cancelar
            </button>

            {step === 1 && (
              <button
                type="button"
                onClick={() => setStep(2)}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: '6px',
                  padding: '9px 20px', borderRadius: '10px', border: 'none',
                  background: '#09843B', color: 'white', fontSize: '13px', fontWeight: 700, cursor: 'pointer',
                }}
              >
                Verificar Requisitos <ChevronRight size={16} />
              </button>
            )}

            {step === 2 && (
              <button
                type="button"
                disabled={!allRequiredChecked}
                onClick={() => setStep(3)}
                title={!allRequiredChecked ? 'Completa todos los ítems obligatorios del checklist antes de continuar' : ''}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: '6px',
                  padding: '9px 20px', borderRadius: '10px', border: 'none',
                  background: allRequiredChecked ? '#09843B' : '#94A3B8',
                  color: 'white', fontSize: '13px', fontWeight: 700,
                  cursor: allRequiredChecked ? 'pointer' : 'not-allowed',
                }}
              >
                Continuar a Datos ({bundleItems.length} Cert.) <ChevronRight size={16} />
              </button>
            )}

            {step === 3 && (
              <button
                type="button"
                disabled={exceedsNoEspLimit}
                onClick={() => setStep(4)}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: '6px',
                  padding: '9px 20px', borderRadius: '10px', border: 'none',
                  background: exceedsNoEspLimit ? '#94A3B8' : '#09843B',
                  color: 'white', fontSize: '13px', fontWeight: 700, cursor: exceedsNoEspLimit ? 'not-allowed' : 'pointer',
                }}
              >
                Revisar y Proyectar <ChevronRight size={16} />
              </button>
            )}

            {step === 4 && (
              <button
                type="button"
                disabled={generating}
                onClick={handleProjectAndGenerate}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: '8px',
                  padding: '10px 24px', borderRadius: '10px', border: 'none',
                  background: workflowTarget === 'en_firma' ? '#AD1457' : '#09843B',
                  color: 'white', fontSize: '13.5px', fontWeight: 800, cursor: generating ? 'wait' : 'pointer',
                  boxShadow: '0 6px 18px rgba(0,0,0,0.18)',
                }}
              >
                {generating ? (
                  <><Loader2 size={16} /> Proyectando...</>
                ) : workflowTarget === 'en_firma' ? (
                  <><Send size={15} /> Descargar {bundleItems.length > 1 ? `${bundleItems.length} .docx` : '.docx'} y Enviar a Lizyany</>
                ) : (
                  <><Download size={15} /> Proyectar y Descargar {bundleItems.length > 1 ? `(${bundleItems.length} .docx)` : '.docx'}</>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
