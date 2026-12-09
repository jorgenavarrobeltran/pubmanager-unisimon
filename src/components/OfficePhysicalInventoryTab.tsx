'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Package,
  Barcode,
  Camera,
  Download,
  Upload,
  Plus,
  Send,
  ShieldCheck,
  RefreshCw,
  MapPin,
  FileText,
  X,
  BookOpen,
  Layers,
  Zap,
  Archive,
  SlidersHorizontal,
} from 'lucide-react';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';
import { downloadStyledInstitutionalWorkbook } from '@/lib/institutionalExcelStyler';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  EmptyState,
  Input,
  Label,
  MetrikActiveFilterBar,
  MetrikCrossFilterCard,
  type MetrikCrossFilterRow,
  MetrikErrorState,
  MetrikKpiStrip,
  type MetrikKpiItem,
  MetrikLoadingState,
  MetrikPageHeader,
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
  toast,
} from '@/components/ui/metrik-patterns';

export interface OfficeInventoryProps {
  canEdit: boolean;
}

interface CatalogLookupBook {
  id: string;
  code?: string | null;
  title: string;
  isbnPrint?: string | null;
  isbnDigital?: string | null;
  isbnCleanPrint: string;
  isbnCleanDigital: string;
  year?: number | null;
  faculty?: string | null;
  authors?: string | null;
  isPhysicalEdition?: boolean;
}

interface InventoryStockItem {
  id: string;
  book_id?: string | null;
  isbn?: string | null;
  title: string;
  authors_label?: string | null;
  year_published?: number | null;
  faculty_name?: string | null;
  campus: string;
  shelf_location: string;
  quantity_available: number;
  quantity_reserve: number;
  quantity_damaged: number;
  quantity_total?: number;
  notes?: string | null;
  last_counted_at?: string | null;
  last_counted_by?: string | null;
}

interface InventoryLocationSummary {
  campus: string;
  shelfLocation: string;
  titles: number;
  copies: number;
}

interface InventoryKpis {
  uniqueTitlesInOffice: number;
  totalPhysicalCopies: number;
  totalAvailable: number;
  totalReserve: number;
  physicalCatalogCounted: number;
  physicalCatalogTotal: number;
  physicalCatalogPending: number;
}

interface OfficeInventoryPayload {
  canWrite?: boolean;
  kpis: InventoryKpis;
  inventoryItems: InventoryStockItem[];
  catalogLookup: CatalogLookupBook[];
  byLocation: InventoryLocationSummary[];
}

interface QuickCountTarget {
  bookId: string | null;
  isbn: string | null;
  title: string;
  authorsLabel: string | null;
  yearPublished: number | null;
  facultyName: string | null;
  campus: string;
  shelfLocation: string;
  quantityAvailable: string;
  quantityReserve: string;
  quantityDamaged: string;
  notes: string;
}

interface DetectedBarcode {
  rawValue?: string;
}

interface BarcodeDetectorInstance {
  detect: (source: HTMLVideoElement) => Promise<DetectedBarcode[]>;
}

interface WindowWithBarcodeDetector extends Window {
  BarcodeDetector?: new (options: { formats: string[] }) => BarcodeDetectorInstance;
}

interface JsPdfWithAutoTable {
  lastAutoTable?: { finalY: number };
}

type ImportedExcelRow = Record<string, string | number | null | undefined>;

const CAMPUS_OPTIONS = [
  'Barranquilla — Oficina Publicaciones',
  'Barranquilla — Bodega / Archivo',
  'Cúcuta — Oficina Publicaciones',
  'Vitrina / Sala de Exhibición',
  'Cajas Listas para Feria (FILSAI / FILBo)',
] as const;

const DELIVERY_CONCEPTS = [
  { value: 'entrega_autores', label: 'Entrega reglamentaria a Autor(es)' },
  { value: 'cortesia_institucional', label: 'Cortesía Institucional / Rectoría / Decanatura' },
  { value: 'feria_filsai', label: 'Despacho a Feria FILSAI San Andrés' },
  { value: 'feria_filbo', label: 'Despacho a Feria Internacional FILBo' },
  { value: 'deposito_legal_bn', label: 'Depósito Legal (Biblioteca Nacional)' },
  { value: 'biblioteca_unisimon', label: 'Entrega a Biblioteca Unisimón' },
  { value: 'canje_academico', label: 'Canje Interbibliotecario' },
] as const;

function normIsbn(raw?: string | null): string {
  if (!raw) return '';
  return String(raw).replace(/[^0-9Xx]/g, '').toUpperCase();
}

