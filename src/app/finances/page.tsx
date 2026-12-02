'use client';

import { useEffect, useState, useCallback, useMemo, Fragment } from 'react';
import * as XLSX from 'xlsx';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import {
  DollarSign,
  TrendingUp,
  Plus,
  Pencil,
  Trash2,
  Building2,
  Briefcase,
  PiggyBank,
  Search,
  Upload,
  Download,
  Receipt,
  CheckCircle2,
  Clock,
  RefreshCw,
  BookOpen,
  Award,
  X,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import ServiceForm from '@/components/ServiceForm';
import ProviderForm from '@/components/ProviderForm';
import ConfirmDialog from '@/components/ConfirmDialog';
import FinanceReconciliationTab from '@/components/FinanceReconciliationTab';

type FinTab = 'presupuesto' | 'ordenes' | 'conciliacion' | 'proveedores' | 'convenios';

interface DatawaveBudgetAccount {
  year: number;
  campus: string;
  costCenterCode: string;
  costCenterName: string;
  accountId: string;
  accountName: string;
  budgetGroup: 'GASTOS DE FUNCIONAMIENTO' | 'GASTOS DE PERSONAL' | string;
  approvedBudget: number;
  executedTotal: number;
  remainingBalance: number;
  executionPct: number | null;
  approvedMonthly: number[];
  executedMonthly: number[];
}

interface DatawavePurchaseOrder {
  id: string;
  poNumber: string;
  date: string;
  year: number;
  nit: string;
  provider: string;
  orderDescription: string;
  productName: string;
  productDetail: string;
  accountCode: string;
  accountName: string;
  costCenterCode: string;
  costCenterName: string;
  campus: string;
  orderStatus: string;
  utilizationStatus: string;
  isCommittedPending: boolean;
  editorialCategory: string;
  amount: number;
}

const CHART_COLORS = ['#09843B', '#0DB5CD', '#F6B221', '#EE7534', '#2563EB', '#7C3AED', '#DB2777', '#0F766E'];
const MONTH_NAMES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const PO_PAGE_SIZE = 18;

const STATUS_COLORS: Record<string, { bg: string; color: string }> = {
  cotizado: { bg: '#E3F2FD', color: '#1565C0' },
  en_proceso: { bg: '#FFF3E0', color: '#F57C00' },
  facturado: { bg: '#F3E5F5', color: '#7B1FA2' },
  pagado: { bg: '#E8F5E9', color: '#2E7D32' },
};

function classifyOrderCatClient(orderDesc: string, prodName: string, prodDetail: string, accName: string, provider: string): string {
  const itemTxt = `${orderDesc} ${prodName} ${prodDetail} ${provider}`.toLowerCase();
  const accTxt = `${accName}`.toLowerCase();
  if (itemTxt.includes('crimson') || itemTxt.includes('enago') || itemTxt.includes('traduccion') || itemTxt.includes('traducción')) {
    return 'Traducción y Edición (ENAGO / Artículos)';
  }
  if (
    itemTxt.includes('mdpi') ||
    itemTxt.includes('frontiers') ||
    itemTxt.includes('springer') ||
    itemTxt.includes('elsevier') ||
    itemTxt.includes('biomed') ||
    itemTxt.includes('wiley') ||
    itemTxt.includes('f1ooo') ||
    itemTxt.includes('f1000') ||
    itemTxt.includes('sia science') ||
    itemTxt.includes('circumpolar') ||
    itemTxt.includes('publicacion de articulo') ||
    itemTxt.includes('publicación de articulo') ||
    itemTxt.includes('publicacion de articulos')
  ) {
    return 'Publicación Científica (APC / Artículos)';
  }
  if (
    itemTxt.includes('revista') ||
    itemTxt.includes('psicogente') ||
    itemTxt.includes('psicoagente') ||
    itemTxt.includes('educación y humanismo') ||
    itemTxt.includes('educacion y humanismo') ||
    itemTxt.includes('desarrollo gerencial') ||
    itemTxt.includes('guarracuco') ||
    itemTxt.includes('ojs')
  ) {
    return 'Producción y Diagramación de Revistas';
  }
  if (itemTxt.includes('feria') || itemTxt.includes('stand') || accTxt.includes('promocion') || itemTxt.includes('unilibros')) {
    return 'Ferias del Libro y Divulgación Editorial';
  }
  if (itemTxt.includes('sostenimiento') || itemTxt.includes('suscripcion') || itemTxt.includes('suscripción') || itemTxt.includes('membresia') || itemTxt.includes('afiliacion') || itemTxt.includes('canva') || itemTxt.includes('linking association') || itemTxt.includes('doi')) {
    return 'Suscripciones, Membresías y Software (ASEUC / Canva / DOI)';
  }
  if (itemTxt.includes('tiquete') || itemTxt.includes('alojamiento') || accTxt.includes('manutencion') || itemTxt.includes('hotel') || itemTxt.includes('turismo') || itemTxt.includes('viajar') || itemTxt.includes('aviatur') || itemTxt.includes('transporte')) {
    return 'Movilidad Académica y Viáticos Editoriales';
  }
  if (itemTxt.includes('libro') || itemTxt.includes('guia') || itemTxt.includes('guía') || itemTxt.includes('cartilla') || itemTxt.includes('ejemplar') || itemTxt.includes('impres') || itemTxt.includes('edicion') || itemTxt.includes('edición') || itemTxt.includes('isbn') || accTxt.includes('dotacion de libros')) {
    return 'Edición, Diagramación e Impresión de Libros';
  }
  return 'Dotación, Equipos y Operación Editorial';
}

export default function FinancesPage() {
  const { isReadOnly } = useAuth();
  const canEdit = !isReadOnly('finances');

  const [activeTab, setActiveTab] = useState<FinTab>('presupuesto');
  const [selectedPeriod, setSelectedPeriod] = useState<string>('2026'); // 'ALL' | '2026' | '2025' | ...
  const [budgetGroupFilter, setBudgetGroupFilter] = useState<'ALL' | 'GASTOS DE FUNCIONAMIENTO' | 'GASTOS DE PERSONAL'>('ALL');
  const [expandedAccount, setExpandedAccount] = useState<string | null>(null);

  // DataWave store loaded directly from PostgreSQL
  const [budgetAccounts, setBudgetAccounts] = useState<DatawaveBudgetAccount[]>([]);
  const [monthlyExecution, setMonthlyExecution] = useState<any[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<DatawavePurchaseOrder[]>([]);
  const [exportedAtLabel, setExportedAtLabel] = useState<string>('Corte DataWave 2026');

  // Supabase tables (providers + external_services)
  const [providers, setProviders] = useState<any[]>([]);
  const [services, setServices] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [importingDw, setImportingDw] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Filters for Purchase Orders & Providers
  const [poSearch, setPoSearch] = useState('');
  const [poCategoryFilter, setPoCategoryFilter] = useState('all');
  const [poStateFilter, setPoStateFilter] = useState<'all' | 'cerradas' | 'transito' | 'atipicos' | 'duplicadas'>('all');
  const [poPage, setPoPage] = useState(1);
  const [provSearch, setProvSearch] = useState('');

  // Modals
  const [showService, setShowService] = useState(false);
  const [showProvider, setShowProvider] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const [deleteItem, setDeleteItem] = useState<{ table: string; id: string; label: string } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const formatCOP = (a: number) =>
    new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(a || 0);

  const formatCompactCOP = (a: number) => {
    if (Math.abs(a) >= 1_000_000_000) return `$${(a / 1_000_000_000).toFixed(2)} mil M`;
    if (Math.abs(a) >= 1_000_000) return `$${(a / 1_000_000).toFixed(1)} M`;
    return formatCOP(a);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const [dwRes, pRes, sRes] = await Promise.all([
        fetch('/api/cloud-store?module=finances-datawave', { cache: 'no-store' }).catch(() => null),
        supabase.from('providers').select('*').order('name'),
        supabase.from('external_services').select('*').order('request_date', { ascending: false }),
      ]);

      if (dwRes && dwRes.ok) {
        const dw = await dwRes.json();
        if (Array.isArray(dw.budgetExecution2026) && dw.budgetExecution2026.length > 0) {
          setBudgetAccounts(dw.budgetExecution2026);
        }
        if (Array.isArray(dw.monthlyExecution2026) && dw.monthlyExecution2026.length > 0) {
          setMonthlyExecution(dw.monthlyExecution2026);
        }
        if (Array.isArray(dw.purchaseOrders) && dw.purchaseOrders.length > 0) {
          setPurchaseOrders(dw.purchaseOrders);
        }
        if (dw.exportedAt) setExportedAtLabel(dw.exportedAt);
      }

      setProviders(pRes.data || []);
      setServices(sRes.data || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    if (typeof window !== 'undefined' && window.location.search.includes('tab=conciliacion')) {
      setActiveTab('conciliacion');
    }
  }, [loadData]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    setPoPage(1);
  }, [selectedPeriod, poSearch, poCategoryFilter, poStateFilter]);

  /* ============================================================================
   * 1. BUDGET EXECUTION ANALYTICS (DataWave CC 340201008 — 2026)
   * ============================================================================ */
  const filteredBudgetAccounts = useMemo(() => {
    if (budgetGroupFilter === 'ALL') return budgetAccounts;
    return budgetAccounts.filter((a) => a.budgetGroup === budgetGroupFilter);
  }, [budgetAccounts, budgetGroupFilter]);

  const budgetKpis = useMemo(() => {
    const totalApproved = filteredBudgetAccounts.reduce((s, a) => s + (a.approvedBudget || 0), 0);
    const totalExecuted = filteredBudgetAccounts.reduce((s, a) => s + (a.executedTotal || 0), 0);
    const remaining = totalApproved - totalExecuted;
    const pct = totalApproved > 0 ? Number(((totalExecuted / totalApproved) * 100).toFixed(1)) : 0;

    const funcApproved = budgetAccounts
      .filter((a) => a.budgetGroup === 'GASTOS DE FUNCIONAMIENTO')
      .reduce((s, a) => s + (a.approvedBudget || 0), 0);
    const persApproved = budgetAccounts
      .filter((a) => a.budgetGroup === 'GASTOS DE PERSONAL')
      .reduce((s, a) => s + (a.approvedBudget || 0), 0);

    const pubAcc = budgetAccounts.find((a) => a.accountId === '52111901');
    return {
      totalApproved,
      totalExecuted,
      remaining,
      pct,
      funcApproved,
      persApproved,
      pubApproved: pubAcc?.approvedBudget || 0,
      pubExecuted: pubAcc?.executedTotal || 0,
      pubPct: pubAcc?.executionPct || 0,
    };
  }, [filteredBudgetAccounts, budgetAccounts]);

  /* ============================================================================
   * 2. PURCHASE ORDERS ANALYTICS (2021–2026 Historical + Per-Year)
   * ============================================================================ */
  const availableYears = useMemo(() => {
    const yrs = Array.from(new Set(purchaseOrders.map((p) => p.year))).sort((a, b) => b - a);
    return yrs.length > 0 ? yrs : [2026, 2025, 2024, 2023, 2022, 2021];
  }, [purchaseOrders]);

  const periodScopedOrders = useMemo(() => {
    if (selectedPeriod === 'ALL') return purchaseOrders;
    const yr = parseInt(selectedPeriod, 10);
    return purchaseOrders.filter((p) => p.year === yr);
  }, [purchaseOrders, selectedPeriod]);

  // Detect suspected duplicate POs: DIFFERENT poNumber in same year with same provider, same amount, and matching normalized productDetail/orderDescription
  const duplicatePoIds = useMemo(() => {
    const norm = (s: string) =>
      (s || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    const groups = new Map<string, DatawavePurchaseOrder[]>();
    for (const p of purchaseOrders) {
      const sig = `${p.year}|${norm(p.provider)}|${p.amount}|${norm(p.productDetail || p.orderDescription).slice(0, 48)}`;
      const arr = groups.get(sig) || [];
      arr.push(p);
      groups.set(sig, arr);
    }
    const flagged = new Set<string>();
    for (const arr of groups.values()) {
      const distinctPos = new Set(arr.map((x) => x.poNumber));
      if (distinctPos.size > 1) {
        arr.forEach((x) => flagged.add(x.id));
      }
    }
    return flagged;
  }, [purchaseOrders]);

  // Detect statistical outlier amounts per editorial category (Tukey upper fence: Q3 + 1.5*IQR and >= 2.5x historical median)
  const outlierMetaById = useMemo(() => {
    const quantile = (sorted: number[], q: number) => {
      if (sorted.length === 0) return 0;
      const pos = (sorted.length - 1) * q;
      const base = Math.floor(pos);
      const rest = pos - base;
      return sorted[base + 1] !== undefined ? sorted[base] + rest * (sorted[base + 1] - sorted[base]) : sorted[base];
    };

    const byCat = new Map<string, DatawavePurchaseOrder[]>();
    for (const p of purchaseOrders) {
      const arr = byCat.get(p.editorialCategory) || [];
      arr.push(p);
      byCat.set(p.editorialCategory, arr);
    }

    const out = new Map<string, { ratio: string; median: number; fence: number }>();
    for (const [, arr] of byCat.entries()) {
      const vals = arr.map((x) => x.amount).filter((v) => v > 0).sort((a, b) => a - b);
      if (vals.length < 4) continue;
      const med = quantile(vals, 0.5);
      const q1 = quantile(vals, 0.25);
      const q3 = quantile(vals, 0.75);
      const iqr = q3 - q1;
      const fence = Math.max(q3 + 1.5 * iqr, med * 2.5, 3_000_000);
      for (const item of arr) {
        if (item.amount >= fence) {
          out.set(item.id, {
            ratio: med > 0 ? (item.amount / med).toFixed(1) : '—',
            median: Math.round(med),
            fence: Math.round(fence),
          });
        }
      }
    }
    return out;
  }, [purchaseOrders]);

  const filteredOrders = useMemo(() => {
    const q = poSearch.trim().toLowerCase();
    return periodScopedOrders.filter((p) => {
      if (poCategoryFilter !== 'all' && p.editorialCategory !== poCategoryFilter) return false;
      if (poStateFilter === 'cerradas' && p.isCommittedPending) return false;
      if (poStateFilter === 'transito' && !p.isCommittedPending) return false;
      if (poStateFilter === 'atipicos' && !outlierMetaById.has(p.id)) return false;
      if (poStateFilter === 'duplicadas' && !duplicatePoIds.has(p.id)) return false;
      if (q) {
        const hit =
          p.poNumber.toLowerCase().includes(q) ||
          p.provider.toLowerCase().includes(q) ||
          (p.nit || '').toLowerCase().includes(q) ||
          p.orderDescription.toLowerCase().includes(q) ||
          (p.productDetail || '').toLowerCase().includes(q) ||
          p.accountName.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [periodScopedOrders, poSearch, poCategoryFilter, poStateFilter, duplicatePoIds, outlierMetaById]);

  const hasPoSubFilters = Boolean(
    poCategoryFilter !== 'all' ||
    poStateFilter !== 'all' ||
    poSearch.trim()
  );

  const poAnalytics = useMemo(() => {
    const srcOrders = filteredOrders;
    const uniquePoSet = new Set(srcOrders.map((p) => p.poNumber));
    const totalAmount = srcOrders.reduce((s, p) => s + (p.amount || 0), 0);
    const closedAmount = srcOrders
      .filter((p) => !p.isCommittedPending)
      .reduce((s, p) => s + (p.amount || 0), 0);
    const transitOrders = srcOrders.filter((p) => p.isCommittedPending);
    const transitAmount = transitOrders.reduce((s, p) => s + (p.amount || 0), 0);

    // Yearly historical chart (always 2021..2026, scoped by category/state/search when filtered)
    const yrMap = new Map<number, { year: string; valorMillones: number; totalCOP: number; ordersSet: Set<string> }>();
    const q = poSearch.trim().toLowerCase();
    for (const p of purchaseOrders) {
      if (poCategoryFilter !== 'all' && p.editorialCategory !== poCategoryFilter) continue;
      if (poStateFilter === 'cerradas' && p.isCommittedPending) continue;
      if (poStateFilter === 'transito' && !p.isCommittedPending) continue;
      if (q) {
        const hit =
          p.poNumber.toLowerCase().includes(q) ||
          p.provider.toLowerCase().includes(q) ||
          (p.nit || '').toLowerCase().includes(q) ||
          p.orderDescription.toLowerCase().includes(q) ||
          (p.productDetail || '').toLowerCase().includes(q) ||
          p.accountName.toLowerCase().includes(q);
        if (!hit) continue;
      }
      const row = yrMap.get(p.year) || {
        year: String(p.year),
        valorMillones: 0,
        totalCOP: 0,
        ordersSet: new Set<string>(),
      };
      row.totalCOP += p.amount || 0;
      row.ordersSet.add(p.poNumber);
      yrMap.set(p.year, row);
    }
    const yearlyHistory = Array.from(yrMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, d]) => ({
        year: d.year,
        millonesCOP: Math.round((d.totalCOP / 1_000_000) * 10) / 10,
        ordenesUnicas: d.ordersSet.size,
      }));

    // Editorial Category breakdown for selected & filtered orders
    const catMap = new Map<string, { name: string; value: number; count: number }>();
    for (const p of srcOrders) {
      const c = p.editorialCategory || 'Otro';
      const row = catMap.get(c) || { name: c, value: 0, count: 0 };
      row.value += p.amount || 0;
      row.count += 1;
      catMap.set(c, row);
    }
    const byCategory = Array.from(catMap.values())
      .map((c) => ({ ...c, millones: Math.round((c.value / 1_000_000) * 10) / 10 }))
      .sort((a, b) => b.value - a.value);

    // Top providers for selected & filtered orders
    const prvMap = new Map<string, { provider: string; totalCOP: number; ordersSet: Set<string> }>();
    for (const p of srcOrders) {
      const row = prvMap.get(p.provider) || { provider: p.provider, totalCOP: 0, ordersSet: new Set() };
      row.totalCOP += p.amount || 0;
      row.ordersSet.add(p.poNumber);
      prvMap.set(p.provider, row);
    }
    const topProviders = Array.from(prvMap.values())
      .map((x) => ({
        provider: x.provider.length > 28 ? x.provider.slice(0, 26) + '…' : x.provider,
        fullProvider: x.provider,
        totalCOP: Math.round(x.totalCOP),
        millones: Math.round((x.totalCOP / 1_000_000) * 10) / 10,
        ordenes: x.ordersSet.size,
      }))
      .sort((a, b) => b.totalCOP - a.totalCOP)
      .slice(0, 8);

    return {
      linesCount: srcOrders.length,
      uniquePoCount: uniquePoSet.size,
      totalAmount,
      closedAmount,
      transitLinesCount: transitOrders.length,
      transitAmount,
      yearlyHistory,
      byCategory,
      topProviders,
    };
  }, [filteredOrders, purchaseOrders, poCategoryFilter, poStateFilter, poSearch]);

  const uniquePoCategories = useMemo(
    () => Array.from(new Set(purchaseOrders.map((p) => p.editorialCategory))).sort(),
    [purchaseOrders]
  );

  const poTotalPages = Math.max(1, Math.ceil(filteredOrders.length / PO_PAGE_SIZE));
  const pagedOrders = filteredOrders.slice((poPage - 1) * PO_PAGE_SIZE, poPage * PO_PAGE_SIZE);

  // Enrich Supabase providers with live PO totals
  const enrichedProviders = useMemo(() => {
    const q = provSearch.trim().toLowerCase();
    return providers
      .map((p) => {
        const matchingPos = purchaseOrders.filter(
          (o) =>
            (p.nit && o.nit && String(p.nit).trim() === String(o.nit).trim()) ||
            o.provider.toUpperCase().trim() === String(p.name || '').toUpperCase().trim()
        );
        const totalHist = matchingPos.reduce((s, o) => s + o.amount, 0);
        const total2026 = matchingPos.filter((o) => o.year === 2026).reduce((s, o) => s + o.amount, 0);
        const uniqueHist = new Set(matchingPos.map((o) => o.poNumber)).size;
        const unique2026 = new Set(matchingPos.filter((o) => o.year === 2026).map((o) => o.poNumber)).size;
        return {
          ...p,
          totalHist,
          total2026,
          uniqueHist,
          unique2026,
        };
      })
      .filter((p) => {
        if (!q) return true;
        return (
          String(p.name || '').toLowerCase().includes(q) ||
          String(p.nit || '').toLowerCase().includes(q) ||
          (p.service_types || []).join(' ').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.total2026 - a.total2026 || b.totalHist - a.totalHist);
  }, [providers, purchaseOrders, provSearch]);

  const filteredServices = useMemo(() => {
    if (selectedPeriod === 'ALL') return services;
    return services.filter((s) => {
      const d = s.request_date || s.date || s.created_at || '';
      return String(d).startsWith(selectedPeriod);
    });
  }, [services, selectedPeriod]);

  /* ============================================================================
   * 3. AUTO-DETECTING DATAWAVE EXCEL IMPORTER (Órdenes de Compra & Ejecución)
   * ============================================================================ */
  const handleImportDatawaveExcel = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setImportingDw(true);
    try {
      let importedOrders: DatawavePurchaseOrder[] = [];
      let importedBudget: DatawaveBudgetAccount[] | null = null;
      let importedMonthly: any[] | null = null;

      for (const file of Array.from(files)) {
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: 'array' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const rows: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });

        // Detect header row (usually row index 3 in DataWave)
        const headerIdx = rows.findIndex((r) =>
          r.some(
            (c) =>
              String(c).toLowerCase().includes('orden de compra') ||
              String(c).toLowerCase().includes('cuenta contable')
          )
        );
        if (headerIdx === -1) continue;
        const headers = rows[headerIdx].map((h) => String(h).toLowerCase().trim());
        const dataRows = rows.slice(headerIdx + 1).filter((r) => r[0] !== '' && r[0] != null);

        // Case A: DataWave Purchase Orders Report
        if (headers.some((h) => h.includes('orden de compra'))) {
          dataRows.forEach((r, idx) => {
            const poNumber = String(r[0]).trim();
            const date = String(r[1] || '').trim();
            const year = parseInt(date.slice(0, 4), 10) || new Date().getFullYear();
            const nit = String(r[2] || '').trim();
            const provider = String(r[3] || '').trim().replace(/\s+/g, ' ').replace(/\s+\.$/, '');
            const orderDescription = String(r[4] || '').trim().replace(/\s+/g, ' ');
            const productName = String(r[5] || '').trim().replace(/\s+/g, ' ');
            const productDetail = String(r[6] || '').trim().replace(/\s+/g, ' ');
            const accountCode = String(r[7] || '').trim();
            const accountName = String(r[8] || 'PUBLICACIONES').trim();
            const orderStatus = String(r[13] || '').trim();
            const utilizationStatus = String(r[14] || '').trim();
            const amount = Math.round(Number(r[15] || 0) * 100) / 100;
            importedOrders.push({
              id: `po-${poNumber}-${Date.now()}-${idx}`,
              poNumber,
              date,
              year,
              nit,
              provider,
              orderDescription,
              productName,
              productDetail,
              accountCode,
              accountName,
              costCenterCode: String(r[9] || '340201008'),
              costCenterName: String(r[10] || 'DEPARTAMENTO DE PUBLICACIONES'),
              campus: 'Barranquilla',
              orderStatus,
              utilizationStatus,
              isCommittedPending: orderStatus === 'APLICADO' && utilizationStatus === 'NO UTILIZADA',
              editorialCategory: classifyOrderCatClient(orderDescription, productName, productDetail, accountName, provider),
              amount,
            });
          });
        }
        // Case B: DataWave Budget Execution Report
        else if (headers.some((h) => h.includes('cuenta contable'))) {
          const accMap = new Map<string, DatawaveBudgetAccount>();
          for (const r of dataRows) {
            const campus = String(r[0] || 'Barranquilla').trim();
            const year = Number(r[1] || 2026);
            const accountId = String(r[4] || '').trim();
            const accountName = String(r[5] || '').trim().replace(/\s+/g, ' ');
            const budgetGroup = String(r[6] || '').trim();
            const movType = String(r[7] || '').trim();
            const mVals = r.slice(8, 20).map((v) => Math.round(Number(v || 0) * 100) / 100);
            const sum = Math.round(mVals.reduce((s, v) => s + v, 0) * 100) / 100;

            const key = `${year}-${accountId}`;
            const cur = accMap.get(key) || {
              year,
              campus,
              costCenterCode: String(r[2] || '340201008'),
              costCenterName: String(r[3] || 'DEPARTAMENTO DE PUBLICACIONES'),
              accountId,
              accountName,
              budgetGroup,
              approvedBudget: 0,
              executedTotal: 0,
              remainingBalance: 0,
              executionPct: null,
              approvedMonthly: Array(12).fill(0),
              executedMonthly: Array(12).fill(0),
            };
            if (movType.toLowerCase().includes('aprobado')) {
              cur.approvedBudget = sum;
              cur.approvedMonthly = mVals;
            } else if (movType.toLowerCase().includes('ejecutado')) {
              cur.executedTotal = sum;
              cur.executedMonthly = mVals;
            }
            accMap.set(key, cur);
          }
          importedBudget = Array.from(accMap.values())
            .map((a) => ({
              ...a,
              remainingBalance: Math.round((a.approvedBudget - a.executedTotal) * 100) / 100,
              executionPct: a.approvedBudget > 0 ? Number(((a.executedTotal / a.approvedBudget) * 100).toFixed(1)) : null,
            }))
            .sort((a, b) => (b.approvedBudget || b.executedTotal) - (a.approvedBudget || a.executedTotal));

          importedMonthly = MONTH_NAMES.map((month, idx) => {
            let pub = 0;
            let otros = 0;
            let pers = 0;
            for (const acc of importedBudget!) {
              const v = acc.executedMonthly[idx] || 0;
              if (acc.accountId === '52111901') pub += v;
              else if (acc.budgetGroup === 'GASTOS DE FUNCIONAMIENTO') otros += v;
              else pers += v;
            }
            return {
              monthIndex: idx,
              month,
              publicaciones: Math.round(pub),
              otrosFuncionamiento: Math.round(otros),
              personal: Math.round(pers),
              totalMes: Math.round(pub + otros + pers),
            };
          });
        }
      }

      if (importedOrders.length === 0 && !importedBudget) {
        setToast('⚠️ No se detectó estructura de Órdenes de Compra ni Ejecución Presupuestal DataWave en el Excel.');
        return;
      }

      const res = await fetch('/api/cloud-store', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          module: 'finances-datawave',
          ...(importedOrders.length > 0 ? { upsertPurchaseOrders: importedOrders } : {}),
          ...(importedBudget ? { budgetExecution2026: importedBudget, monthlyExecution2026: importedMonthly } : {}),
          exportedAt: new Date().toLocaleString('es-CO'),
        }),
      });
      if (res.ok) {
        await loadData();
        setToast(
          `✅ Reporte DataWave sincronizado en la nube (${importedOrders.length > 0 ? `${importedOrders.length} líneas de OC` : ''}${importedOrders.length > 0 && importedBudget ? ' + ' : ''}${importedBudget ? `${importedBudget.length} cuentas presupuestales` : ''}).`
        );
      } else {
        setToast('⚠️ Error guardando el reporte DataWave en la nube.');
      }
    } finally {
      setImportingDw(false);
    }
  };

  const handleExportConsolidatedExcel = () => {
    const wb = XLSX.utils.book_new();

    const budRows = budgetAccounts.map((a) => ({
      'Cuenta Contable': a.accountId,
      'Nombre de Cuenta': a.accountName,
      'Categoría Presupuestal': a.budgetGroup,
      'Presupuesto Aprobado 2026 (COP)': a.approvedBudget,
      'Total Ejecutado Ene-Nov 2026 (COP)': a.executedTotal,
      'Saldo Disponible (COP)': a.remainingBalance,
      '% Ejecución': a.executionPct != null ? `${a.executionPct}%` : '—',
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(budRows), 'Ejecucion_Ppto_2026');

    const poRows = filteredOrders.map((p) => ({
      'N° Orden de Compra': p.poNumber,
      Fecha: p.date,
      Año: p.year,
      NIT: p.nit,
      Proveedor: p.provider,
      'Línea Editorial': p.editorialCategory,
      'Descripción Orden': p.orderDescription,
      'Cuenta Contable': `${p.accountCode} - ${p.accountName}`,
      'Estado Orden': p.orderStatus,
      'Estado Utilización': p.utilizationStatus,
      'Valor (COP)': p.amount,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(poRows), 'Ordenes_Compra_DataWave');

    const provRows = enrichedProviders.map((p) => ({
      Proveedor: p.name,
      NIT: p.nit || '—',
      Especialidad: (p.service_types || []).join(', '),
      'OC en 2026': p.unique2026,
      'Contratado 2026 (COP)': p.total2026,
      'OC Históricas (2021-2026)': p.uniqueHist,
      'Contratado Histórico (COP)': p.totalHist,
      Estado: p.status,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(provRows), 'Proveedores_CC340201008');

    XLSX.writeFile(
      wb,
      `Finanzas_DataWave_Publicaciones_${selectedPeriod === 'ALL' ? 'Historico_2021_2026' : selectedPeriod}.xlsx`
    );
  };

  const handleDelete = async () => {
    if (!deleteItem) return;
    setDeleting(true);
    const supabase = createClient();
    await supabase.from(deleteItem.table).delete().eq('id', deleteItem.id);
    setDeleting(false);
    setDeleteItem(null);
    loadData();
  };

  return (
    <div className="page-container">
      {/* ─── BANNER HERO INSTITUCIONAL ESMERALDA UNISIMÓN ─── */}
      <div
        style={{
          background: 'linear-gradient(135deg, #04391B 0%, #09843B 48%, #0E7490 100%)',
          borderRadius: '20px',
          padding: '28px 32px',
          color: 'white',
          marginBottom: '22px',
          boxShadow: '0 14px 34px -10px rgba(6, 78, 36, 0.38)',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '24px',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        <div style={{ position: 'absolute', right: '-35px', top: '-40px', opacity: 0.09, pointerEvents: 'none' }}>
          <DollarSign size={265} />
        </div>

        <div style={{ zIndex: 1, maxWidth: '650px' }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              background: 'rgba(255,255,255,0.16)',
              backdropFilter: 'blur(8px)',
              padding: '5px 14px',
              borderRadius: '30px',
              fontSize: '11.5px',
              fontWeight: 700,
              letterSpacing: '0.5px',
              marginBottom: '12px',
              border: '1px solid rgba(255,255,255,0.26)',
            }}
          >
            <DollarSign size={14} /> BODEGA FINANCIERA DATAWAVE · CENTRO DE COSTO 340201008
          </div>
          <h1 style={{ fontSize: '29px', fontWeight: 800, margin: '0 0 8px 0', lineHeight: 1.2, letterSpacing: '-0.4px' }}>
            Gestión Financiera, Presupuesto y Compras
          </h1>
          <p style={{ fontSize: '13.5px', color: 'rgba(255,255,255,0.9)', margin: 0, lineHeight: 1.55 }}>
            Control contable mensual del Departamento de Publicaciones, rubro misional 52111901 (Libros, Revistas y Pagos APC), órdenes de compra históricas (2021–2026) y proveedores registrados.
          </p>
        </div>

        {/* Tarjeta Ordenador del Centro de Costo */}
        <div
          style={{
            zIndex: 1,
            background: 'rgba(255, 255, 255, 0.14)',
            backdropFilter: 'blur(12px)',
            border: '1px solid rgba(255, 255, 255, 0.28)',
            borderRadius: '16px',
            padding: '16px 20px',
            display: 'flex',
            alignItems: 'center',
            gap: '15px',
            minWidth: '320px',
          }}
        >
          <div
            style={{
              width: '48px',
              height: '48px',
              borderRadius: '12px',
              background: '#FFFFFF',
              color: '#09843B',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 800,
              fontSize: '17px',
              boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
              flexShrink: 0,
            }}
          >
            JN
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '2px' }}>
              <span
                style={{
                  fontSize: '10px',
                  textTransform: 'uppercase',
                  letterSpacing: '0.8px',
                  background: '#09843B',
                  color: 'white',
                  padding: '2px 8px',
                  borderRadius: '12px',
                  fontWeight: 700,
                }}
              >
                CENTRO DE COSTO 340201008
              </span>
            </div>
            <div style={{ fontSize: '14.5px', fontWeight: 700, color: '#FFFFFF' }}>
              Jorge Armando Navarro Beltrán
            </div>
            <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.86)' }}>
              Jefe del Departamento de Publicaciones
            </div>
            <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.72)', marginTop: '2px' }}>
              Fuente: DataWave ({exportedAtLabel})
            </div>
          </div>
        </div>
      </div>

      {/* ─── PESTAÑAS SEGMENTADAS + ACCIONES OPERATIVAS ─── */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '14px', marginBottom: '16px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', background: 'var(--gray-100)', padding: '4px', borderRadius: '12px', gap: '4px' }}>
          {[
            { key: 'presupuesto', label: `Ejecución 2026 (${budgetAccounts.length})`, icon: PiggyBank },
            { key: 'ordenes', label: `Órdenes Compra (${poAnalytics.uniquePoCount} OC)`, icon: Receipt },
            { key: 'conciliacion', label: 'Conciliación APC/Libros + TRM', icon: RefreshCw },
            { key: 'proveedores', label: `Proveedores (${enrichedProviders.length})`, icon: Building2 },
            { key: 'convenios', label: `Convenios (${filteredServices.length})`, icon: Briefcase },
          ].map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setActiveTab(t.key as FinTab)}
                style={{
                  padding: '8.5px 15px',
                  borderRadius: '9px',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '13px',
                  fontWeight: active ? 700 : 600,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '7px',
                  background: active ? 'white' : 'transparent',
                  color: active ? '#09843B' : 'var(--gray-600)',
                  boxShadow: active ? '0 2px 8px rgba(0,0,0,0.08)' : 'none',
                  transition: 'all 0.15s ease',
                }}
              >
                <Icon size={15} /> {t.label}
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: '6px',
              padding: '8.5px 13px', borderRadius: '10px', border: '1px solid #CBD5E1',
              background: 'white', color: '#0F172A', fontSize: '12.5px', fontWeight: 700, cursor: 'pointer',
            }}
          >
            <RefreshCw size={15} color="#09843B" /> Actualizar
          </button>

          <button
            type="button"
            onClick={handleExportConsolidatedExcel}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: '6px',
              padding: '8.5px 13px', borderRadius: '10px', border: '1px solid #CBD5E1',
              background: 'white', color: '#0F172A', fontSize: '12.5px', fontWeight: 700, cursor: 'pointer',
            }}
          >
            <Download size={15} color="#059669" /> Exportar Excel
          </button>

          {canEdit && (
            <label
              style={{
                cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px',
                padding: '9px 15px', borderRadius: '10px', background: '#09843B', color: 'white',
                fontSize: '13px', fontWeight: 700, boxShadow: '0 4px 12px rgba(9,132,59,0.22)',
              }}
            >
              <Upload size={15} /> {importingDw ? 'Sincronizando...' : 'Importar DataWave (.xlsx)'}
              <input
                type="file"
                accept=".xlsx,.xls"
                multiple
                style={{ display: 'none' }}
                disabled={importingDw}
                onChange={(e) => {
                  handleImportDatawaveExcel(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>
          )}
        </div>
      </div>

      <div>
        {toast && (
          <div
            style={{
              marginBottom: '16px',
              padding: '12px 16px',
              borderRadius: '12px',
              background: toast.startsWith('✅') ? '#ECFDF5' : '#FFFBEB',
              border: `1px solid ${toast.startsWith('✅') ? '#A7F3D0' : '#FDE68A'}`,
              color: toast.startsWith('✅') ? '#065F46' : '#92400E',
              fontSize: '13px',
              fontWeight: 700,
            }}
          >
            {toast}
          </div>
        )}

        {/* Píldoras de Vigencia Homologadas */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '7px', flexWrap: 'wrap', marginBottom: '18px' }}>
          <button
            type="button"
            onClick={() => setSelectedPeriod('ALL')}
            style={{
              padding: '6px 13px',
              borderRadius: '999px',
              cursor: 'pointer',
              border: selectedPeriod === 'ALL' ? '1.5px solid #09843B' : '1px solid #CBD5E1',
              background: selectedPeriod === 'ALL' ? '#ECFDF5' : 'white',
              color: selectedPeriod === 'ALL' ? '#065F46' : '#475569',
              fontWeight: selectedPeriod === 'ALL' ? 800 : 600,
              fontSize: '12px',
            }}
          >
            Histórico Completo 2021–2026 (200 OC)
          </button>
          {availableYears.map((yr) => {
            const active = selectedPeriod === String(yr);
            return (
              <button
                key={yr}
                type="button"
                onClick={() => setSelectedPeriod(String(yr))}
                style={{
                  padding: '6px 13px',
                  borderRadius: '999px',
                  cursor: 'pointer',
                  border: active ? '1.5px solid #09843B' : '1px solid #CBD5E1',
                  background: active ? '#ECFDF5' : 'white',
                  color: active ? '#065F46' : '#475569',
                  fontWeight: active ? 800 : 600,
                  fontSize: '12px',
                }}
              >
                {yr === 2026 ? '2026 (Vigente)' : yr}
              </button>
            );
          })}
        </div>

        {/* ─── FRANJA EJECUTIVA DE 6 KPIs FINANCIEROS DATAWAVE (REACTIVOS AL AÑO SELECCIONADO) ─── */}
        <div
          style={{
            background: 'white',
            borderRadius: '18px',
            border: '1px solid var(--gray-200)',
            padding: '20px 24px',
            marginBottom: '20px',
            boxShadow: '0 4px 20px rgba(0,0,0,0.035)',
          }}
        >
          {(selectedPeriod === '2026' || selectedPeriod === 'ALL') && !hasPoSubFilters && activeTab !== 'ordenes' ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: '13px' }}>
              <div style={{ padding: '14px 15px', background: '#F8FAFC', borderRadius: '12px', borderLeft: '4px solid #0F172A' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                  Ppto. Aprobado 2026
                </div>
                <div style={{ fontSize: '23px', fontWeight: 900, color: '#0F172A', marginTop: '4px', lineHeight: 1.1 }}>
                  {formatCompactCOP(budgetKpis.totalApproved)}
                </div>
                <div style={{ fontSize: '11px', color: '#475569', marginTop: '5px', fontWeight: 600 }}>
                  {formatCOP(budgetKpis.totalApproved)}
                </div>
              </div>

              <div style={{ padding: '14px 15px', background: '#F0FDF4', borderRadius: '12px', borderLeft: '4px solid #09843B' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#166534', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                  Ejecutado Contable 2026
                </div>
                <div style={{ fontSize: '23px', fontWeight: 900, color: '#09843B', marginTop: '4px', lineHeight: 1.1 }}>
                  {formatCompactCOP(budgetKpis.totalExecuted)}
                </div>
                <div style={{ fontSize: '11px', color: '#166534', marginTop: '5px', fontWeight: 700 }}>
                  {budgetKpis.pct}% ejecutado (Ene–Nov)
                </div>
              </div>

              <div style={{ padding: '14px 15px', background: '#FFFBEB', borderRadius: '12px', borderLeft: '4px solid #D97706' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#92400E', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                  Saldo por Ejecutar 2026
                </div>
                <div style={{ fontSize: '23px', fontWeight: 900, color: '#B45309', marginTop: '4px', lineHeight: 1.1 }}>
                  {formatCompactCOP(budgetKpis.remaining)}
                </div>
                <div style={{ fontSize: '11px', color: '#92400E', marginTop: '5px', fontWeight: 600 }}>
                  Disponibilidad vigencia 2026
                </div>
              </div>

              <div style={{ padding: '14px 15px', background: '#ECFEFF', borderRadius: '12px', borderLeft: '4px solid #0891B2' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#0E7490', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                  Rubro 52111901 Public.
                </div>
                <div style={{ fontSize: '23px', fontWeight: 900, color: '#0E7490', marginTop: '4px', lineHeight: 1.1 }}>
                  {formatCompactCOP(budgetKpis.pubExecuted)}
                </div>
                <div style={{ fontSize: '11px', color: '#155E75', marginTop: '5px', fontWeight: 600 }}>
                  {budgetKpis.pubPct}% de {formatCompactCOP(budgetKpis.pubApproved)}
                </div>
              </div>

              <div style={{ padding: '14px 15px', background: '#EEF2FF', borderRadius: '12px', borderLeft: '4px solid #4F46E5' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#3730A3', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                  Órdenes ({selectedPeriod === 'ALL' ? '2021–26' : selectedPeriod})
                </div>
                <div style={{ fontSize: '23px', fontWeight: 900, color: '#4338CA', marginTop: '4px', lineHeight: 1.1 }}>
                  {poAnalytics.uniquePoCount} OC
                </div>
                <div style={{ fontSize: '11px', color: '#4338CA', marginTop: '5px', fontWeight: 600 }}>
                  {formatCompactCOP(poAnalytics.totalAmount)} ({poAnalytics.linesCount} líneas)
                </div>
              </div>

              <div style={{ padding: '14px 15px', background: '#FFF7ED', borderRadius: '12px', borderLeft: '4px solid #EA580C' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#9A3412', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                  Compromisos Tránsito
                </div>
                <div style={{ fontSize: '23px', fontWeight: 900, color: '#C2410C', marginTop: '4px', lineHeight: 1.1 }}>
                  {formatCompactCOP(poAnalytics.transitAmount)}
                </div>
                <div style={{ fontSize: '11px', color: '#9A3412', marginTop: '5px', fontWeight: 600 }}>
                  {poAnalytics.transitLinesCount} ítems por facturar
                </div>
              </div>
            </div>
          ) : (
            (() => {
              const uniqueProvidersCount = new Set(filteredOrders.map((p) => p.provider)).size;
              const periodLabel = selectedPeriod === 'ALL' ? '2021–26' : selectedPeriod;
              const topCat = poAnalytics.byCategory[0];
              const closedPct = poAnalytics.totalAmount > 0
                ? Math.round((poAnalytics.closedAmount / poAnalytics.totalAmount) * 100)
                : 0;
              const avgPerPo = poAnalytics.uniquePoCount > 0
                ? Math.round(poAnalytics.totalAmount / poAnalytics.uniquePoCount)
                : 0;
              return (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: '13px' }}>
                  <div style={{ padding: '14px 15px', background: '#F8FAFC', borderRadius: '12px', borderLeft: '4px solid #0F172A' }}>
                    <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                      Contratado ({periodLabel})
                    </div>
                    <div style={{ fontSize: '23px', fontWeight: 900, color: '#0F172A', marginTop: '4px', lineHeight: 1.1 }}>
                      {formatCompactCOP(poAnalytics.totalAmount)}
                    </div>
                    <div style={{ fontSize: '11px', color: '#475569', marginTop: '5px', fontWeight: 600 }}>
                      {formatCOP(poAnalytics.totalAmount)}
                    </div>
                  </div>

                  <div style={{ padding: '14px 15px', background: '#F0FDF4', borderRadius: '12px', borderLeft: '4px solid #09843B' }}>
                    <div style={{ fontSize: '11px', fontWeight: 700, color: '#166534', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                      Ejecutado Cerrado ({periodLabel})
                    </div>
                    <div style={{ fontSize: '23px', fontWeight: 900, color: '#09843B', marginTop: '4px', lineHeight: 1.1 }}>
                      {formatCompactCOP(poAnalytics.closedAmount)}
                    </div>
                    <div style={{ fontSize: '11px', color: '#166534', marginTop: '5px', fontWeight: 700 }}>
                      {closedPct}% facturado y liquidado
                    </div>
                  </div>

                  <div style={{ padding: '14px 15px', background: '#EEF2FF', borderRadius: '12px', borderLeft: '4px solid #4F46E5' }}>
                    <div style={{ fontSize: '11px', fontWeight: 700, color: '#3730A3', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                      Órdenes Emitidas ({periodLabel})
                    </div>
                    <div style={{ fontSize: '23px', fontWeight: 900, color: '#4338CA', marginTop: '4px', lineHeight: 1.1 }}>
                      {poAnalytics.uniquePoCount} OC
                    </div>
                    <div style={{ fontSize: '11px', color: '#4338CA', marginTop: '5px', fontWeight: 600 }}>
                      Prom. {formatCompactCOP(avgPerPo)} / OC ({poAnalytics.linesCount} ítems)
                    </div>
                  </div>

                  <div style={{ padding: '14px 15px', background: '#ECFEFF', borderRadius: '12px', borderLeft: '4px solid #0891B2' }}>
                    <div style={{ fontSize: '11px', fontWeight: 700, color: '#0E7490', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                      Principal Rubro ({periodLabel})
                    </div>
                    <div style={{ fontSize: '23px', fontWeight: 900, color: '#0E7490', marginTop: '4px', lineHeight: 1.1 }}>
                      {topCat ? formatCompactCOP(topCat.value) : '$0'}
                    </div>
                    <div style={{ fontSize: '11px', color: '#155E75', marginTop: '5px', fontWeight: 600 }}>
                      {topCat ? `${topCat.name} (${topCat.count} ítems)` : 'Sin órdenes registradas'}
                    </div>
                  </div>

                  <div style={{ padding: '14px 15px', background: '#FFFBEB', borderRadius: '12px', borderLeft: '4px solid #D97706' }}>
                    <div style={{ fontSize: '11px', fontWeight: 700, color: '#92400E', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                      Proveedores ({periodLabel})
                    </div>
                    <div style={{ fontSize: '23px', fontWeight: 900, color: '#B45309', marginTop: '4px', lineHeight: 1.1 }}>
                      {uniqueProvidersCount}
                    </div>
                    <div style={{ fontSize: '11px', color: '#92400E', marginTop: '5px', fontWeight: 600 }}>
                      Contratistas editoriales ({periodLabel})
                    </div>
                  </div>

                  <div style={{ padding: '14px 15px', background: '#FFF7ED', borderRadius: '12px', borderLeft: '4px solid #EA580C' }}>
                    <div style={{ fontSize: '11px', fontWeight: 700, color: '#9A3412', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                      Compromisos Tránsito ({periodLabel})
                    </div>
                    <div style={{ fontSize: '23px', fontWeight: 900, color: '#C2410C', marginTop: '4px', lineHeight: 1.1 }}>
                      {formatCompactCOP(poAnalytics.transitAmount)}
                    </div>
                    <div style={{ fontSize: '11px', color: '#9A3412', marginTop: '5px', fontWeight: 600 }}>
                      {poAnalytics.transitLinesCount} ítems pendientes de factura
                    </div>
                  </div>
                </div>
              );
            })()
          )}
        </div>

        {/* ==================================================================== */}
        {/* TAB 1: EJECUCIÓN PRESUPUESTAL OFICIAL DATAWAVE 2026                  */}
        {/* ==================================================================== */}
        {activeTab === 'presupuesto' && (
          <div style={{ display: 'grid', gap: '20px' }}>
            {/* Sub-filter by Budget Macro-Group */}
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {[
                { id: 'ALL', label: `🏛️ Todo el Centro de Costo (${formatCompactCOP(budgetKpis.funcApproved + budgetKpis.persApproved)})` },
                { id: 'GASTOS DE FUNCIONAMIENTO', label: `📚 Gastos de Funcionamiento y Publicaciones (${formatCompactCOP(budgetKpis.funcApproved)})` },
                { id: 'GASTOS DE PERSONAL', label: `👥 Gastos de Personal (${formatCompactCOP(budgetKpis.persApproved)})` },
              ].map((g) => {
                const active = budgetGroupFilter === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setBudgetGroupFilter(g.id as any)}
                    style={{
                      padding: '6.5px 14px',
                      borderRadius: '999px',
                      border: active ? '1.5px solid #09843B' : '1px solid #CBD5E1',
                      background: active ? '#ECFDF5' : 'white',
                      color: active ? '#065F46' : '#475569',
                      fontSize: '12px',
                      fontWeight: active ? 800 : 600,
                      cursor: 'pointer',
                    }}
                  >
                    {g.label}
                  </button>
                );
              })}
            </div>

            {/* Row 1 Charts: Monthly Execution 2026 + Historical Purchase Orders 2021-2026 */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(400px, 1fr))', gap: '18px' }}>
              <div className="card" style={{ padding: '20px 22px' }}>
                <h4 style={{ margin: '0 0 4px', fontSize: '15px', fontWeight: 800, color: '#0F172A' }}>
                  📈 Curva Mensual de Ejecución Contable 2026 (Enero – Noviembre)
                </h4>
                <p style={{ margin: '0 0 14px', fontSize: '12px', color: '#64748B' }}>
                  Desembolsos mensuales causados en DataWave: Rubro Publicaciones (52111901), Funcionamiento y Personal
                </p>
                <div style={{ width: '100%', height: 280 }}>
                  <ResponsiveContainer initialDimension={{ width: 520, height: 260 }} minWidth={0}>
                    <BarChart data={monthlyExecution} margin={{ top: 8, right: 16, left: 4, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                      <XAxis dataKey="month" fontSize={11.5} />
                      <YAxis tickFormatter={(v) => `$${Math.round(v / 1_000_000)}M`} fontSize={11} />
                      <Tooltip formatter={(value: any) => formatCOP(Number(value))} />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Bar dataKey="publicaciones" name="52111901 Publicaciones" stackId="a" fill="#09843B" />
                      <Bar dataKey="otrosFuncionamiento" name="Otros Funcionamiento" stackId="a" fill="#0DB5CD" />
                      <Bar dataKey="personal" name="Gastos de Personal" stackId="a" fill="#94A3B8" radius={[5, 5, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="card" style={{ padding: '20px 22px' }}>
                <h4 style={{ margin: '0 0 4px', fontSize: '15px', fontWeight: 800, color: '#0F172A' }}>
                  🏛️ Histórico de Contratación por Órdenes de Compra (2021–2026)
                </h4>
                <p style={{ margin: '0 0 14px', fontSize: '12px', color: '#64748B' }}>
                  Evolución multianual de las 200 órdenes de compra emitidas por el Departamento ($1.835,6 M acumulados)
                </p>
                <div style={{ width: '100%', height: 280 }}>
                  <ResponsiveContainer initialDimension={{ width: 520, height: 260 }} minWidth={0}>
                    <BarChart data={poAnalytics.yearlyHistory} margin={{ top: 8, right: 16, left: 4, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                      <XAxis dataKey="year" fontSize={12} />
                      <YAxis tickFormatter={(v) => `$${v}M`} fontSize={11} />
                      <Tooltip
                        formatter={(value: any, name: any) =>
                          name === 'Millones COP' ? `$${value} M COP` : `${value} órdenes`
                        }
                      />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Bar dataKey="millonesCOP" name="Millones COP" fill="#052B38" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Accounting Accounts Table */}
            <div className="card" style={{ padding: '20px 24px' }}>
              <div style={{ marginBottom: '12px' }}>
                <h3 style={{ margin: 0, fontSize: '15.5px', fontWeight: 800, color: '#0F172A' }}>
                  📋 Detalle Oficial por Cuenta Contable — Centro de Costo 340201008 (Vigencia 2026)
                </h3>
                <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#64748B' }}>
                  Haz clic en cualquier cuenta para desplegar la ejecución mes a mes (Enero a Noviembre 2026)
                </p>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Código Cuenta</th>
                      <th>Nombre de Cuenta Contable</th>
                      <th>Categorización</th>
                      <th style={{ textAlign: 'right' }}>Presupuesto Aprobado</th>
                      <th style={{ textAlign: 'right' }}>Total Ejecutado</th>
                      <th style={{ textAlign: 'right' }}>Saldo Disponible</th>
                      <th style={{ width: '170px' }}>% Ejecución</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredBudgetAccounts.map((acc) => {
                      const isOpen = expandedAccount === acc.accountId;
                      const pct = acc.executionPct ?? 0;
                      const overBudget = acc.approvedBudget > 0 && acc.executedTotal > acc.approvedBudget;
                      return (
                        <Fragment key={acc.accountId}>
                          <tr
                            style={{ cursor: 'pointer', background: isOpen ? '#F0FDF4' : undefined }}
                            onClick={() => setExpandedAccount(isOpen ? null : acc.accountId)}
                          >
                            <td style={{ fontFamily: 'monospace', fontWeight: 800, color: 'var(--primary)' }}>
                              {acc.accountId}
                            </td>
                            <td style={{ fontWeight: 700, color: '#0F172A' }}>{acc.accountName}</td>
                            <td>
                              <span
                                style={{
                                  fontSize: '11px',
                                  fontWeight: 700,
                                  padding: '3px 8px',
                                  borderRadius: '999px',
                                  background: acc.budgetGroup === 'GASTOS DE FUNCIONAMIENTO' ? '#ECFDF5' : '#F1F5F9',
                                  color: acc.budgetGroup === 'GASTOS DE FUNCIONAMIENTO' ? '#065F46' : '#475569',
                                }}
                              >
                                {acc.budgetGroup === 'GASTOS DE FUNCIONAMIENTO' ? 'Funcionamiento' : 'Personal'}
                              </span>
                            </td>
                            <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 600 }}>
                              {acc.approvedBudget > 0 ? formatCOP(acc.approvedBudget) : '—'}
                            </td>
                            <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 800, color: '#0F172A' }}>
                              {formatCOP(acc.executedTotal)}
                            </td>
                            <td
                              style={{
                                textAlign: 'right',
                                fontFamily: 'monospace',
                                fontWeight: 700,
                                color: acc.approvedBudget === 0 ? '#64748B' : overBudget ? '#DC2626' : '#059669',
                              }}
                            >
                              {acc.approvedBudget > 0 ? formatCOP(acc.remainingBalance) : 'Cargo directo'}
                            </td>
                            <td>
                              {acc.approvedBudget > 0 ? (
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                  <div style={{ flex: 1, height: '8px', background: '#E2E8F0', borderRadius: '999px', overflow: 'hidden' }}>
                                    <div
                                      style={{
                                        width: `${Math.min(100, pct)}%`,
                                        height: '100%',
                                        background: overBudget ? '#DC2626' : pct > 85 ? '#F59E0B' : '#09843B',
                                      }}
                                    />
                                  </div>
                                  <span style={{ fontSize: '12px', fontWeight: 800, minWidth: '44px', textAlign: 'right' }}>
                                    {pct}%
                                  </span>
                                </div>
                              ) : (
                                <span style={{ fontSize: '11.5px', color: '#94A3B8' }}>Sin ppto base</span>
                              )}
                            </td>
                          </tr>
                          {isOpen && (
                            <tr style={{ background: '#F8FAFC' }}>
                              <td colSpan={7} style={{ padding: '12px 16px' }}>
                                <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#334155', marginBottom: '8px' }}>
                                  Desglose mensual ejecutado en 2026 — {acc.accountId} {acc.accountName}:
                                </div>
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(105px, 1fr))', gap: '8px' }}>
                                  {MONTH_NAMES.map((mName, mIdx) => {
                                    const val = acc.executedMonthly[mIdx] || 0;
                                    return (
                                      <div
                                        key={mName}
                                        style={{
                                          padding: '6px 8px',
                                          borderRadius: '8px',
                                          background: val > 0 ? 'white' : 'transparent',
                                          border: '1px solid #E2E8F0',
                                        }}
                                      >
                                        <div style={{ fontSize: '10.5px', fontWeight: 700, color: '#64748B' }}>{mName}</div>
                                        <div style={{ fontSize: '12px', fontWeight: 800, color: val > 0 ? '#09843B' : '#CBD5E1' }}>
                                          {val > 0 ? formatCOP(val) : '$0'}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ==================================================================== */}
        {/* TAB 2: ÓRDENES DE COMPRA DATAWAVE (2021–2026)                        */}
        {/* ==================================================================== */}
        {activeTab === 'ordenes' && (
          <div style={{ display: 'grid', gap: '20px' }}>
            {/* Top Charts for Selected Period */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: '18px' }}>
              <div className="card" style={{ padding: '20px 22px' }}>
                <h4 style={{ margin: '0 0 4px', fontSize: '15px', fontWeight: 800, color: '#0F172A' }}>
                  🎯 Inversión por Línea Editorial ({selectedPeriod === 'ALL' ? 'Histórico 2021–2026' : `Vigencia ${selectedPeriod}`})
                </h4>
                <p style={{ margin: '0 0 12px', fontSize: '12px', color: '#64748B' }}>
                  Distribución del valor contratado ({formatCOP(poAnalytics.totalAmount)}) por destino editorial
                </p>
                <div style={{ width: '100%', height: 240 }}>
                  <ResponsiveContainer initialDimension={{ width: 520, height: 260 }} minWidth={0}>
                    <PieChart>
                      <Pie
                        data={poAnalytics.byCategory}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={50}
                        outerRadius={86}
                        label={(e: any) => `$${e.millones}M`}
                      >
                        {poAnalytics.byCategory.map((_, i) => (
                          <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(v: any) => formatCOP(Number(v))} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="card" style={{ padding: '20px 22px' }}>
                <h4 style={{ margin: '0 0 4px', fontSize: '15px', fontWeight: 800, color: '#0F172A' }}>
                  🏢 Principales Proveedores Contratados ({selectedPeriod === 'ALL' ? '2021–2026' : selectedPeriod})
                </h4>
                <p style={{ margin: '0 0 12px', fontSize: '12px', color: '#64748B' }}>
                  Ranking por monto total adjudicado en órdenes de compra del periodo
                </p>
                <div style={{ width: '100%', height: 240 }}>
                  <ResponsiveContainer initialDimension={{ width: 520, height: 260 }} minWidth={0}>
                    <BarChart data={poAnalytics.topProviders} layout="vertical" margin={{ left: 16, right: 20 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
                      <XAxis type="number" tickFormatter={(v) => `$${v}M`} fontSize={11} />
                      <YAxis type="category" dataKey="provider" width={180} fontSize={11} />
                      <Tooltip formatter={(v: any) => `$${v} M COP`} />
                      <Bar dataKey="millones" name="Millones COP" fill="#09843B" radius={[0, 6, 6, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Purchase Orders Table */}
            <div className="card" style={{ padding: '20px 24px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '14px' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>
                    🧾 Registro Nominal de Órdenes de Compra ({filteredOrders.length} ítems · {formatCOP(filteredOrders.reduce((s, x) => s + x.amount, 0))})
                  </h3>
                  <p style={{ margin: '2px 0 0', fontSize: '12.5px', color: '#64748B' }}>
                    Cerradas / ejecutadas: <strong>{formatCOP(poAnalytics.closedAmount)}</strong> · Comprometidas en tránsito (Aplicadas): <strong>{formatCOP(poAnalytics.transitAmount)}</strong>
                  </p>
                </div>
              </div>

              {/* Filters */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(240px, 2fr) repeat(auto-fit, minmax(180px, 1fr))',
                  gap: '10px',
                  marginBottom: '16px',
                }}
              >
                <div className="search-bar" style={{ maxWidth: 'none' }}>
                  <Search size={16} className="search-icon" />
                  <input
                    type="text"
                    placeholder="Buscar por N° Orden (ej. 48889), proveedor, libro, revista o cuenta..."
                    value={poSearch}
                    onChange={(e) => setPoSearch(e.target.value)}
                  />
                </div>

                <select className="form-select" value={poCategoryFilter} onChange={(e) => setPoCategoryFilter(e.target.value)}>
                  <option value="all">Todas las líneas editoriales</option>
                  {uniquePoCategories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>

                <select className="form-select" value={poStateFilter} onChange={(e) => setPoStateFilter(e.target.value as any)}>
                  <option value="all">Todos los estados de orden</option>
                  <option value="cerradas">✅ Cerradas / Ejecutadas</option>
                  <option value="transito">⏳ Aplicadas / En tránsito (sin facturar)</option>
                  <option value="atipicos">
                    🟠 Montos atípicos vs. histórico ({periodScopedOrders.filter((x) => outlierMetaById.has(x.id)).length})
                  </option>
                  <option value="duplicadas">
                    🚨 Posibles OC duplicadas ({periodScopedOrders.filter((x) => duplicatePoIds.has(x.id)).length})
                  </option>
                </select>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Orden / Fecha</th>
                      <th>Proveedor / NIT</th>
                      <th>Descripción e Ítem Específico (DataWave)</th>
                      <th>Línea Editorial / Cuenta</th>
                      <th>Estado DataWave</th>
                      <th style={{ textAlign: 'right' }}>Valor (COP)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedOrders.map((po) => {
                      const isDup = duplicatePoIds.has(po.id);
                      const outlier = outlierMetaById.get(po.id);
                      const rowBg = isDup ? '#FEF2F2' : outlier ? '#FFF7ED' : undefined;
                      return (
                        <tr
                          key={po.id}
                          style={{
                            background: rowBg,
                            borderLeft: isDup ? '4px solid #DC2626' : outlier ? '4px solid #F97316' : undefined,
                          }}
                        >
                          <td style={{ whiteSpace: 'nowrap' }}>
                            <div
                              style={{
                                fontFamily: 'monospace',
                                fontWeight: 800,
                                color: isDup ? '#DC2626' : outlier ? '#C2410C' : 'var(--primary)',
                                fontSize: '13px',
                              }}
                            >
                              OC #{po.poNumber}
                            </div>
                            <div style={{ fontSize: '11.5px', color: '#64748B' }}>{po.date}</div>
                            {isDup && (
                              <span
                                style={{
                                  display: 'inline-block',
                                  marginTop: '3px',
                                  padding: '2px 7px',
                                  borderRadius: '6px',
                                  background: '#FEE2E2',
                                  color: '#991B1B',
                                  fontSize: '10px',
                                  fontWeight: 800,
                                }}
                              >
                                ⚠️ Posible OC duplicada
                              </span>
                            )}
                            {outlier && (
                              <span
                                title={`Mediana histórica de esta línea editorial: ${formatCOP(outlier.median)} · Umbral atípico: ${formatCOP(outlier.fence)}`}
                                style={{
                                  display: 'inline-block',
                                  marginTop: '3px',
                                  padding: '2px 7px',
                                  borderRadius: '6px',
                                  background: '#FFEDD5',
                                  border: '1px solid #FDBA74',
                                  color: '#C2410C',
                                  fontSize: '10px',
                                  fontWeight: 800,
                                }}
                              >
                                🟠 Monto atípico ({outlier.ratio}× mediana)
                              </span>
                            )}
                          </td>
                          <td>
                            <div style={{ fontWeight: 700, fontSize: '12.5px', color: '#0F172A' }}>{po.provider}</div>
                            <div style={{ fontSize: '11px', color: '#64748B', fontFamily: 'monospace' }}>NIT: {po.nit || '—'}</div>
                          </td>
                          <td style={{ maxWidth: '410px' }} title={po.productDetail || po.orderDescription}>
                            <div style={{ fontWeight: 700, fontSize: '12.5px', color: '#1E293B', lineHeight: 1.35 }}>
                              {po.orderDescription}
                            </div>
                            {po.productDetail && po.productDetail !== po.orderDescription ? (
                              <div style={{ fontSize: '11.5px', color: '#0369A1', marginTop: '3px', lineHeight: 1.3 }}>
                                ↳ {po.productDetail.length > 145 ? po.productDetail.slice(0, 145) + '…' : po.productDetail}
                              </div>
                            ) : (
                              <div style={{ fontSize: '11px', color: '#64748B', marginTop: '2px' }}>{po.productName}</div>
                            )}
                          </td>
                          <td>
                            <div style={{ fontSize: '12px', fontWeight: 600, color: '#0F172A' }}>{po.editorialCategory}</div>
                            <div style={{ fontSize: '11px', color: '#64748B', fontFamily: 'monospace' }}>
                              {po.accountCode ? `${po.accountCode} · ${po.accountName}` : po.accountName}
                            </div>
                          </td>
                          <td>
                            <span
                              style={{
                                display: 'inline-block',
                                padding: '3px 9px',
                                borderRadius: '999px',
                                fontSize: '11px',
                                fontWeight: 800,
                                background: po.isCommittedPending ? '#FFFBEB' : '#ECFDF5',
                                color: po.isCommittedPending ? '#B45309' : '#065F46',
                                border: `1px solid ${po.isCommittedPending ? '#FDE68A' : '#A7F3D0'}`,
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {po.isCommittedPending ? '⏳ En tránsito (Aplicada)' : '✓ Cerrada / Ejecutada'}
                            </span>
                          </td>
                          <td
                            style={{
                              textAlign: 'right',
                              fontFamily: 'monospace',
                              fontWeight: 800,
                              fontSize: '13px',
                              whiteSpace: 'nowrap',
                              color: outlier ? '#C2410C' : undefined,
                            }}
                          >
                            {formatCOP(po.amount)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {poTotalPages > 1 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '14px', fontSize: '12.5px' }}>
                  <span style={{ color: '#64748B' }}>
                    Página {poPage} de {poTotalPages}
                  </span>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button
                      type="button"
                      disabled={poPage <= 1}
                      onClick={() => setPoPage((p) => p - 1)}
                      className="btn btn-secondary btn-sm"
                    >
                      Anterior
                    </button>
                    <button
                      type="button"
                      disabled={poPage >= poTotalPages}
                      onClick={() => setPoPage((p) => p + 1)}
                      className="btn btn-secondary btn-sm"
                    >
                      Siguiente
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================================================================== */}
        {/* TAB 3: PROVEEDORES INSTITUCIONALES (SINCRONIZADOS CON DATAWAVE)      */}
        {/* ==================================================================== */}
        {activeTab === 'proveedores' && (
          <div className="card" style={{ padding: '20px 24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '16px' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>
                  🏢 Directorio Oficial de Proveedores — Publicaciones ({enrichedProviders.length})
                </h3>
                <p style={{ margin: '2px 0 0', fontSize: '12.5px', color: '#64748B' }}>
                  Proveedores nacionales e internacionales vinculados al Centro de Costo 340201008 con trazabilidad de órdenes 2021–2026
                </p>
              </div>
              <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                <div className="search-bar" style={{ minWidth: '250px' }}>
                  <Search size={15} className="search-icon" />
                  <input
                    type="text"
                    placeholder="Buscar proveedor, NIT o servicio..."
                    value={provSearch}
                    onChange={(e) => setProvSearch(e.target.value)}
                  />
                </div>
                {canEdit && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      setEditItem(null);
                      setShowProvider(true);
                    }}
                  >
                    <Plus size={14} /> Nuevo Proveedor
                  </button>
                )}
              </div>
            </div>

            <div style={{ overflowX: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Proveedor</th>
                    <th>NIT / ID Fiscal</th>
                    <th>Líneas de Servicio</th>
                    <th style={{ textAlign: 'center' }}>OC 2026</th>
                    <th style={{ textAlign: 'right' }}>Contratado 2026</th>
                    <th style={{ textAlign: 'right' }}>Histórico 2021–2026</th>
                    {canEdit && <th></th>}
                  </tr>
                </thead>
                <tbody>
                  {enrichedProviders.map((p) => (
                    <tr key={p.id}>
                      <td style={{ fontWeight: 700, color: '#0F172A' }}>{p.name}</td>
                      <td style={{ fontFamily: 'monospace', fontSize: '12px' }}>{p.nit || '—'}</td>
                      <td>
                        <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                          {(p.service_types || []).map((t: string) => (
                            <span
                              key={t}
                              style={{
                                fontSize: '10.5px',
                                padding: '2px 7px',
                                borderRadius: '999px',
                                background: '#F0FDF4',
                                border: '1px solid #BBF7D0',
                                color: '#166534',
                                fontWeight: 700,
                              }}
                            >
                              {t}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td style={{ textAlign: 'center', fontWeight: 800, color: p.unique2026 > 0 ? '#09843B' : '#94A3B8' }}>
                        {p.unique2026 || '—'}
                      </td>
                      <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 800, color: p.total2026 > 0 ? '#09843B' : '#94A3B8' }}>
                        {p.total2026 > 0 ? formatCOP(p.total2026) : '—'}
                      </td>
                      <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, color: '#334155' }}>
                        {p.totalHist > 0 ? `${formatCOP(p.totalHist)} (${p.uniqueHist} OC)` : '—'}
                      </td>
                      {canEdit && (
                        <td>
                          <div className="flex gap-1">
                            <button
                              className="btn btn-ghost btn-icon"
                              onClick={() => {
                                setEditItem(p);
                                setShowProvider(true);
                              }}
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              className="btn btn-ghost btn-icon"
                              onClick={() => setDeleteItem({ table: 'providers', id: p.id, label: p.name })}
                            >
                              <Trash2 size={14} color="var(--error)" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ==================================================================== */}
        {/* TAB 4: CONVENIOS DE COEDICIÓN Y REPORTES GREMIALES (ASCUN / ASEUC)   */}
        {/* ==================================================================== */}
        {activeTab === 'convenios' && (
          <div className="card">
            <div className="card-header">
              <div>
                <h3 style={{ margin: 0 }}>🤝 Convenios de Coedición y Liquidaciones Gremiales (ASCUN / ASEUC)</h3>
                <p style={{ margin: '3px 0 0', fontSize: '12px', color: '#64748B' }}>
                  Ediciones Unisimón opera bajo acceso abierto 100% gratuito; aquí se registran cofinanciaciones interinstitucionales y reportes puntuales de estands colectivos ASEUC.
                </p>
              </div>
              {canEdit && (
                <button
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    setEditItem(null);
                    setShowService(true);
                  }}
                >
                  <Plus size={14} /> Registrar Convenio
                </button>
              )}
            </div>
            <div className="card-body" style={{ padding: 0 }}>
              {filteredServices.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-icon">🤝</div>
                  <h3>Sin convenios o liquidaciones en este filtro</h3>
                  <p>Cambia la vigencia a Histórico 2021–2026 o registra un nuevo convenio interinstitucional.</p>
                </div>
              ) : (
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th>Entidad Aliada</th>
                      <th>Concepto / Convenio</th>
                      <th style={{ textAlign: 'right' }}>Monto</th>
                      <th>Soporte / Factura</th>
                      <th>Estado</th>
                      {canEdit && <th></th>}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredServices.map((s) => (
                      <tr key={s.id}>
                        <td style={{ fontSize: '12px', color: 'var(--gray-500)', whiteSpace: 'nowrap' }}>
                          {s.request_date || s.date || (s.created_at ? s.created_at.substring(0, 10) : '—')}
                        </td>
                        <td style={{ fontWeight: 700 }}>{s.client_name}</td>
                        <td style={{ fontSize: '12.5px', maxWidth: '400px' }}>{s.description || '—'}</td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 800, color: '#09843B' }}>
                          {formatCOP(s.amount)}
                        </td>
                        <td style={{ fontSize: '12px', color: 'var(--gray-500)' }}>{s.invoice_number || '—'}</td>
                        <td>
                          <span
                            style={{
                              fontSize: '11px',
                              fontWeight: 700,
                              padding: '3px 9px',
                              borderRadius: '999px',
                              background: STATUS_COLORS[s.status]?.bg || '#F5F5F5',
                              color: STATUS_COLORS[s.status]?.color || '#666',
                            }}
                          >
                            {s.status}
                          </span>
                        </td>
                        {canEdit && (
                          <td>
                            <div className="flex gap-1">
                              <button
                                className="btn btn-ghost btn-icon"
                                onClick={() => {
                                  setEditItem(s);
                                  setShowService(true);
                                }}
                              >
                                <Pencil size={14} />
                              </button>
                              <button
                                className="btn btn-ghost btn-icon"
                                onClick={() => setDeleteItem({ table: 'external_services', id: s.id, label: s.client_name })}
                              >
                                <Trash2 size={14} color="var(--error)" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}

        {activeTab === 'conciliacion' && (
          <FinanceReconciliationTab canEdit={canEdit} selectedYearFilter={selectedPeriod} />
        )}
      </div>

      {/* Modals */}
      <ServiceForm
        isOpen={showService}
        onClose={() => {
          setShowService(false);
          setEditItem(null);
        }}
        onSaved={loadData}
        service={editItem}
      />
      <ProviderForm
        isOpen={showProvider}
        onClose={() => {
          setShowProvider(false);
          setEditItem(null);
        }}
        onSaved={loadData}
        provider={editItem}
      />
      <ConfirmDialog
        isOpen={!!deleteItem}
        onClose={() => setDeleteItem(null)}
        onConfirm={handleDelete}
        loading={deleting}
        title="Eliminar Registro"
        message={`¿Eliminar "${deleteItem?.label}"?`}
      />
    </div>
  );
}
