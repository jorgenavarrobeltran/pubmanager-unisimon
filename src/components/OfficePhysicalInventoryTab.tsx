'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Package,
  Barcode,
  Camera,
  Download,
  Upload,
  Search,
  Plus,
  Send,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  MapPin,
  FileText,
  X,
} from 'lucide-react';

interface OfficeInventoryProps {
  canEdit: boolean;
}

function normIsbn(raw?: string | null): string {
  if (!raw) return '';
  return String(raw).replace(/[^0-9Xx]/g, '').toUpperCase();
}

export default function OfficePhysicalInventoryTab({ canEdit }: OfficeInventoryProps) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [subView, setSubView] = useState<'stock' | 'pending_catalog' | 'by_shelf'>('stock');

  // Sticky Shelf / Location Context (set once, scan many books!)
  const [activeCampus, setActiveCampus] = useState('Barranquilla — Oficina Publicaciones');
  const [activeShelf, setActiveShelf] = useState('Estante 1 · Nivel A');
  const [scanMode, setScanMode] = useState<'stack' | 'beep_plus_one'>('stack');

  // Scanner / Search state
  const [scanQuery, setScanQuery] = useState('');
  const [selectedCatalogBook, setSelectedCatalogBook] = useState<any | null>(null);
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

  // Table filter & outbound delivery modal
  const [tableFilter, setTableFilter] = useState('');
  const [shelfFilter, setShelfFilter] = useState('all');
  const [deliveryTarget, setDeliveryTarget] = useState<any | null>(null);
  const [deliveryQty, setDeliveryQty] = useState('1');
  const [deliveryType, setDeliveryType] = useState('entrega_autores');
  const [deliveryRecipient, setDeliveryRecipient] = useState('');

  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ kind: 'ok' | 'warn'; msg: string } | null>(null);

  const notify = (kind: 'ok' | 'warn', msg: string) => {
    setToast({ kind, msg });
    setTimeout(() => setToast(null), 4500);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/books-inventory', { cache: 'no-store' });
      if (res.ok) {
        setData(await res.json());
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Instant autocomplete suggestions from the 556 catalog books
  const suggestions = useMemo(() => {
    const q = scanQuery.trim().toLowerCase();
    if (!q || selectedCatalogBook) return [];
    const cleanDigits = normIsbn(q);
    return ((data?.catalogLookup || []) as any[])
      .filter((b) => {
        if (cleanDigits.length >= 4 && (b.isbnCleanPrint.includes(cleanDigits) || b.isbnCleanDigital.includes(cleanDigits))) {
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
      const catalog = (data?.catalogLookup || []) as any[];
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
            notify('ok', `+1 ejemplar sumado: "${matched.title}" en ${activeShelf} (Disp: ${j.item.quantity_available})`);
            setScanQuery('');
            await loadData();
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
        // Query OpenLibrary fallback for external/coedition books
        const extRes = await fetch(`/api/books-inventory?lookupIsbn=${encodeURIComponent(clean)}`).catch(() => null);
        const extJson = extRes && extRes.ok ? await extRes.json() : null;
        if (extJson?.found) {
          setManualExternalTitle(extJson.title || '');
          setManualExternalAuthors(extJson.authors || '');
          notify('warn', `ISBN externo detectado ("${extJson.title}"). Confirma cantidad para inventariarlo en oficina.`);
        } else {
          notify('warn', `ISBN ${rawCode} no figura en el catálogo digital. Escribe el título abajo para registrarlo en estante.`);
        }
      }
    },
    [data, scanMode, activeCampus, activeShelf, loadData]
  );

  const startCameraScanner = async () => {
    setCameraHint('Iniciando cámara trasera / webcam para leer código de barras ISBN-13...');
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

      const BarcodeDetectorCtor = (window as any).BarcodeDetector;
      if (!BarcodeDetectorCtor) {
        setCameraHint('Tu navegador no incluye BarcodeDetector nativo (usa Chrome en celular/PC o lector USB).');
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
      setCameraHint('No se pudo acceder a la cámara. Verifica permisos del navegador o usa el lector/buscador.');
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
          isbn: selectedCatalogBook?.isbnPrint || selectedCatalogBook?.isbnDigital || scanQuery.trim() || null,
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
        notify('ok', `Inventariado en ${activeShelf}: "${titleToUse}" (${j.item.quantity_available} disp. + ${j.item.quantity_reserve} reserva).`);
        setSelectedCatalogBook(null);
        setScanQuery('');
        setManualExternalTitle('');
        setManualExternalAuthors('');
        setCountNotes('');
        await loadData();
        scanInputRef.current?.focus();
      } else {
        notify('warn', j.error || 'Error guardando conteo.');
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
        notify('ok', `Salida registrada (${deliveryQty} ej.). Saldo disponible en estante: ${j.remainingAvailable}.`);
        setDeliveryTarget(null);
        setDeliveryRecipient('');
        await loadData();
      } else {
        notify('warn', j.error || 'No se pudo descontar del inventario.');
      }
    } finally {
      setSaving(false);
    }
  };

  // Export Prefilled Physical Count Excel Template
  const handleDownloadCountTemplate = async () => {
    const XLSX = await import('xlsx');
    const physicalBooks = ((data?.catalogLookup || []) as any[]).filter((b) => b.isPhysicalEdition);
    const existingByBookId = new Map<string, any>();
    for (const inv of data?.inventoryItems || []) {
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
    XLSX.writeFile(wb, `Planilla_Inventario_Fisico_Libros_Oficina_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  // Import Filled Excel Template
  const handleImportExcelCounts = async (file: File) => {
    setSaving(true);
    try {
      const XLSX = await import('xlsx');
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rawRows = XLSX.utils.sheet_to_json<any>(ws);

      const mapped = rawRows
        .map((r) => ({
          bookId: r['Book_ID (No borrar)'] || null,
          isbn: r['ISBN Impreso'] || null,
          title: r['Título del Libro'] || '',
          year: r['Año'] || null,
          faculty: r['Facultad'] || null,
          authors: r['Autores'] || null,
          campus: r['Sede'] || activeCampus,
          shelfLocation: r['Estante_o_Caja'] || activeShelf,
          quantityAvailable: Number(r['Ejemplares_Disponibles'] || 0),
          quantityReserve: Number(r['Ejemplares_Reserva_Sello'] || 0),
          quantityDamaged: Number(r['Ejemplares_Deteriorados'] || 0),
          notes: r['Observaciones'] || null,
        }))
        .filter((r) => r.title && r.quantityAvailable + r.quantityReserve + r.quantityDamaged > 0);

      const res = await fetch('/api/books-inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'bulk_import_counts', rows: mapped }),
      });
      const j = await res.json();
      if (res.ok) {
        notify('ok', `Planilla Excel importada: ${j.processed} títulos actualizados en el inventario físico.`);
        await loadData();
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
    const [{ jsPDF }, autoTableMod] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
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
      22.5
    );

    autoTable(doc, {
      startY: 32,
      head: [['Sede', 'Estante / Ubicación', 'ISBN', 'Título de la Obra', 'Año', 'Disp.', 'Reserva', 'Det.', 'Total', 'Contado por']],
      body: (data.inventoryItems || []).map((it: any) => [
        it.campus,
        it.shelf_location,
        it.isbn || '—',
        it.title,
        it.year_published ? String(it.year_published) : '—',
        String(it.quantity_available),
        String(it.quantity_reserve),
        String(it.quantity_damaged),
        String(Number(it.quantity_available) + Number(it.quantity_reserve) + Number(it.quantity_damaged)),
        it.last_counted_by || 'Equipo',
      ]),
      headStyles: { fillColor: [6, 78, 36], fontSize: 8 },
      bodyStyles: { fontSize: 7.5 },
    });

    const finalY = Math.min((doc as any).lastAutoTable.finalY + 18, doc.internal.pageSize.getHeight() - 22);
    doc.setTextColor(30, 41, 59);
    doc.setFontSize(9);
    doc.text('__________________________________________', 30, finalY);
    doc.text('MSc. Jorge Armando Navarro Beltrán', 30, finalY + 5);
    doc.text('Jefe del Departamento de Publicaciones', 30, finalY + 9.5);

    doc.text('__________________________________________', 160, finalY);
    doc.text('Responsable de Verificación Física en Oficina', 160, finalY + 5);
    doc.text('Ediciones Universidad Simón Bolívar', 160, finalY + 9.5);

    doc.save(`Acta_Inventario_Fisico_Libros_Unisimon_${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  const filteredStock = useMemo(() => {
    const items = (data?.inventoryItems || []) as any[];
    const qClean = tableFilter.toLowerCase().trim();
    return items.filter((it) => {
      if (shelfFilter !== 'all' && `${it.campus}__${it.shelf_location}` !== shelfFilter) return false;
      if (!qClean) return true;
      return (
        String(it.title || '').toLowerCase().includes(qClean) ||
        String(it.isbn || '').toLowerCase().includes(qClean) ||
        String(it.shelf_location || '').toLowerCase().includes(qClean) ||
        String(it.authors_label || '').toLowerCase().includes(qClean)
      );
    });
  }, [data, tableFilter, shelfFilter]);

  const pendingPhysicalBooks = useMemo(() => {
    const countedIds = new Set((data?.inventoryItems || []).map((x: any) => x.book_id).filter(Boolean));
    const qClean = tableFilter.toLowerCase().trim();
    return ((data?.catalogLookup || []) as any[]).filter((b) => {
      if (!b.isPhysicalEdition || countedIds.has(b.id)) return false;
      if (!qClean) return true;
      return b.title.toLowerCase().includes(qClean) || String(b.isbnPrint || '').includes(qClean);
    });
  }, [data, tableFilter]);

  if (loading) {
    return (
      <div className="card" style={{ padding: '36px', textAlign: 'center', color: '#64748B' }}>
        <RefreshCw size={24} color="#09843B" style={{ margin: '0 auto 8px' }} />
        Cargando estación de inventario físico de libros en oficina...
      </div>
    );
  }

  if (!data) return null;
  const k = data.kpis;
  const canWrite = canEdit || Boolean(data.canWrite);

  return (
    <div style={{ display: 'grid', gap: '20px' }}>
      {/* Cabecera Ejecutiva + Planilla Excel + Acta PDF */}
      <div className="card" style={{ padding: '20px 24px', borderTop: '4px solid #09843B' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '14px', flexWrap: 'wrap' }}>
          <div>
            <span style={{ fontSize: '10.5px', fontWeight: 800, color: '#09843B', textTransform: 'uppercase', letterSpacing: '0.6px' }}>
              Control Logístico de Ejemplares Impresos · Oficina y Bodega Publicaciones
            </span>
            <h3 style={{ margin: '3px 0 0', fontSize: '19px', fontWeight: 900, color: '#0F172A' }}>
              📦 Inventario Físico de Libros en Oficina (Escáner ISBN, Estantes, Reserva y Salidas)
            </h3>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <input
              ref={excelInputRef}
              type="file"
              accept=".xlsx,.xls"
              style={{ display: 'none' }}
              onChange={(e) => e.target.files?.[0] && handleImportExcelCounts(e.target.files[0])}
            />
            <button type="button" onClick={handleDownloadCountTemplate} className="btn btn-secondary btn-sm">
              <Download size={14} /> 1. Descargar Planilla Excel (161 Impresos)
            </button>
            {canWrite && (
              <button type="button" onClick={() => excelInputRef.current?.click()} className="btn btn-secondary btn-sm">
                <Upload size={14} /> 2. Subir Planilla Contada
              </button>
            )}
            <button
              type="button"
              onClick={handleExportOfficialActPdf}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '7px 13px',
                borderRadius: '8px', border: 'none', background: '#0F172A', color: 'white',
                fontSize: '12px', fontWeight: 800, cursor: 'pointer',
              }}
            >
              <FileText size={14} /> Descargar Acta Oficial PDF
            </button>
          </div>
        </div>

        {/* KPIs en Tiempo Real (reactivos a estante y búsqueda) */}
        {(() => {
          const hasInvFilters = Boolean(tableFilter.trim() || shelfFilter !== 'all');
          const copiesVal = hasInvFilters
            ? filteredStock.reduce((s, it) => s + (Number(it.quantity_total) || 0), 0)
            : k.totalPhysicalCopies;
          const titlesVal = hasInvFilters ? filteredStock.length : k.uniqueTitlesInOffice;
          const availVal = hasInvFilters
            ? filteredStock.reduce((s, it) => s + (Number(it.quantity_available) || 0), 0)
            : k.totalAvailable;
          const resVal = hasInvFilters
            ? filteredStock.reduce((s, it) => s + (Number(it.quantity_reserve) || 0), 0)
            : k.totalReserve;
          return (
            <div className="stats-grid" style={{ marginTop: '16px' }}>
              <div className="stat-card">
                <div className="stat-info">
                  <h4>{hasInvFilters ? 'Ejemplares en Filtro' : 'Total Ejemplares en Oficina'}</h4>
                  <div className="stat-value" style={{ color: '#0F172A' }}>{copiesVal}</div>
                  <div className="stat-subtitle">{titlesVal} títulos inventariados físicamente</div>
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-info">
                  <h4>Disponibles para Entrega / Ferias</h4>
                  <div className="stat-value" style={{ color: '#09843B' }}>{availVal}</div>
                  <div className="stat-subtitle">Libres sin tocar archivo histórico</div>
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-info">
                  <h4>Reserva Intocable del Sello</h4>
                  <div className="stat-value" style={{ color: '#1D4ED8' }}>{resVal}</div>
                  <div className="stat-subtitle">Testigo físico obligatorio en oficina</div>
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-info">
                  <h4>Avance Catálogo Impreso</h4>
                  <div className="stat-value" style={{ color: '#7C3AED' }}>
                    {k.physicalCatalogCounted}/{k.physicalCatalogTotal}
                  </div>
                  <div className="stat-subtitle">{pendingPhysicalBooks.length} impresos pendientes por ubicar</div>
                </div>
              </div>
            </div>
          );
        })()}
      </div>

      {toast && (
        <div style={{
          padding: '12px 16px', borderRadius: '10px', fontWeight: 700, fontSize: '13px',
          background: toast.kind === 'ok' ? '#ECFDF5' : '#FFFBEB',
          border: `1px solid ${toast.kind === 'ok' ? '#86EFAC' : '#FDE68A'}`,
          color: toast.kind === 'ok' ? '#065F46' : '#92400E',
        }}>
          {toast.kind === 'ok' ? '✅ ' : '⚠️ '} {toast.msg}
        </div>
      )}

      {/* ==================================================================== */}
      {/* ESTACIÓN DE TOMA FÍSICA RÁPIDA (PISTOLA USB / CÁMARA / BUSCADOR)     */}
      {/* ==================================================================== */}
      {canWrite && (
        <div className="card" style={{ padding: '20px 24px', borderLeft: '5px solid #1D4ED8', background: 'linear-gradient(135deg, #FFFFFF, #F8FAFC)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '14px' }}>
            <div>
              <h4 style={{ margin: 0, fontSize: '15.5px', fontWeight: 900, color: '#0F172A', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Barcode size={19} color="#1D4ED8" /> Estación Rápida de Toma Física por Estante
              </h4>
              <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#64748B' }}>
                Fija primero el estante o caja donde estás parado; luego escanea el código de barras ISBN del libro (lector USB o cámara del celular) o busca por título.
              </p>
            </div>

            <div style={{ display: 'flex', gap: '6px', background: '#E2E8F0', padding: '4px', borderRadius: '9px' }}>
              <button
                type="button"
                onClick={() => setScanMode('stack')}
                style={{
                  padding: '6px 12px', borderRadius: '7px', border: 'none', cursor: 'pointer', fontSize: '11.5px', fontWeight: 800,
                  background: scanMode === 'stack' ? '#0F172A' : 'transparent',
                  color: scanMode === 'stack' ? 'white' : '#334155',
                }}
              >
                📚 Conteo por Pila (Ej. 25 ej.)
              </button>
              <button
                type="button"
                onClick={() => setScanMode('beep_plus_one')}
                style={{
                  padding: '6px 12px', borderRadius: '7px', border: 'none', cursor: 'pointer', fontSize: '11.5px', fontWeight: 800,
                  background: scanMode === 'beep_plus_one' ? '#09843B' : 'transparent',
                  color: scanMode === 'beep_plus_one' ? 'white' : '#334155',
                }}
              >
                ⚡ Pistola +1 Automático
              </button>
            </div>
          </div>

          {/* Paso 1: Ubicación Fija */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '12px', marginBottom: '14px', padding: '12px', borderRadius: '10px', background: '#EFF6FF', border: '1px solid #BFDBFE' }}>
            <div>
              <label style={{ fontSize: '11px', fontWeight: 800, color: '#1E40AF', display: 'block', marginBottom: '4px' }}>
                1. Sede / Espacio Físico Activo
              </label>
              <select className="form-input" value={activeCampus} onChange={(e) => setActiveCampus(e.target.value)}>
                <option value="Barranquilla — Oficina Publicaciones">Barranquilla — Oficina Publicaciones</option>
                <option value="Barranquilla — Bodega / Archivo">Barranquilla — Bodega / Archivo</option>
                <option value="Cúcuta — Oficina Publicaciones">Cúcuta — Oficina Publicaciones</option>
                <option value="Vitrina / Sala de Exhibición">Vitrina / Sala de Exhibición</option>
                <option value="Cajas Listas para Feria (FILSAI / FILBo)">Cajas Listas para Feria (FILSAI / FILBo)</option>
              </select>
            </div>
            <div>
              <label style={{ fontSize: '11px', fontWeight: 800, color: '#1E40AF', display: 'block', marginBottom: '4px' }}>
                2. Mueble, Estante, Entrepaño o Caja #
              </label>
              <input
                className="form-input"
                value={activeShelf}
                onChange={(e) => setActiveShelf(e.target.value)}
                placeholder="Ej. Estante 1 · Nivel B, Gabinete 3, Caja #05..."
              />
            </div>
          </div>

          {/* Cámara en Vivo si se activa */}
          {cameraOpen && (
            <div style={{ marginBottom: '14px', padding: '14px', borderRadius: '12px', background: '#0F172A', color: 'white' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <span style={{ fontSize: '12px', fontWeight: 800, color: '#86EFAC' }}>📷 {cameraHint}</span>
                <button type="button" onClick={stopCamera} style={{ background: 'rgba(255,255,255,0.15)', border: 'none', color: 'white', borderRadius: '6px', padding: '4px 10px', cursor: 'pointer', fontSize: '12px', fontWeight: 700 }}>
                  Cerrar Cámara
                </button>
              </div>
              <video ref={videoRef} style={{ width: '100%', maxHeight: '240px', borderRadius: '8px', objectFit: 'cover' }} muted playsInline />
            </div>
          )}

          {/* Paso 2: Escaneo ISBN o Búsqueda */}
          <form onSubmit={handleSaveStackCount} style={{ display: 'grid', gap: '12px' }}>
            <div style={{ position: 'relative' }}>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <div style={{ flex: 1, minWidth: '260px', position: 'relative' }}>
                  <input
                    ref={scanInputRef}
                    className="form-input"
                    value={scanQuery}
                    onChange={(e) => {
                      setScanQuery(e.target.value);
                      if (selectedCatalogBook) setSelectedCatalogBook(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && normIsbn(scanQuery).length >= 10 && !selectedCatalogBook) {
                        e.preventDefault();
                        handleBarcodeCaptured(scanQuery);
                      }
                    }}
                    placeholder=" Dispara aquí con el lector de código de barras (978...) o escribe título / autor..."
                    style={{ fontWeight: 700 }}
                  />
                </div>
                <button
                  type="button"
                  onClick={cameraOpen ? stopCamera : startCameraScanner}
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '9px 14px',
                    borderRadius: '8px', border: '1px solid #CBD5E1', background: 'white', color: '#0F172A',
                    fontSize: '12px', fontWeight: 800, cursor: 'pointer',
                  }}
                >
                  <Camera size={15} color="#1D4ED8" /> Escanear con Cámara
                </button>
              </div>

              {/* Sugerencias instantáneas del catálogo */}
              {suggestions.length > 0 && (
                <div style={{
                  position: 'absolute', zIndex: 20, top: '44px', left: 0, right: 0,
                  background: 'white', border: '1px solid #CBD5E1', borderRadius: '10px',
                  boxShadow: '0 12px 28px rgba(15,23,42,0.14)', maxHeight: '260px', overflowY: 'auto',
                }}>
                  {suggestions.map((b) => (
                    <div
                      key={b.id}
                      onClick={() => {
                        setSelectedCatalogBook(b);
                        setScanQuery(`${b.title} (${b.isbnPrint || b.isbnDigital || 'S/ISBN'})`);
                      }}
                      style={{ padding: '9px 14px', borderBottom: '1px solid #F1F5F9', cursor: 'pointer', fontSize: '12.5px' }}
                    >
                      <div style={{ fontWeight: 800, color: '#0F172A' }}>{b.title}</div>
                      <div style={{ fontSize: '11px', color: '#64748B' }}>
                        {b.isbnPrint ? `📕 ISBN Impreso: ${b.isbnPrint}` : `📱 ISBN Digital: ${b.isbnDigital || '—'}`} · Año: {b.year || '—'} {b.faculty ? `· ${b.faculty}` : ''}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {selectedCatalogBook && (
              <div style={{ padding: '10px 14px', borderRadius: '10px', background: '#F0FDF4', border: '1px solid #86EFAC', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
                <div style={{ fontSize: '12.5px' }}>
                  <strong style={{ color: '#065F46' }}>Libro seleccionado del catálogo:</strong> {selectedCatalogBook.title}{' '}
                  <span style={{ color: '#475569' }}>({selectedCatalogBook.isbnPrint || selectedCatalogBook.isbnDigital || 'Sin ISBN'})</span>
                </div>
                <button type="button" onClick={() => { setSelectedCatalogBook(null); setScanQuery(''); }} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#64748B' }}>
                  <X size={16} />
                </button>
              </div>
            )}

            {/* Si el libro físico NO está en el catálogo digital (ej. coedición o ejemplar externo) */}
            {!selectedCatalogBook && scanQuery.trim().length >= 4 && suggestions.length === 0 && (
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '10px', padding: '10px 12px', borderRadius: '10px', background: '#FFFBEB', border: '1px solid #FDE68A' }}>
                <input
                  className="form-input"
                  placeholder="Título del libro físico (coedición / canje / histórico no listado) *"
                  value={manualExternalTitle}
                  onChange={(e) => setManualExternalTitle(e.target.value)}
                />
                <input
                  className="form-input"
                  placeholder="Autores / Editorial"
                  value={manualExternalAuthors}
                  onChange={(e) => setManualExternalAuthors(e.target.value)}
                />
              </div>
            )}

            {scanMode === 'stack' && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px', alignItems: 'end' }}>
                <div>
                  <label style={{ fontSize: '11.5px', fontWeight: 800, color: '#065F46' }}>Ejemplares Disponibles *</label>
                  <input type="number" min={0} className="form-input" value={qtyAvailable} onChange={(e) => setQtyAvailable(e.target.value)} />
                </div>
                <div>
                  <label style={{ fontSize: '11.5px', fontWeight: 800, color: '#1D4ED8' }}>Reserva Archivo Sello</label>
                  <input type="number" min={0} className="form-input" value={qtyReserve} onChange={(e) => setQtyReserve(e.target.value)} />
                </div>
                <div>
                  <label style={{ fontSize: '11.5px', fontWeight: 800, color: '#B45309' }}>Deteriorados / Muestra</label>
                  <input type="number" min={0} className="form-input" value={qtyDamaged} onChange={(e) => setQtyDamaged(e.target.value)} />
                </div>
                <div>
                  <label style={{ fontSize: '11.5px', fontWeight: 700, color: '#475569' }}>Nota (caja, estado...)</label>
                  <input className="form-input" placeholder="Opcional..." value={countNotes} onChange={(e) => setCountNotes(e.target.value)} />
                </div>
                <button type="submit" disabled={saving} className="btn btn-primary" style={{ height: '39px', justifyContent: 'center' }}>
                  <Plus size={16} /> {saving ? 'Guardando...' : 'Guardar en Estante'}
                </button>
              </div>
            )}
          </form>
        </div>
      )}

      {/* ==================================================================== */}
      {/* NAVEGACIÓN DE VISTAS DEL INVENTARIO FÍSICO                           */}
      {/* ==================================================================== */}
      <div className="card" style={{ padding: '18px 22px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '14px' }}>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {[
              { id: 'stock' as const, label: `📦 Existencias en Oficina (${data.inventoryItems.length})` },
              { id: 'pending_catalog' as const, label: `📕 Impresos Pendientes por Contar (${k.physicalCatalogPending})` },
              { id: 'by_shelf' as const, label: `🗄️ Resumen por Estante / Caja (${data.byLocation.length})` },
            ].map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => setSubView(v.id)}
                style={{
                  padding: '7px 13px', borderRadius: '999px', border: 'none', cursor: 'pointer',
                  fontSize: '12px', fontWeight: 800,
                  background: subView === v.id ? '#09843B' : '#F1F5F9',
                  color: subView === v.id ? 'white' : '#334155',
                }}
              >
                {v.label}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {subView === 'stock' && (
              <select className="form-input" style={{ width: '220px', fontSize: '12px' }} value={shelfFilter} onChange={(e) => setShelfFilter(e.target.value)}>
                <option value="all">Todas las ubicaciones</option>
                {(data.byLocation || []).map((loc: any) => (
                  <option key={`${loc.campus}__${loc.shelfLocation}`} value={`${loc.campus}__${loc.shelfLocation}`}>
                    {loc.shelfLocation} ({loc.copies} ej.)
                  </option>
                ))}
              </select>
            )}
            <div style={{ position: 'relative' }}>
              <Search size={14} style={{ position: 'absolute', left: '10px', top: '9px', color: '#94A3B8' }} />
              <input
                className="form-input"
                style={{ paddingLeft: '30px', width: '230px', fontSize: '12px' }}
                placeholder="Buscar título, ISBN o estante..."
                value={tableFilter}
                onChange={(e) => setTableFilter(e.target.value)}
              />
            </div>
          </div>
        </div>

        {/* VISTA 1: TABLA DE EXISTENCIAS FÍSICAS */}
        {subView === 'stock' && (
          filteredStock.length === 0 ? (
            <div style={{ padding: '28px', textAlign: 'center', color: '#64748B', background: '#F8FAFC', borderRadius: '10px', fontSize: '13px' }}>
              Aún no hay ejemplares registrados en este filtro. Escanea el primer libro arriba o pasa a la pestaña <strong>Impresos Pendientes por Contar</strong> para cargar con 1 clic.
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                <thead>
                  <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #E2E8F0', textAlign: 'left', color: '#475569' }}>
                    <th style={{ padding: '8px' }}>Ubicación Física</th>
                    <th style={{ padding: '8px' }}>Obra / ISBN</th>
                    <th style={{ padding: '8px', textAlign: 'center' }}>Disponibles</th>
                    <th style={{ padding: '8px', textAlign: 'center' }}>Reserva Sello</th>
                    <th style={{ padding: '8px', textAlign: 'center' }}>Total</th>
                    <th style={{ padding: '8px' }}>Último Conteo</th>
                    {canWrite && <th style={{ padding: '8px', textAlign: 'right' }}>Registrar Salida</th>}
                  </tr>
                </thead>
                <tbody>
                  {filteredStock.map((it: any) => {
                    const tot = Number(it.quantity_available) + Number(it.quantity_reserve) + Number(it.quantity_damaged);
                    const low = Number(it.quantity_available) <= 2;
                    return (
                      <tr key={it.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                        <td style={{ padding: '8px' }}>
                          <div style={{ fontWeight: 800, color: '#1E40AF', display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <MapPin size={12} /> {it.shelf_location}
                          </div>
                          <div style={{ fontSize: '10.5px', color: '#64748B' }}>{it.campus}</div>
                        </td>
                        <td style={{ padding: '8px' }}>
                          <div style={{ fontWeight: 800, color: '#0F172A' }}>{it.title}</div>
                          <div style={{ fontSize: '11px', color: '#64748B' }}>
                            {it.isbn ? `ISBN: ${it.isbn}` : 'S/ISBN'} {it.year_published ? `· ${it.year_published}` : ''} {it.faculty_name ? `· ${it.faculty_name}` : ''}
                          </div>
                        </td>
                        <td style={{ padding: '8px', textAlign: 'center' }}>
                          <span style={{
                            padding: '3px 9px', borderRadius: '999px', fontWeight: 900,
                            background: low ? '#FEF3C7' : '#DCFCE7',
                            color: low ? '#92400E' : '#15803D',
                          }}>
                            {it.quantity_available}
                          </span>
                        </td>
                        <td style={{ padding: '8px', textAlign: 'center', fontWeight: 700, color: '#1D4ED8' }}>
                          {it.quantity_reserve}
                        </td>
                        <td style={{ padding: '8px', textAlign: 'center', fontWeight: 900, color: '#0F172A' }}>
                          {tot}
                        </td>
                        <td style={{ padding: '8px', fontSize: '11px', color: '#64748B' }}>
                          {String(it.last_counted_at || '').slice(0, 10)} · {it.last_counted_by}
                        </td>
                        {canWrite && (
                          <td style={{ padding: '8px', textAlign: 'right' }}>
                            <button
                              type="button"
                              disabled={Number(it.quantity_available) <= 0}
                              onClick={() => {
                                setDeliveryTarget(it);
                                setDeliveryQty('1');
                              }}
                              style={{
                                padding: '5px 10px', borderRadius: '7px', border: '1px solid #CBD5E1',
                                background: Number(it.quantity_available) > 0 ? 'white' : '#F1F5F9',
                                color: Number(it.quantity_available) > 0 ? '#0F172A' : '#94A3B8',
                                fontSize: '11px', fontWeight: 800, cursor: Number(it.quantity_available) > 0 ? 'pointer' : 'not-allowed',
                              }}
                            >
                              <Send size={11} style={{ display: 'inline', marginRight: '4px' }} /> Entregar / Feria
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        )}

        {/* VISTA 2: CATÁLOGO DE 161 EDICIONES IMPRESAS PENDIENTES POR CONTAR */}
        {subView === 'pending_catalog' && (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
              <thead>
                <tr style={{ background: '#F8FAFC', borderBottom: '2px solid #E2E8F0', textAlign: 'left', color: '#475569' }}>
                  <th style={{ padding: '8px' }}>Año</th>
                  <th style={{ padding: '8px' }}>ISBN Impreso</th>
                  <th style={{ padding: '8px' }}>Título de Edición Física en Catálogo</th>
                  <th style={{ padding: '8px' }}>Facultad</th>
                  {canWrite && <th style={{ padding: '8px', textAlign: 'right' }}>Cargar a Estación</th>}
                </tr>
              </thead>
              <tbody>
                {pendingPhysicalBooks.slice(0, 80).map((b: any) => (
                  <tr key={b.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                    <td style={{ padding: '8px', fontWeight: 700 }}>{b.year || '—'}</td>
                    <td style={{ padding: '8px', fontFamily: 'monospace', fontWeight: 700, color: '#1E40AF' }}>
                      {b.isbnPrint || b.isbnDigital || '—'}
                    </td>
                    <td style={{ padding: '8px', fontWeight: 700, color: '#0F172A' }}>{b.title}</td>
                    <td style={{ padding: '8px', fontSize: '11px', color: '#64748B' }}>{b.faculty || '—'}</td>
                    {canWrite && (
                      <td style={{ padding: '8px', textAlign: 'right' }}>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedCatalogBook(b);
                            setScanQuery(b.title);
                            setScanMode('stack');
                            window.scrollTo({ top: 180, behavior: 'smooth' });
                          }}
                          style={{ padding: '4px 10px', borderRadius: '7px', border: 'none', background: '#09843B', color: 'white', fontSize: '11px', fontWeight: 800, cursor: 'pointer' }}
                        >
                          Contar en {activeShelf} ↑
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* VISTA 3: RESUMEN POR ESTANTE / CAJA */}
        {subView === 'by_shelf' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '12px' }}>
            {(data.byLocation || []).map((loc: any) => (
              <div key={`${loc.campus}__${loc.shelfLocation}`} style={{ padding: '14px 16px', borderRadius: '12px', border: '1px solid #E2E8F0', background: '#F8FAFC' }}>
                <div style={{ fontSize: '11px', fontWeight: 800, color: '#1D4ED8' }}>{loc.campus}</div>
                <div style={{ fontSize: '15px', fontWeight: 900, color: '#0F172A', marginTop: '2px' }}>{loc.shelfLocation}</div>
                <div style={{ fontSize: '12.5px', color: '#475569', marginTop: '6px' }}>
                  <strong>{loc.titles}</strong> títulos distintos · <strong style={{ color: '#09843B' }}>{loc.copies} ejemplares</strong>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal Rápido de Salida / Entrega de Ejemplares */}
      {deliveryTarget && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div className="card" style={{ width: '100%', maxWidth: '460px', padding: '22px 24px' }}>
            <h4 style={{ margin: '0 0 6px', fontSize: '16px', fontWeight: 900 }}>
              📤 Registrar Salida Física de Ejemplares
            </h4>
            <p style={{ margin: '0 0 14px', fontSize: '12.5px', color: '#64748B' }}>
              <strong>{deliveryTarget.title}</strong> ({deliveryTarget.shelf_location} · Disponibles: {deliveryTarget.quantity_available})
            </p>
            <div style={{ display: 'grid', gap: '10px' }}>
              <div>
                <label style={{ fontSize: '11.5px', fontWeight: 800 }}>Concepto de Salida *</label>
                <select className="form-input" value={deliveryType} onChange={(e) => setDeliveryType(e.target.value)}>
                  <option value="entrega_autores">Entrega reglamentaria a Autor(es)</option>
                  <option value="cortesia_institucional">Cortesía Institucional / Rectoría / Decanatura</option>
                  <option value="feria_filsai">Despacho a Feria FILSAI San Andrés</option>
                  <option value="feria_filbo">Despacho a Feria Internacional FILBo</option>
                  <option value="deposito_legal_bn">Depósito Legal (Biblioteca Nacional)</option>
                  <option value="biblioteca_unisimon">Entrega a Biblioteca Unisimón</option>
                  <option value="canje_academico">Canje Interbibliotecario</option>
                </select>
              </div>
              <div>
                <label style={{ fontSize: '11.5px', fontWeight: 800 }}>Cantidad a retirar (máx. {deliveryTarget.quantity_available}) *</label>
                <input type="number" min={1} max={deliveryTarget.quantity_available} className="form-input" value={deliveryQty} onChange={(e) => setDeliveryQty(e.target.value)} />
              </div>
              <div>
                <label style={{ fontSize: '11.5px', fontWeight: 800 }}>Nombre de quien recibe / Evento *</label>
                <input className="form-input" placeholder="Ej. Dr. Juan Pérez / Caja #2 FILBo..." value={deliveryRecipient} onChange={(e) => setDeliveryRecipient(e.target.value)} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '8px' }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDeliveryTarget(null)}>
                  Cancelar
                </button>
                <button type="button" disabled={saving || !deliveryRecipient.trim()} className="btn btn-primary btn-sm" onClick={handleConfirmDelivery}>
                  {saving ? 'Registrando...' : 'Confirmar Salida y Descontar'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