export default function OfficePhysicalInventoryTab({ canEdit }: OfficeInventoryProps) {
  const [data, setData] = useState<OfficeInventoryPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [subView, setSubView] = useState<'stock' | 'pending_catalog' | 'by_shelf'>('stock');

  // Sticky Shelf / Location Context (set once, scan many books)
  const [activeCampus, setActiveCampus] = useState<string>('Barranquilla — Oficina Publicaciones');
  const [activeShelf, setActiveShelf] = useState<string>('Estante 1 · Nivel A');
  const [scanMode, setScanMode] = useState<'stack' | 'beep_plus_one'>('stack');

  // Scanner / Search state
  const [scanQuery, setScanQuery] = useState('');
  const [selectedCatalogBook, setSelectedCatalogBook] = useState<CatalogLookupBook | null>(null);
  const [manualExternalTitle, setManualExternalTitle] = useState('');
  const [manualExternalAuthors, setManualExternalAuthors] = useState('');
  const [qtyAvailable, setQtyAvailable] = useState('10');
  const [qtyReserve, setQtyReserve] = useState('2');
  const [qtyDamaged, setQtyDamaged] = useState('0');
  const [countNotes, setCountNotes] = useState('');

  // Camera barcode scanner state
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraHint, setCameraHint] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanInputRef = useRef<HTMLInputElement | null>(null);
  const excelInputRef = useRef<HTMLInputElement | null>(null);

  // Table filter & sheets (delivery + quick count)
  const [shelfFilter, setShelfFilter] = useState('all');
  const [deliveryTarget, setDeliveryTarget] = useState<InventoryStockItem | null>(null);
  const [deliveryQty, setDeliveryQty] = useState('1');
  const [deliveryType, setDeliveryType] = useState('entrega_autores');
  const [deliveryRecipient, setDeliveryRecipient] = useState('');
  const [quickCountTarget, setQuickCountTarget] = useState<QuickCountTarget | null>(null);

  const [saving, setSaving] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [statusAlert, setStatusAlert] = useState<{
    tone: 'success' | 'warning';
    msg: string;
  } | null>(null);

  const notify = useCallback((kind: 'ok' | 'warn', msg: string) => {
    setStatusAlert({ tone: kind === 'ok' ? 'success' : 'warning', msg });
    if (kind === 'ok') {
      toast.success(msg);
    } else {
      toast.warning(msg);
    }
  }, []);

  const loadData = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const res = await fetch('/api/books-inventory', { cache: 'no-store' });
      if (!res.ok) {
        setError('No se pudo cargar la estación de inventario físico de libros.');
        return;
      }
      setData((await res.json()) as OfficeInventoryPayload);
    } catch {
      setError('Error de red al consultar el inventario físico de oficina.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadData(false);
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadData]);

  // Instant autocomplete suggestions from catalog books
  const suggestions = useMemo(() => {
    const q = scanQuery.trim().toLowerCase();
    if (!q || selectedCatalogBook) return [];
    const cleanDigits = normIsbn(q);
    return (data?.catalogLookup ?? [])
      .filter((b) => {
        if (
          cleanDigits.length >= 4 &&
          (b.isbnCleanPrint.includes(cleanDigits) || b.isbnCleanDigital.includes(cleanDigits))
        ) {
          return true;
        }
        return (
          b.title.toLowerCase().includes(q) ||
          String(b.authors || '').toLowerCase().includes(q) ||
          String(b.code || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 8);
  }, [data, scanQuery, selectedCatalogBook]);

  // Stop camera cleanly when closed or unmounted
  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const handleBarcodeCaptured = useCallback(
    async (rawCode: string) => {
      const clean = normIsbn(rawCode);
      if (!clean) return;
      const catalog = data?.catalogLookup ?? [];
      const matched =
        catalog.find((b) => b.isbnCleanPrint === clean || b.isbnCleanDigital === clean) || null;

      if (scanMode === 'beep_plus_one' && matched) {
        setSaving(true);
        try {
          const res = await fetch('/api/books-inventory', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'scan_or_upsert_count',
              mode: 'increment_one',
              bookId: matched.id,
              isbn: rawCode,
              campus: activeCampus,
              shelfLocation: activeShelf,
            }),
          });
          const j = await res.json();
          if (res.ok) {
            notify(
              'ok',
              `+1 ejemplar sumado: "${matched.title}" en ${activeShelf} (Disponibles: ${j.item.quantity_available})`,
            );
            setScanQuery('');
            await loadData(true);
            scanInputRef.current?.focus();
          }
        } finally {
          setSaving(false);
        }
        return;
      }

      if (matched) {
        setSelectedCatalogBook(matched);
        setScanQuery(matched.isbnPrint || matched.isbnDigital || clean);
        notify('ok', `ISBN identificado en catálogo: "${matched.title}"`);
      } else {
        setSelectedCatalogBook(null);
        setScanQuery(rawCode);
        const extRes = await fetch(
          `/api/books-inventory?lookupIsbn=${encodeURIComponent(clean)}`,
        ).catch(() => null);
        const extJson = extRes && extRes.ok ? await extRes.json() : null;
        if (extJson?.found) {
          setManualExternalTitle(extJson.title || '');
          setManualExternalAuthors(extJson.authors || '');
          notify(
            'warn',
            `ISBN externo detectado ("${extJson.title}"). Confirma cantidad para inventariarlo en oficina.`,
          );
        } else {
          notify(
            'warn',
            `ISBN ${rawCode} no figura en el catálogo digital. Escribe el título abajo para registrarlo en estante.`,
          );
        }
      }
    },
    [data, scanMode, activeCampus, activeShelf, loadData, notify],
  );

  const startCameraScanner = async () => {
    setCameraHint('Iniciando cámara trasera o webcam para leer código de barras ISBN-13...');
    setCameraOpen(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      const BarcodeDetectorCtor = (window as unknown as WindowWithBarcodeDetector).BarcodeDetector;
      if (!BarcodeDetectorCtor) {
        setCameraHint(
          'Tu navegador no incluye BarcodeDetector nativo (usa Chrome en celular/PC o lector USB).',
        );
        return;
      }
      const detector = new BarcodeDetectorCtor({ formats: ['ean_13', 'ean_8', 'code_128'] });
      setCameraHint('Apunta al código de barras del reverso del libro (978...)');

      const tick = async () => {
        if (!streamRef.current || !videoRef.current) return;
        try {
          const codes = await detector.detect(videoRef.current);
          if (codes && codes.length > 0 && codes[0].rawValue) {
            const val = codes[0].rawValue;
            stopCamera();
            await handleBarcodeCaptured(val);
            return;
          }
        } catch {
          // frame not ready
        }
        if (streamRef.current) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    } catch {
      setCameraHint(
        'No se pudo acceder a la cámara. Verifica permisos del navegador o usa el lector/buscador.',
      );
    }
  };

  const handleSaveStackCount = async (e: React.FormEvent) => {
    e.preventDefault();
    const titleToUse = selectedCatalogBook?.title || manualExternalTitle.trim();
    if (!titleToUse) {
      notify('warn', 'Selecciona un libro del catálogo o escribe el título del ejemplar físico.');
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/books-inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'scan_or_upsert_count',
          mode: 'set_exact',
          bookId: selectedCatalogBook?.id || null,
          isbn:
            selectedCatalogBook?.isbnPrint ||
            selectedCatalogBook?.isbnDigital ||
            scanQuery.trim() ||
            null,
          title: titleToUse,
          authorsLabel: selectedCatalogBook?.authors || manualExternalAuthors.trim() || null,
          yearPublished: selectedCatalogBook?.year || null,
          facultyName: selectedCatalogBook?.faculty || null,
          campus: activeCampus,
          shelfLocation: activeShelf,
          quantityAvailable: Number(qtyAvailable || 0),
          quantityReserve: Number(qtyReserve || 0),
          quantityDamaged: Number(qtyDamaged || 0),
          notes: countNotes.trim() || null,
        }),
      });
      const j = await res.json();
      if (res.ok) {
        notify(
          'ok',
          `Inventariado en ${activeShelf}: "${titleToUse}" (${j.item.quantity_available} disp. + ${j.item.quantity_reserve} reserva).`,
        );
        setSelectedCatalogBook(null);
        setScanQuery('');
        setManualExternalTitle('');
        setManualExternalAuthors('');
        setCountNotes('');
        await loadData(true);
        scanInputRef.current?.focus();
      } else {
        notify('warn', j.error || 'Error guardando conteo.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSaveQuickCountSheet = async () => {
    if (!quickCountTarget || !quickCountTarget.title.trim()) return;
    setSaving(true);
    try {
      const res = await fetch('/api/books-inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'scan_or_upsert_count',
          mode: 'set_exact',
          bookId: quickCountTarget.bookId,
          isbn: quickCountTarget.isbn,
          title: quickCountTarget.title,
          authorsLabel: quickCountTarget.authorsLabel,
          yearPublished: quickCountTarget.yearPublished,
          facultyName: quickCountTarget.facultyName,
          campus: quickCountTarget.campus,
          shelfLocation: quickCountTarget.shelfLocation.trim() || activeShelf,
          quantityAvailable: Number(quickCountTarget.quantityAvailable || 0),
          quantityReserve: Number(quickCountTarget.quantityReserve || 0),
          quantityDamaged: Number(quickCountTarget.quantityDamaged || 0),
          notes: quickCountTarget.notes.trim() || null,
        }),
      });
      const j = await res.json();
      if (res.ok) {
        notify(
          'ok',
          `Conteo guardado en ${quickCountTarget.shelfLocation}: "${quickCountTarget.title}" (${j.item.quantity_available} disp. + ${j.item.quantity_reserve} reserva).`,
        );
        setQuickCountTarget(null);
        await loadData(true);
      } else {
        notify('warn', j.error || 'No fue posible guardar el conteo.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelivery = async () => {
    if (!deliveryTarget) return;
    setSaving(true);
    try {
      const res = await fetch('/api/books-inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'register_delivery',
          inventoryId: deliveryTarget.id,
          quantity: Number(deliveryQty || 1),
          movementType: deliveryType,
          recipientOrEvent: deliveryRecipient,
        }),
      });
      const j = await res.json();
      if (res.ok) {
        notify(
          'ok',
          `Salida registrada (${deliveryQty} ej.). Saldo disponible en estante: ${j.remainingAvailable}.`,
        );
        setDeliveryTarget(null);
        setDeliveryRecipient('');
        await loadData(true);
      } else {
        notify('warn', j.error || 'No se pudo descontar del inventario.');
      }
    } finally {
      setSaving(false);
    }
  };

  // Export Prefilled Physical Count Excel Template
  const handleDownloadCountTemplate = async () => {
    setExportingExcel(true);
    try {
      const XLSX = await import('xlsx');
      const physicalBooks = (data?.catalogLookup ?? []).filter((b) => b.isPhysicalEdition);
      const existingByBookId = new Map<string, InventoryStockItem>();
      for (const inv of data?.inventoryItems ?? []) {
        if (inv.book_id) existingByBookId.set(inv.book_id, inv);
      }

      const rows = physicalBooks.map((b, i) => {
        const ex = existingByBookId.get(b.id);
        return {
          'N°': i + 1,
          'Book_ID (No borrar)': b.id,
          'ISBN Impreso': b.isbnPrint || b.isbnDigital || '',
          'Título del Libro': b.title,
          'Año': b.year || '',
          'Facultad': b.faculty || '',
          'Autores': b.authors || '',
          'Sede': ex?.campus || activeCampus,
          'Estante_o_Caja': ex?.shelf_location || activeShelf,
          'Ejemplares_Disponibles': ex ? ex.quantity_available : 0,
          'Ejemplares_Reserva_Sello': ex ? ex.quantity_reserve : 2,
          'Ejemplares_Deteriorados': ex ? ex.quantity_damaged : 0,
          'Observaciones': ex?.notes || '',
        };
      });

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Planilla_Toma_Fisica');
      await downloadStyledInstitutionalWorkbook(
        wb,
        `Planilla_Inventario_Fisico_Libros_Oficina_${new Date().toISOString().slice(0, 10)}.xlsx`,
        {
          reportTitle: 'Planilla de Toma Física — Inventario de Libros en Oficina',
          subtitle: `Sede: ${activeCampus} · Ubicación: ${activeShelf}`,
          includeBanner: false,
        },
      );
      toast.success('Planilla Excel de toma física descargada.');
    } finally {
      setExportingExcel(false);
    }
  };

  // Import Filled Excel Template
  const handleImportExcelCounts = async (file: File) => {
    setSaving(true);
    try {
      const XLSX = await import('xlsx');
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rawRows = XLSX.utils.sheet_to_json<ImportedExcelRow>(ws);

      const mapped = rawRows
        .map((r) => ({
          bookId: r['Book_ID (No borrar)'] ? String(r['Book_ID (No borrar)']) : null,
          isbn: r['ISBN Impreso'] ? String(r['ISBN Impreso']) : null,
          title: r['Título del Libro'] ? String(r['Título del Libro']) : '',
          year: r['Año'] ? Number(r['Año']) : null,
          faculty: r['Facultad'] ? String(r['Facultad']) : null,
          authors: r['Autores'] ? String(r['Autores']) : null,
          campus: r['Sede'] ? String(r['Sede']) : activeCampus,
          shelfLocation: r['Estante_o_Caja'] ? String(r['Estante_o_Caja']) : activeShelf,
          quantityAvailable: Number(r['Ejemplares_Disponibles'] || 0),
          quantityReserve: Number(r['Ejemplares_Reserva_Sello'] || 0),
          quantityDamaged: Number(r['Ejemplares_Deteriorados'] || 0),
          notes: r['Observaciones'] ? String(r['Observaciones']) : null,
        }))
        .filter((r) => r.title && r.quantityAvailable + r.quantityReserve + r.quantityDamaged > 0);

      const res = await fetch('/api/books-inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'bulk_import_counts', rows: mapped }),
      });
      const j = await res.json();
      if (res.ok) {
        notify(
          'ok',
          `Planilla Excel importada: ${j.processed} títulos actualizados en el inventario físico.`,
        );
        await loadData(true);
      } else {
        notify('warn', j.error || 'Error importando planilla.');
      }
    } finally {
      setSaving(false);
      if (excelInputRef.current) excelInputRef.current.value = '';
    }
  };

  // Export Official Institutional Inventory Act in PDF
  const handleExportOfficialActPdf = async () => {
    if (!data) return;
    setExportingPdf(true);
    try {
      const [{ jsPDF }, autoTableMod] = await Promise.all([
        import('jspdf'),
        import('jspdf-autotable'),
      ]);
      const autoTable = autoTableMod.default;
      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'letter' });
      const pw = doc.internal.pageSize.getWidth();

      doc.setFillColor(6, 78, 36);
      doc.rect(0, 0, pw, 26, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text('UNIVERSIDAD SIMÓN BOLÍVAR · DEPARTAMENTO DE PUBLICACIONES', 14, 9);
      doc.setFontSize(13);
      doc.text('ACTA OFICIAL DE INVENTARIO FÍSICO DE LIBROS EN OFICINA Y BODEGA', 14, 16.5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.text(
        `Fecha de corte: ${new Date().toLocaleDateString('es-CO')} · Títulos en existencia: ${data.kpis.uniqueTitlesInOffice} · Total ejemplares físicos: ${data.kpis.totalPhysicalCopies}`,
        14,
        22.5,
      );

      autoTable(doc, {
        startY: 32,
        head: [
          [
            'Sede',
            'Estante / Ubicación',
            'ISBN',
            'Título de la Obra',
            'Año',
            'Disp.',
            'Reserva',
            'Det.',
            'Total',
            'Contado por',
          ],
        ],
        body: (data.inventoryItems || []).map((it) => [
          it.campus,
          it.shelf_location,
          it.isbn || '—',
          it.title,
          it.year_published ? String(it.year_published) : '—',
          String(it.quantity_available),
          String(it.quantity_reserve),
          String(it.quantity_damaged),
          String(
            Number(it.quantity_available) +
              Number(it.quantity_reserve) +
              Number(it.quantity_damaged),
          ),
          it.last_counted_by || 'Equipo',
        ]),
        headStyles: { fillColor: [6, 78, 36], fontSize: 8 },
        bodyStyles: { fontSize: 7.5 },
      });

      const lastTableY = (doc as unknown as JsPdfWithAutoTable).lastAutoTable?.finalY ?? 32;
      const finalY = Math.min(lastTableY + 18, doc.internal.pageSize.getHeight() - 22);
      doc.setTextColor(30, 41, 59);
      doc.setFontSize(9);
      doc.text('__________________________________________', 30, finalY);
      doc.text('MSc. Jorge Armando Navarro Beltrán', 30, finalY + 5);
      doc.text('Jefe del Departamento de Publicaciones', 30, finalY + 9.5);

      doc.text('__________________________________________', 160, finalY);
      doc.text('Responsable de Verificación Física en Oficina', 160, finalY + 5);
      doc.text('Ediciones Universidad Simón Bolívar', 160, finalY + 9.5);

      doc.save(
        `Acta_Inventario_Fisico_Libros_Unisimon_${new Date().toISOString().slice(0, 10)}.pdf`,
      );
      toast.success('Acta oficial PDF descargada.');
    } finally {
      setExportingPdf(false);
    }
  };

  // Single-pass stock filter + reactive shelf KPIs
  const { filteredStock, shelfStats } = useMemo(() => {
    const items = data?.inventoryItems ?? [];
    const matched: InventoryStockItem[] = [];
    let copies = 0;
    let avail = 0;
    let reserve = 0;

    for (const it of items) {
      if (shelfFilter !== 'all' && `${it.campus}__${it.shelf_location}` !== shelfFilter) {
        continue;
      }
      matched.push(it);
      const rowTotal =
        Number(it.quantity_total) ||
        Number(it.quantity_available) + Number(it.quantity_reserve) + Number(it.quantity_damaged);
      copies += rowTotal;
      avail += Number(it.quantity_available) || 0;
      reserve += Number(it.quantity_reserve) || 0;
    }

    return {
      filteredStock: matched,
      shelfStats: { copies, avail, reserve, titles: matched.length },
    };
  }, [data, shelfFilter]);

  const pendingPhysicalBooks = useMemo(() => {
    const countedIds = new Set<string>();
    for (const inv of data?.inventoryItems ?? []) {
      if (inv.book_id) countedIds.add(inv.book_id);
    }
    return (data?.catalogLookup ?? []).filter(
      (b) => Boolean(b.isPhysicalEdition) && !countedIds.has(b.id),
    );
  }, [data]);

  const canWrite = canEdit || Boolean(data?.canWrite);

  const searchStockRow = useCallback((it: InventoryStockItem, q: string) => {
    if (String(it.title || '').toLowerCase().includes(q)) return true;
    if (String(it.isbn || '').toLowerCase().includes(q)) return true;
    if (String(it.shelf_location || '').toLowerCase().includes(q)) return true;
    if (String(it.campus || '').toLowerCase().includes(q)) return true;
    if (String(it.authors_label || '').toLowerCase().includes(q)) return true;
    return false;
  }, []);

  const searchPendingCatalogRow = useCallback((b: CatalogLookupBook, q: string) => {
    if (b.title.toLowerCase().includes(q)) return true;
    if (String(b.isbnPrint || '').toLowerCase().includes(q)) return true;
    if (String(b.isbnDigital || '').toLowerCase().includes(q)) return true;
    if (String(b.faculty || '').toLowerCase().includes(q)) return true;
    if (String(b.authors || '').toLowerCase().includes(q)) return true;
    return false;
  }, []);

  const openQuickCountForCatalogBook = useCallback(
    (b: CatalogLookupBook) => {
      setQuickCountTarget({
        bookId: b.id,
        isbn: b.isbnPrint || b.isbnDigital || null,
        title: b.title,
        authorsLabel: b.authors || null,
        yearPublished: b.year || null,
        facultyName: b.faculty || null,
        campus: activeCampus,
        shelfLocation: activeShelf,
        quantityAvailable: '10',
        quantityReserve: '2',
        quantityDamaged: '0',
        notes: '',
      });
    },
    [activeCampus, activeShelf],
  );

  const openQuickCountFromStock = useCallback((it: InventoryStockItem) => {
    setQuickCountTarget({
      bookId: it.book_id || null,
      isbn: it.isbn || null,
      title: it.title,
      authorsLabel: it.authors_label || null,
      yearPublished: it.year_published || null,
      facultyName: it.faculty_name || null,
      campus: it.campus,
      shelfLocation: it.shelf_location,
      quantityAvailable: String(it.quantity_available ?? 0),
      quantityReserve: String(it.quantity_reserve ?? 0),
      quantityDamaged: String(it.quantity_damaged ?? 0),
      notes: it.notes || '',
    });
  }, []);

  const stockColumns = useMemo<ColumnDef<InventoryStockItem>[]>(() => {
    const cols: ColumnDef<InventoryStockItem>[] = [
      {
        id: 'ubicacion',
        header: 'Ubicación Física',
        accessorFn: (row) => `${row.shelf_location} ${row.campus}`,
        cell: ({ row }) => {
          const it = row.original;
          return (
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-1.5 font-semibold text-xs text-info">
                <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="break-words">{it.shelf_location}</span>
              </div>
              <div className="text-[11px] text-fg-muted break-words">{it.campus}</div>
            </div>
          );
        },
      },
      {
        id: 'obra',
        header: 'Obra / ISBN',
        accessorFn: (row) => row.title,
        cell: ({ row }) => {
          const it = row.original;
          return (
            <div className="min-w-0 space-y-0.5">
              <div className="font-semibold text-sm text-fg break-words">{it.title}</div>
              <div className="text-xs text-fg-muted break-words">
                <span className="font-mono">{it.isbn ? `ISBN: ${it.isbn}` : 'S/ISBN'}</span>
                {it.year_published ? ` · ${it.year_published}` : ''}
                {it.faculty_name ? ` · ${it.faculty_name}` : ''}
              </div>
            </div>
          );
        },
      },
      {
        id: 'disponibles',
        header: 'Disponibles',
        accessorFn: (row) => Number(row.quantity_available) || 0,
        cell: ({ row }) => {
          const avail = Number(row.original.quantity_available) || 0;
          const low = avail <= 2;
          return (
            <Badge
              tone={avail === 0 ? 'danger' : low ? 'warning' : 'success'}
              size="sm"
              className="font-mono tabular-nums"
            >
              {avail}
            </Badge>
          );
        },
      },
      {
        id: 'reserva',
        header: 'Reserva Sello',
        accessorFn: (row) => Number(row.quantity_reserve) || 0,
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold tabular-nums text-info">
            {row.original.quantity_reserve}
          </span>
        ),
      },
      {
        id: 'total',
        header: 'Total',
        accessorFn: (row) =>
          Number(row.quantity_available) +
          Number(row.quantity_reserve) +
          Number(row.quantity_damaged),
        cell: ({ row }) => {
          const it = row.original;
          const tot =
            Number(it.quantity_available) +
            Number(it.quantity_reserve) +
            Number(it.quantity_damaged);
          return <span className="font-mono text-xs font-bold tabular-nums text-fg">{tot}</span>;
        },
      },
      {
        id: 'conteo',
        header: 'Último Conteo',
        accessorFn: (row) => String(row.last_counted_at || ''),
        cell: ({ row }) => {
          const it = row.original;
          return (
            <span className="text-xs text-fg-muted tabular-nums">
              {String(it.last_counted_at || '').slice(0, 10) || '—'}
              {it.last_counted_by ? ` · ${it.last_counted_by}` : ''}
            </span>
          );
        },
      },
    ];

    if (canWrite) {
      cols.push({
        id: 'acciones',
        header: 'Gestión Física',
        cell: ({ row }) => {
          const it = row.original;
          const canDeliver = Number(it.quantity_available) > 0;
          return (
            <div
              data-stack-full="true"
              className="w-full flex flex-wrap items-center justify-end gap-1.5"
            >
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!canDeliver}
                leftIcon={<Send aria-hidden="true" />}
                onClick={() => {
                  setDeliveryTarget(it);
                  setDeliveryQty('1');
                  setDeliveryRecipient('');
                }}
              >
                Entregar / Feria
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                leftIcon={<SlidersHorizontal aria-hidden="true" />}
                onClick={() => openQuickCountFromStock(it)}
              >
                Ajustar
              </Button>
            </div>
          );
        },
      });
    }

    return cols;
  }, [canWrite, openQuickCountFromStock]);

  const pendingCatalogColumns = useMemo<ColumnDef<CatalogLookupBook>[]>(() => {
    const cols: ColumnDef<CatalogLookupBook>[] = [
      {
        id: 'anio',
        header: 'Año',
        accessorFn: (row) => Number(row.year) || 0,
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold tabular-nums text-fg-muted">
            {row.original.year || '—'}
          </span>
        ),
      },
      {
        id: 'isbn',
        header: 'ISBN Impreso',
        accessorFn: (row) => String(row.isbnPrint || row.isbnDigital || ''),
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold text-info break-all">
            {row.original.isbnPrint || row.original.isbnDigital || '—'}
          </span>
        ),
      },
      {
        id: 'titulo',
        header: 'Título de Edición Física',
        accessorFn: (row) => row.title,
        cell: ({ row }) => (
          <div className="min-w-0 space-y-0.5">
            <div className="font-semibold text-sm text-fg break-words">{row.original.title}</div>
            {row.original.authors ? (
              <div className="text-xs text-fg-muted line-clamp-1">{row.original.authors}</div>
            ) : null}
          </div>
        ),
      },
      {
        id: 'facultad',
        header: 'Facultad',
        accessorFn: (row) => String(row.faculty || ''),
        cell: ({ row }) => (
          <span className="text-xs text-fg-muted">{row.original.faculty || '—'}</span>
        ),
      },
    ];

    if (canWrite) {
      cols.push({
        id: 'accion',
        header: 'Cargar a Estante',
        cell: ({ row }) => {
          const b = row.original;
          return (
            <div data-stack-full="true" className="w-full flex justify-end">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                leftIcon={<Plus aria-hidden="true" />}
                onClick={() => openQuickCountForCatalogBook(b)}
              >
                Contar en {activeShelf}
              </Button>
            </div>
          );
        },
      });
    }

    return cols;
  }, [activeShelf, canWrite, openQuickCountForCatalogBook]);

  if (loading) {
    return (
      <div className="metrik-scope w-full max-w-full min-w-0">
        <MetrikLoadingState kpiCount={4} rows={6} />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="metrik-scope w-full max-w-full min-w-0">
        <MetrikErrorState
          title="No fue posible cargar el inventario físico de oficina"
          message={error || 'No se recibieron datos del inventario físico.'}
          onRetry={() => void loadData(true)}
        />
      </div>
    );
  }

  const k = data.kpis;
  const locations = data.byLocation ?? [];
  const hasShelfFilter = shelfFilter !== 'all';

  const copiesVal = hasShelfFilter ? shelfStats.copies : k.totalPhysicalCopies;
  const titlesVal = hasShelfFilter ? shelfStats.titles : k.uniqueTitlesInOffice;
  const availVal = hasShelfFilter ? shelfStats.avail : k.totalAvailable;
  const resVal = hasShelfFilter ? shelfStats.reserve : k.totalReserve;
  const catalogPct =
    k.physicalCatalogTotal > 0
      ? Math.round((k.physicalCatalogCounted / k.physicalCatalogTotal) * 100)
      : 0;

  const kpiItems: MetrikKpiItem[] = [
    {
      id: 'copies',
      label: hasShelfFilter ? 'Ejemplares en Estante' : 'Total Ejemplares en Oficina',
      value: copiesVal.toLocaleString('es-CO'),
      hint: `${titlesVal.toLocaleString('es-CO')} títulos inventariados físicamente`,
      icon: <Package />,
      active: subView === 'stock',
      onClick: () => setSubView('stock'),
    },
    {
      id: 'available',
      label: 'Disponibles Entrega / Ferias',
      value: availVal.toLocaleString('es-CO'),
      hint: 'Libres sin tocar archivo histórico',
      badge: { text: 'Disponibles', tone: 'success' },
      icon: <Send />,
    },
    {
      id: 'reserve',
      label: 'Reserva Intocable del Sello',
      value: resVal.toLocaleString('es-CO'),
      hint: 'Testigo físico obligatorio en oficina',
      badge: { text: 'Reserva', tone: 'info' },
      icon: <ShieldCheck />,
    },
    {
      id: 'catalog_progress',
      label: 'Avance Catálogo Impreso',
      value: `${k.physicalCatalogCounted}/${k.physicalCatalogTotal}`,
      hint: `${pendingPhysicalBooks.length.toLocaleString('es-CO')} impresos pendientes por ubicar`,
      badge: { text: `${catalogPct}%`, tone: catalogPct >= 80 ? 'success' : 'warning' },
      icon: <BookOpen />,
      active: subView === 'pending_catalog',
      onClick: () => setSubView('pending_catalog'),
    },
  ];

  const totalCopiesAcrossLocations = locations.reduce((acc, loc) => acc + (loc.copies || 0), 0);
  const shelfCrossFilterRows: MetrikCrossFilterRow[] = locations.map((loc) => {
    const id = `${loc.campus}__${loc.shelfLocation}`;
    const sharePct =
      totalCopiesAcrossLocations > 0
        ? Math.round((loc.copies / totalCopiesAcrossLocations) * 100)
        : 0;
    return {
      id,
      label: loc.shelfLocation,
      primaryMetric: `${loc.copies.toLocaleString('es-CO')} ej.`,
      secondaryLeft: loc.campus,
      secondaryRight: `${loc.titles} título(s) · ${sharePct}%`,
      sharePct,
      tone: 'primary',
    };
  });

  const activeShelfLabel =
    locations.find((loc) => `${loc.campus}__${loc.shelfLocation}` === shelfFilter)
      ?.shelfLocation ?? shelfFilter;

  return (
    <div className="metrik-scope w-full max-w-full min-w-0 space-y-4 sm:space-y-5">
      {/* Cabecera Ejecutiva + Planilla Excel + Acta PDF */}
      <MetrikPageHeader
        eyebrow="Control Logístico de Ejemplares Impresos · Oficina y Bodega Publicaciones"
        badgeText={`${k.physicalCatalogCounted}/${k.physicalCatalogTotal} impresos contados`}
        badgeTone={pendingPhysicalBooks.length === 0 ? 'success' : 'primary'}
        title="Inventario Físico de Libros en Oficina"
        description="Escáner ISBN por lector láser o cámara móvil, ubicación por estante o caja, reserva histórica del sello editorial y actas oficiales de entrega."
        actions={
          <>
            <input
              ref={excelInputRef}
              type="file"
              accept=".xlsx,.xls"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleImportExcelCounts(file);
              }}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={refreshing}
              leftIcon={<RefreshCw aria-hidden="true" />}
              onClick={() => void loadData(true)}
            >
              Actualizar
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={exportingExcel}
              leftIcon={<Download aria-hidden="true" />}
              onClick={() => void handleDownloadCountTemplate()}
            >
              Planilla Excel ({k.physicalCatalogTotal})
            </Button>
            {canWrite ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={saving}
                leftIcon={<Upload aria-hidden="true" />}
                onClick={() => excelInputRef.current?.click()}
              >
                Subir Planilla Contada
              </Button>
            ) : null}
            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={exportingPdf}
              leftIcon={<FileText aria-hidden="true" />}
              onClick={() => void handleExportOfficialActPdf()}
            >
              Descargar Acta Oficial PDF
            </Button>
          </>
        }
      />

      <MetrikKpiStrip columns={4} items={kpiItems} />

      {statusAlert ? (
        <Alert tone={statusAlert.tone}>
          <AlertTitle>Movimiento de inventario físico</AlertTitle>
          <AlertDescription>{statusAlert.msg}</AlertDescription>
        </Alert>
      ) : null}

      {/* ==================================================================== */}
      {/* ESTACIÓN DE TOMA FÍSICA RÁPIDA (PISTOLA USB / CÁMARA / BUSCADOR)     */}
      {/* ==================================================================== */}
      {canWrite ? (
        <MetrikSectionCard
          eyebrow="Captura Continua ISBN-13"
          title="Estación Rápida de Toma Física por Estante"
          description="Fija primero el estante o caja donde estás ubicado; luego escanea el código de barras ISBN del libro (pistola USB o cámara del celular) o busca por título."
          actions={
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant={scanMode === 'stack' ? 'secondary' : 'outline'}
                leftIcon={<Layers aria-hidden="true" />}
                onClick={() => setScanMode('stack')}
              >
                Conteo por Pila
              </Button>
              <Button
                type="button"
                size="sm"
                variant={scanMode === 'beep_plus_one' ? 'secondary' : 'outline'}
                leftIcon={<Zap aria-hidden="true" />}
                onClick={() => setScanMode('beep_plus_one')}
              >
                Pistola +1 Automático
              </Button>
            </div>
          }
        >
          <div className="space-y-4 min-w-0">
            {/* Paso 1: Ubicación Fija */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-border bg-surface-muted/50 p-3.5 min-w-0">
              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="inv-active-campus" className="text-xs">
                  1. Sede / Espacio Físico Activo
                </Label>
                <Select value={activeCampus} onValueChange={setActiveCampus}>
                  <SelectTrigger
                    id="inv-active-campus"
                    className="w-full min-w-0 bg-surface [&>span]:truncate"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CAMPUS_OPTIONS.map((campus) => (
                      <SelectItem key={campus} value={campus}>
                        {campus}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="inv-active-shelf" className="text-xs">
                  2. Mueble, Estante, Entrepaño o Caja
                </Label>
                <Input
                  id="inv-active-shelf"
                  value={activeShelf}
                  onChange={(e) => setActiveShelf(e.target.value)}
                  placeholder="Ej. Estante 1 · Nivel B, Gabinete 3, Caja 05..."
                  className="bg-surface"
                />
              </div>
            </div>

            {/* Cámara en Vivo si se activa */}
            {cameraOpen ? (
              <div className="rounded-xl border border-border bg-surface-muted p-3.5 space-y-2.5 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-fg">
                    <Camera className="size-4 text-info shrink-0" aria-hidden="true" />
                    <span>{cameraHint}</span>
                  </div>
                  <Button type="button" size="sm" variant="outline" onClick={stopCamera}>
                    Cerrar Cámara
                  </Button>
                </div>
                <video
                  ref={videoRef}
                  className="w-full max-h-60 rounded-lg object-cover bg-bg"
                  muted
                  playsInline
                />
              </div>
            ) : null}

            {/* Paso 2: Escaneo ISBN o Búsqueda */}
            <form onSubmit={handleSaveStackCount} className="space-y-3 min-w-0">
              <div className="relative min-w-0">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 min-w-0">
                  <div className="relative flex-1 min-w-0">
                    <Barcode
                      aria-hidden="true"
                      className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-fg-subtle pointer-events-none"
                    />
                    <Input
                      ref={scanInputRef}
                      value={scanQuery}
                      aria-label="Código de barras ISBN o título del libro"
                      onChange={(e) => {
                        setScanQuery(e.target.value);
                        if (selectedCatalogBook) setSelectedCatalogBook(null);
                      }}
                      onKeyDown={(e) => {
                        if (
                          e.key === 'Enter' &&
                          normIsbn(scanQuery).length >= 10 &&
                          !selectedCatalogBook
                        ) {
                          e.preventDefault();
                          void handleBarcodeCaptured(scanQuery);
                        }
                      }}
                      placeholder="Dispara aquí con el lector ISBN (978...) o escribe título / autor..."
                      className="pl-9 font-medium"
                    />
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    leftIcon={<Camera aria-hidden="true" />}
                    onClick={cameraOpen ? stopCamera : () => void startCameraScanner()}
                  >
                    {cameraOpen ? 'Detener cámara' : 'Escanear con Cámara'}
                  </Button>
                </div>

                {/* Sugerencias instantáneas del catálogo */}
                {suggestions.length > 0 ? (
                  <div
                    role="listbox"
                    aria-label="Sugerencias del catálogo editorial"
                    className="mt-1.5 w-full rounded-xl border border-border bg-surface-elev shadow-md max-h-64 overflow-y-auto divide-y divide-border"
                  >
                    {suggestions.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => {
                          setSelectedCatalogBook(b);
                          setScanQuery(
                            `${b.title} (${b.isbnPrint || b.isbnDigital || 'S/ISBN'})`,
                          );
                        }}
                        className="w-full text-left px-3.5 py-2.5 hover:bg-surface-muted/70 transition-colors duration-fast"
                      >
                        <div className="font-semibold text-xs sm:text-sm text-fg break-words">
                          {b.title}
                        </div>
                        <div className="font-mono text-[11px] text-fg-muted mt-0.5">
                          {b.isbnPrint
                            ? `ISBN Impreso: ${b.isbnPrint}`
                            : `ISBN Digital: ${b.isbnDigital || '—'}`}
                          {` · Año: ${b.year || '—'}`}
                          {b.faculty ? ` · ${b.faculty}` : ''}
                        </div>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>

              {selectedCatalogBook ? (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-success/40 bg-success-soft/40 px-3.5 py-2.5 text-xs">
                  <div className="min-w-0">
                    <span className="font-semibold text-fg">Libro seleccionado:</span>{' '}
                    <span className="text-fg break-words">{selectedCatalogBook.title}</span>{' '}
                    <span className="font-mono text-fg-muted">
                      ({selectedCatalogBook.isbnPrint || selectedCatalogBook.isbnDigital || 'Sin ISBN'})
                    </span>
                  </div>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label="Quitar libro seleccionado"
                    onClick={() => {
                      setSelectedCatalogBook(null);
                      setScanQuery('');
                    }}
                  >
                    <X className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              ) : null}

              {/* Si el libro físico NO está en el catálogo digital (coedición o ejemplar externo) */}
              {!selectedCatalogBook && scanQuery.trim().length >= 4 && suggestions.length === 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl border border-warning/40 bg-warning-soft/40 p-3.5 min-w-0">
                  <div className="sm:col-span-2 space-y-1 min-w-0">
                    <Label htmlFor="inv-ext-title" className="text-xs" required>
                      Título del ejemplar físico (coedición / canje / histórico no listado)
                    </Label>
                    <Input
                      id="inv-ext-title"
                      placeholder="Título completo del libro físico..."
                      value={manualExternalTitle}
                      onChange={(e) => setManualExternalTitle(e.target.value)}
                      className="bg-surface"
                    />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <Label htmlFor="inv-ext-authors" className="text-xs">
                      Autores / Editorial
                    </Label>
                    <Input
                      id="inv-ext-authors"
                      placeholder="Autores o sello coeditor..."
                      value={manualExternalAuthors}
                      onChange={(e) => setManualExternalAuthors(e.target.value)}
                      className="bg-surface"
                    />
                  </div>
                </div>
              ) : null}

              {scanMode === 'stack' ? (
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 items-end min-w-0">
                  <div className="space-y-1 min-w-0">
                    <Label htmlFor="inv-qty-avail" className="text-xs" required>
                      Disponibles
                    </Label>
                    <Input
                      id="inv-qty-avail"
                      type="number"
                      min={0}
                      value={qtyAvailable}
                      onChange={(e) => setQtyAvailable(e.target.value)}
                      className="tabular-nums"
                    />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <Label htmlFor="inv-qty-res" className="text-xs">
                      Reserva Sello
                    </Label>
                    <Input
                      id="inv-qty-res"
                      type="number"
                      min={0}
                      value={qtyReserve}
                      onChange={(e) => setQtyReserve(e.target.value)}
                      className="tabular-nums"
                    />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <Label htmlFor="inv-qty-dmg" className="text-xs">
                      Deteriorados
                    </Label>
                    <Input
                      id="inv-qty-dmg"
                      type="number"
                      min={0}
                      value={qtyDamaged}
                      onChange={(e) => setQtyDamaged(e.target.value)}
                      className="tabular-nums"
                    />
                  </div>
                  <div className="space-y-1 min-w-0 col-span-2 sm:col-span-1">
                    <Label htmlFor="inv-notes" className="text-xs">
                      Nota (caja, estado)
                    </Label>
                    <Input
                      id="inv-notes"
                      placeholder="Opcional..."
                      value={countNotes}
                      onChange={(e) => setCountNotes(e.target.value)}
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <Button
                      type="submit"
                      variant="secondary"
                      fullWidth
                      loading={saving}
                      leftIcon={<Plus aria-hidden="true" />}
                    >
                      Guardar en Estante
                    </Button>
                  </div>
                </div>
              ) : null}
            </form>
          </div>
        </MetrikSectionCard>
      ) : null}

      {/* ==================================================================== */}
      {/* NAVEGACIÓN DE SUB-VISTAS DEL INVENTARIO FÍSICO                       */}
      {/* ==================================================================== */}
      <Tabs
        value={subView}
        onValueChange={(v) => setSubView(v as 'stock' | 'pending_catalog' | 'by_shelf')}
        className="w-full min-w-0"
      >
        <MetrikScrollableTabsList>
          <TabsTrigger value="stock" className="gap-1.5">
            <Package className="size-4" aria-hidden="true" />
            <span>Existencias en Oficina</span>
            <span className="font-mono text-xs tabular-nums text-fg-subtle">
              ({data.inventoryItems.length})
            </span>
          </TabsTrigger>
          <TabsTrigger value="pending_catalog" className="gap-1.5">
            <BookOpen className="size-4" aria-hidden="true" />
            <span>Impresos Pendientes por Contar</span>
            <span className="font-mono text-xs tabular-nums text-fg-subtle">
              ({pendingPhysicalBooks.length})
            </span>
          </TabsTrigger>
          <TabsTrigger value="by_shelf" className="gap-1.5">
            <Archive className="size-4" aria-hidden="true" />
            <span>Resumen por Estante / Caja</span>
            <span className="font-mono text-xs tabular-nums text-fg-subtle">
              ({locations.length})
            </span>
          </TabsTrigger>
        </MetrikScrollableTabsList>

        {/* VISTA 1: TABLA DE EXISTENCIAS FÍSICAS */}
        <TabsContent value="stock" className="mt-4 space-y-4 min-w-0">
          <MetrikActiveFilterBar
            visible={hasShelfFilter}
            summary={
              <span>
                Filtrando existencias en <strong>{activeShelfLabel}</strong> (
                {filteredStock.length} títulos · {copiesVal.toLocaleString('es-CO')} ejemplares)
              </span>
            }
            onReset={() => setShelfFilter('all')}
          />

          <MetrikSectionCard
            eyebrow="Control de Existencias"
            title={`Libros Inventariados en Oficina (${filteredStock.length.toLocaleString('es-CO')})`}
            description="Filtra por ubicación física o registra salidas reglamentarias hacia autores, ferias o canje interbibliotecario."
          >
            <MetrikDataTable
              columns={stockColumns}
              data={filteredStock}
              resetKey={shelfFilter}
              pageSize={20}
              stackOnMobile
              searchFn={searchStockRow}
              searchPlaceholder="Buscar título, ISBN, sede o estante..."
              searchAriaLabel="Buscar ejemplares físicos en inventario"
              emptyTitle="Sin ejemplares registrados en este filtro"
              emptyDescription="Escanea el primer libro en la estación superior o pasa a Impresos Pendientes por Contar para cargar con 1 clic."
              onClearFilters={hasShelfFilter ? () => setShelfFilter('all') : undefined}
              toolbarActions={
                <div className="w-full sm:w-64 min-w-0">
                  <Select value={shelfFilter} onValueChange={setShelfFilter}>
                    <SelectTrigger
                      aria-label="Filtrar por estante o ubicación física"
                      className="w-full min-w-0 [&>span]:truncate"
                    >
                      <SelectValue placeholder="Todas las ubicaciones" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todas las ubicaciones</SelectItem>
                      {locations.map((loc) => {
                        const key = `${loc.campus}__${loc.shelfLocation}`;
                        return (
                          <SelectItem key={key} value={key}>
                            {loc.shelfLocation} ({loc.copies} ej.)
                          </SelectItem>
                        );
                      })}
                    </SelectContent>
                  </Select>
                </div>
              }
            />
          </MetrikSectionCard>
        </TabsContent>

        {/* VISTA 2: CATÁLOGO DE EDICIONES IMPRESAS PENDIENTES POR CONTAR */}
        <TabsContent value="pending_catalog" className="mt-4 space-y-4 min-w-0">
          <MetrikSectionCard
            eyebrow="Conciliación Catálogo Impreso"
            title={`Ediciones Impresas Pendientes por Ubicar (${pendingPhysicalBooks.length.toLocaleString('es-CO')})`}
            description="Obras con ISBN impreso en el catálogo institucional que aún no registran conteo físico en oficina o bodega."
          >
            <MetrikDataTable
              columns={pendingCatalogColumns}
              data={pendingPhysicalBooks}
              pageSize={20}
              stackOnMobile
              searchFn={searchPendingCatalogRow}
              searchPlaceholder="Buscar título, ISBN impreso, autor o facultad..."
              searchAriaLabel="Buscar ediciones impresas pendientes de conteo"
              emptyTitle="Catálogo impreso 100% verificado"
              emptyDescription="Todas las ediciones impresas del catálogo tienen conteo físico registrado."
            />
          </MetrikSectionCard>
        </TabsContent>

        {/* VISTA 3: RESUMEN INTERACTIVO POR ESTANTE / CAJA */}
        <TabsContent value="by_shelf" className="mt-4 space-y-4 min-w-0">
          {locations.length === 0 ? (
            <EmptyState
              icon={<Archive aria-hidden="true" />}
              title="Aún no hay estantes ni cajas registradas"
              description="Al registrar el primer conteo físico aparecerá aquí la distribución por mueble, entrepaño y sede."
            />
          ) : (
            <MetrikCrossFilterCard
              eyebrow="Mapa Físico de Bodega y Oficina"
              title="Distribución de Ejemplares por Estante o Caja (clic para inspeccionar)"
              icon={<MapPin />}
              rows={shelfCrossFilterRows}
              selectedId={shelfFilter === 'all' ? null : shelfFilter}
              onSelect={(id) => {
                const next = shelfFilter === id ? 'all' : id;
                setShelfFilter(next);
                if (next !== 'all') {
                  setSubView('stock');
                }
              }}
            />
          )}
        </TabsContent>
      </Tabs>

      {/* ==================================================================== */}
      {/* SHEET 1: SALIDA / ENTREGA FÍSICA DE EJEMPLARES                       */}
      {/* ==================================================================== */}
      <MetrikResponsiveSheet
        open={Boolean(deliveryTarget)}
        onOpenChange={(open) => {
          if (!open) setDeliveryTarget(null);
        }}
        eyebrow="Movimiento de Bodega · Descuento de Disponibles"
        title="Registrar Salida Física de Ejemplares"
        description={
          deliveryTarget
            ? `${deliveryTarget.title} (${deliveryTarget.shelf_location} · Disponibles: ${deliveryTarget.quantity_available})`
            : undefined
        }
        footer={
          <div className="w-full flex flex-wrap items-center justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setDeliveryTarget(null)}>
              Cancelar
            </Button>
            <Button
              type="button"
              variant="primary"
              loading={saving}
              disabled={saving || !deliveryRecipient.trim()}
              leftIcon={<Send aria-hidden="true" />}
              onClick={() => void handleConfirmDelivery()}
            >
              Confirmar Salida y Descontar
            </Button>
          </div>
        }
      >
        {deliveryTarget ? (
          <div className="space-y-4 min-w-0">
            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="delivery-concept" required>
                Concepto de Salida
              </Label>
              <Select value={deliveryType} onValueChange={setDeliveryType}>
                <SelectTrigger id="delivery-concept" className="w-full min-w-0 [&>span]:truncate">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DELIVERY_CONCEPTS.map((c) => (
                    <SelectItem key={c.value} value={c.value}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="delivery-qty" required>
                Cantidad a retirar (máx. {deliveryTarget.quantity_available})
              </Label>
              <Input
                id="delivery-qty"
                type="number"
                min={1}
                max={deliveryTarget.quantity_available}
                value={deliveryQty}
                onChange={(e) => setDeliveryQty(e.target.value)}
                className="tabular-nums"
              />
            </div>

            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="delivery-recipient" required>
                Nombre de quien recibe / Evento
              </Label>
              <Input
                id="delivery-recipient"
                placeholder="Ej. Dr. Juan Pérez / Caja 2 FILBo..."
                value={deliveryRecipient}
                onChange={(e) => setDeliveryRecipient(e.target.value)}
              />
            </div>
          </div>
        ) : null}
      </MetrikResponsiveSheet>

      {/* ==================================================================== */}
      {/* SHEET 2: REGISTRO / AJUSTE DE CONTEO FÍSICO POR OBRA                 */}
      {/* ==================================================================== */}
      <MetrikResponsiveSheet
        open={Boolean(quickCountTarget)}
        onOpenChange={(open) => {
          if (!open) setQuickCountTarget(null);
        }}
        eyebrow="Toma Física Puntual"
        title="Registrar o Ajustar Ejemplares en Estante"
        description={
          quickCountTarget
            ? `${quickCountTarget.title}${quickCountTarget.isbn ? ` · ISBN ${quickCountTarget.isbn}` : ''}`
            : undefined
        }
        footer={
          <div className="w-full flex flex-wrap items-center justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setQuickCountTarget(null)}>
              Cancelar
            </Button>
            <Button
              type="button"
              variant="primary"
              loading={saving}
              disabled={saving}
              leftIcon={<Plus aria-hidden="true" />}
              onClick={() => void handleSaveQuickCountSheet()}
            >
              Guardar Conteo en Estante
            </Button>
          </div>
        }
      >
        {quickCountTarget ? (
          <div className="space-y-4 min-w-0">
            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="qc-campus">Sede / Espacio Físico</Label>
              <Select
                value={quickCountTarget.campus}
                onValueChange={(v) =>
                  setQuickCountTarget((prev) => (prev ? { ...prev, campus: v } : prev))
                }
              >
                <SelectTrigger id="qc-campus" className="w-full min-w-0 [&>span]:truncate">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CAMPUS_OPTIONS.map((campus) => (
                    <SelectItem key={campus} value={campus}>
                      {campus}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="qc-shelf" required>
                Mueble, Estante o Caja
              </Label>
              <Input
                id="qc-shelf"
                value={quickCountTarget.shelfLocation}
                onChange={(e) =>
                  setQuickCountTarget((prev) =>
                    prev ? { ...prev, shelfLocation: e.target.value } : prev,
                  )
                }
                placeholder="Ej. Estante 1 · Nivel A"
              />
            </div>

            <div className="grid grid-cols-3 gap-3 min-w-0">
              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="qc-avail" required>
                  Disponibles
                </Label>
                <Input
                  id="qc-avail"
                  type="number"
                  min={0}
                  value={quickCountTarget.quantityAvailable}
                  onChange={(e) =>
                    setQuickCountTarget((prev) =>
                      prev ? { ...prev, quantityAvailable: e.target.value } : prev,
                    )
                  }
                  className="tabular-nums"
                />
              </div>
              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="qc-res">Reserva Sello</Label>
                <Input
                  id="qc-res"
                  type="number"
                  min={0}
                  value={quickCountTarget.quantityReserve}
                  onChange={(e) =>
                    setQuickCountTarget((prev) =>
                      prev ? { ...prev, quantityReserve: e.target.value } : prev,
                    )
                  }
                  className="tabular-nums"
                />
              </div>
              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="qc-dmg">Deteriorados</Label>
                <Input
                  id="qc-dmg"
                  type="number"
                  min={0}
                  value={quickCountTarget.quantityDamaged}
                  onChange={(e) =>
                    setQuickCountTarget((prev) =>
                      prev ? { ...prev, quantityDamaged: e.target.value } : prev,
                    )
                  }
                  className="tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="qc-notes">Observaciones</Label>
              <Input
                id="qc-notes"
                placeholder="Estado de conservación, caja o referencia..."
                value={quickCountTarget.notes}
                onChange={(e) =>
                  setQuickCountTarget((prev) =>
                    prev ? { ...prev, notes: e.target.value } : prev,
                  )
                }
              />
            </div>
          </div>
        ) : null}
      </MetrikResponsiveSheet>
    </div>
  );
}
