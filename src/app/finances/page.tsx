'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { createClient } from '@/lib/supabase/client';
import { logExportDownload } from '@/lib/exportAuditClient';
import { downloadStyledInstitutionalWorkbook } from '@/lib/institutionalExcelStyler';
import { useAuth } from '@/contexts/AuthContext';
import { readInitialUrlParam, syncParamsToUrl } from '@/lib/useUrlSyncedState';
import {
  AlertTriangle,
  BookOpen,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileSpreadsheet,
  FilterX,
  Handshake,
  Layers,
  Pencil,
  Plus,
  RefreshCw,
  Scale,
  Trash2,
  TrendingUp,
  Upload,
  Users,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Badge,
  Button,
  EmptyState,
  METRIK_CHART_AXIS_TICK,
  METRIK_CHART_COLORS,
  METRIK_CHART_TOOLTIP_STYLE,
  MetrikErrorState,
  MetrikKpiStrip,
  MetrikLoadingState,
  MetrikNativeShareButton,
  MetrikPageHeader,
  MetrikPageShell,
  MetrikResponsiveSheet,
  MetrikScrollableTabsList,
  MetrikSectionCard,
  MetrikShareViewButton,
  Progress,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tabs,
  TabsContent,
  TabsTrigger,
  cn,
  toast,
  type MetrikBadgeTone,
  type MetrikKpiItem,
} from '@/components/ui/metrik-patterns';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';

const ServiceForm = dynamic(() => import('@/components/ServiceForm'));
const ProviderForm = dynamic(() => import('@/components/ProviderForm'));
const FinanceReconciliationTab = dynamic(
  () => import('@/components/FinanceReconciliationTab'),
  { loading: () => <MetrikLoadingState kpiCount={4} rows={5} /> },
);

type FinTab =
  | 'presupuesto'
  | 'ordenes'
  | 'conciliacion'
  | 'proveedores'
  | 'convenios';

type BudgetGroupFilter =
  | 'ALL'
  | 'GASTOS DE FUNCIONAMIENTO'
  | 'GASTOS DE PERSONAL';

type PoStateFilter =
  | 'all'
  | 'cerradas'
  | 'transito'
  | 'atipicos'
  | 'duplicadas';

const FIN_TABS: readonly FinTab[] = [
  'presupuesto',
  'ordenes',
  'conciliacion',
  'proveedores',
  'convenios',
];

const BUDGET_GROUPS: readonly BudgetGroupFilter[] = [
  'ALL',
  'GASTOS DE FUNCIONAMIENTO',
  'GASTOS DE PERSONAL',
];

const PO_STATES: readonly PoStateFilter[] = [
  'all',
  'cerradas',
  'transito',
  'atipicos',
  'duplicadas',
];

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

interface MonthlyExecutionPoint {
  monthIndex?: number;
  month: string;
  publicaciones: number;
  otrosFuncionamiento: number;
  personal: number;
  totalMes: number;
}

interface ProviderRecord {
  id: string;
  name: string;
  nit?: string | null;
  contact_name?: string | null;
  phone?: string | null;
  email?: string | null;
  service_types?: string[] | null;
  status?: string | null;
  notes?: string | null;
  created_at?: string | null;
}

interface EnrichedProviderRecord extends ProviderRecord {
  totalHist: number;
  total2026: number;
  uniqueHist: number;
  unique2026: number;
}

interface ExternalServiceRecord {
  id: string;
  service_type?: string | null;
  client_name: string;
  description?: string | null;
  amount?: number | null;
  invoice_number?: string | null;
  request_date?: string | null;
  date?: string | null;
  status?: string | null;
  notes?: string | null;
  created_at?: string | null;
}

type RechartsTooltipValue =
  | number
  | string
  | ReadonlyArray<number | string>
  | undefined;

const MONTH_NAMES = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
];

const MONTH_FULL_NAMES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const SERVICE_STATUS_META: Record<
  string,
  { label: string; tone: MetrikBadgeTone }
> = {
  cotizado: { label: 'Cotizado', tone: 'info' },
  en_proceso: { label: 'En proceso', tone: 'warning' },
  facturado: { label: 'Facturado', tone: 'primary' },
  pagado: { label: 'Pagado', tone: 'success' },
};

function toSafeNumber(v: unknown): number {
  if (typeof v === 'number') {
    return Number.isFinite(v) ? v : 0;
  }
  if (typeof v === 'string') {
    const trimmed = v.trim();
    if (!trimmed) return 0;
    const cleaned = trimmed.replace(/[^0-9,.-]/g, '');
    if (!cleaned) return 0;
    let normalized = cleaned;
    const lastComma = cleaned.lastIndexOf(',');
    const lastDot = cleaned.lastIndexOf('.');
    if (lastComma > lastDot) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else if (lastDot > lastComma && lastComma !== -1) {
      normalized = cleaned.replace(/,/g, '');
    } else if (
      lastComma === -1 &&
      (cleaned.match(/\./g) || []).length > 1
    ) {
      normalized = cleaned.replace(/\./g, '');
    }
    const n = Number(normalized);
    return Number.isFinite(n) ? n : 0;
  }
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function toNumericTooltipValue(v: RechartsTooltipValue): number {
  if (Array.isArray(v)) {
    return toSafeNumber(v[0]);
  }
  return toSafeNumber(v);
}

function classifyOrderCatClient(
  orderDesc: string,
  prodName: string,
  prodDetail: string,
  accName: string,
  provider: string,
): string {
  const itemTxt =
    `${orderDesc} ${prodName} ${prodDetail} ${provider}`.toLowerCase();
  const accTxt = `${accName}`.toLowerCase();
  if (
    itemTxt.includes('crimson') ||
    itemTxt.includes('enago') ||
    itemTxt.includes('traduccion') ||
    itemTxt.includes('traducción')
  ) {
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
  if (
    itemTxt.includes('feria') ||
    itemTxt.includes('stand') ||
    accTxt.includes('promocion') ||
    itemTxt.includes('unilibros')
  ) {
    return 'Ferias del Libro y Divulgación Editorial';
  }
  if (
    itemTxt.includes('sostenimiento') ||
    itemTxt.includes('suscripcion') ||
    itemTxt.includes('suscripción') ||
    itemTxt.includes('membresia') ||
    itemTxt.includes('afiliacion') ||
    itemTxt.includes('canva') ||
    itemTxt.includes('linking association') ||
    itemTxt.includes('doi')
  ) {
    return 'Suscripciones, Membresías y Software (ASEUC / Canva / DOI)';
  }
  if (
    itemTxt.includes('tiquete') ||
    itemTxt.includes('alojamiento') ||
    accTxt.includes('manutencion') ||
    itemTxt.includes('hotel') ||
    itemTxt.includes('turismo') ||
    itemTxt.includes('viajar') ||
    itemTxt.includes('aviatur') ||
    itemTxt.includes('transporte')
  ) {
    return 'Movilidad Académica y Viáticos Editoriales';
  }
  if (
    itemTxt.includes('libro') ||
    itemTxt.includes('guia') ||
    itemTxt.includes('guía') ||
    itemTxt.includes('cartilla') ||
    itemTxt.includes('ejemplar') ||
    itemTxt.includes('impres') ||
    itemTxt.includes('edicion') ||
    itemTxt.includes('edición') ||
    itemTxt.includes('isbn') ||
    accTxt.includes('dotacion de libros')
  ) {
    return 'Edición, Diagramación e Impresión de Libros';
  }
  return 'Dotación, Equipos y Operación Editorial';
}

export default function FinancesPage() {
  const { isReadOnly } = useAuth();
  const canEdit = !isReadOnly('finances');
  const dwInputRef = useRef<HTMLInputElement | null>(null);

  const [activeTab, setActiveTab] = useState<FinTab>(() =>
    readInitialUrlParam<FinTab>('tab', 'presupuesto', FIN_TABS),
  );
  const [selectedPeriod, setSelectedPeriod] = useState<string>(() => {
    const raw = readInitialUrlParam<string>('period', '2026');
    return raw.toLowerCase() === 'historico' || raw === 'ALL' ? 'ALL' : raw;
  });
  const [budgetGroupFilter, setBudgetGroupFilter] =
    useState<BudgetGroupFilter>(() =>
      readInitialUrlParam<BudgetGroupFilter>('group', 'ALL', BUDGET_GROUPS),
    );
  const [selectedBudgetAccount, setSelectedBudgetAccount] =
    useState<DatawaveBudgetAccount | null>(null);

  // DataWave store loaded from PostgreSQL cloud-store
  const [budgetAccounts, setBudgetAccounts] = useState<DatawaveBudgetAccount[]>(
    [],
  );
  const [monthlyExecution, setMonthlyExecution] = useState<
    MonthlyExecutionPoint[]
  >([]);
  const [purchaseOrders, setPurchaseOrders] = useState<DatawavePurchaseOrder[]>(
    [],
  );
  const [exportedAtLabel, setExportedAtLabel] = useState<string>('');

  // Supabase tables (providers + external_services)
  const [providers, setProviders] = useState<ProviderRecord[]>([]);
  const [services, setServices] = useState<ExternalServiceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [importingDw, setImportingDw] = useState(false);

  // Sub-filters for Purchase Orders
  const [poCategoryFilter, setPoCategoryFilter] = useState<string>(() =>
    readInitialUrlParam<string>('cat', 'all'),
  );
  const [poStateFilter, setPoStateFilter] = useState<PoStateFilter>(() =>
    readInitialUrlParam<PoStateFilter>('poState', 'all', PO_STATES),
  );

  useEffect(() => {
    syncParamsToUrl(
      {
        tab: activeTab,
        period: selectedPeriod === 'ALL' ? 'historico' : selectedPeriod,
        group: budgetGroupFilter,
        cat: poCategoryFilter,
        poState: poStateFilter,
      },
      {
        tab: 'presupuesto',
        period: '2026',
        group: 'ALL',
        cat: 'all',
        poState: 'all',
      },
    );
  }, [
    activeTab,
    selectedPeriod,
    budgetGroupFilter,
    poCategoryFilter,
    poStateFilter,
  ]);

  // Modals & Delete confirmation
  const [showService, setShowService] = useState(false);
  const [showProvider, setShowProvider] = useState(false);
  const [editProvider, setEditProvider] = useState<ProviderRecord | null>(null);
  const [editService, setEditService] = useState<ExternalServiceRecord | null>(
    null,
  );
  const [deleteItem, setDeleteItem] = useState<{
    table: string;
    id: string;
    label: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const formatCOP = useCallback(
    (a: number) =>
      new Intl.NumberFormat('es-CO', {
        style: 'currency',
        currency: 'COP',
        maximumFractionDigits: 0,
      }).format(a || 0),
    [],
  );

  const formatCompactCOP = useCallback(
    (a: number) => {
      if (Math.abs(a) >= 1_000_000_000) {
        return `$${(a / 1_000_000_000).toFixed(2)} mil M`;
      }
      if (Math.abs(a) >= 1_000_000) {
        return `$${(a / 1_000_000).toFixed(1)} M`;
      }
      return formatCOP(a);
    },
    [formatCOP],
  );

  const loadData = useCallback(async (showSpinner = false) => {
    if (showSpinner) {
      setLoading(true);
      setError(null);
    }
    try {
      const supabase = createClient();
      const [dwRes, pRes, sRes] = await Promise.all([
        fetch('/api/cloud-store?module=finances-datawave', {
          cache: 'no-store',
        }),
        supabase.from('providers').select('*').order('name'),
        supabase
          .from('external_services')
          .select('*')
          .order('request_date', { ascending: false }),
      ]);

      const loadErrors: string[] = [];

      if (!dwRes.ok) {
        loadErrors.push(
          `No se pudo consultar el almacén DataWave (HTTP ${dwRes.status}).`,
        );
      } else {
        const dw = await dwRes.json();
        if (
          Array.isArray(dw.budgetExecution2026) &&
          dw.budgetExecution2026.length > 0
        ) {
          setBudgetAccounts(dw.budgetExecution2026);
        }
        if (
          Array.isArray(dw.monthlyExecution2026) &&
          dw.monthlyExecution2026.length > 0
        ) {
          setMonthlyExecution(dw.monthlyExecution2026);
        }
        if (Array.isArray(dw.purchaseOrders) && dw.purchaseOrders.length > 0) {
          setPurchaseOrders(dw.purchaseOrders);
        }
        if (dw.exportedAt) {
          setExportedAtLabel(String(dw.exportedAt));
        }
      }

      if (pRes.error) {
        loadErrors.push(`Proveedores: ${pRes.error.message}`);
      } else {
        setProviders((pRes.data as ProviderRecord[] | null) || []);
      }

      if (sRes.error) {
        loadErrors.push(`Convenios: ${sRes.error.message}`);
      } else {
        setServices((sRes.data as ExternalServiceRecord[] | null) || []);
      }

      setError(loadErrors.length > 0 ? loadErrors.join(' · ') : null);
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : 'Error inesperado de red al consultar los datos financieros.';
      setError(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadData(false);
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadData]);

  /* ============================================================================
   * 1. BUDGET EXECUTION ANALYTICS (DataWave CC 340201008 — 2026)
   * ============================================================================ */
  const filteredBudgetAccounts = useMemo(() => {
    if (budgetGroupFilter === 'ALL') return budgetAccounts;
    return budgetAccounts.filter((a) => a.budgetGroup === budgetGroupFilter);
  }, [budgetAccounts, budgetGroupFilter]);

  const budgetKpis = useMemo(() => {
    const totalApproved = filteredBudgetAccounts.reduce(
      (s, a) => s + (a.approvedBudget || 0),
      0,
    );
    const totalExecuted = filteredBudgetAccounts.reduce(
      (s, a) => s + (a.executedTotal || 0),
      0,
    );
    const remaining = totalApproved - totalExecuted;
    const pct =
      totalApproved > 0
        ? Number(((totalExecuted / totalApproved) * 100).toFixed(1))
        : 0;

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

  const activeMonthsRangeLabel = useMemo(() => {
    const activeIndices: number[] = [];
    monthlyExecution.forEach((m, idx) => {
      const mIdx = typeof m.monthIndex === 'number' ? m.monthIndex : idx;
      const sum =
        (m.totalMes ?? 0) ||
        (m.publicaciones || 0) +
          (m.otrosFuncionamiento || 0) +
          (m.personal || 0);
      if (sum > 0 && mIdx >= 0 && mIdx < MONTH_FULL_NAMES.length) {
        activeIndices.push(mIdx);
      }
    });
    if (activeIndices.length === 0) return '';
    const first = Math.min(...activeIndices);
    const last = Math.max(...activeIndices);
    if (first === last) return MONTH_FULL_NAMES[first];
    return `${MONTH_FULL_NAMES[first]} – ${MONTH_FULL_NAMES[last]}`;
  }, [monthlyExecution]);

  /* ============================================================================
   * 2. PURCHASE ORDERS ANALYTICS (Historical + Per-Year)
   * ============================================================================ */
  const availableYears = useMemo(() => {
    const yrs = Array.from(new Set(purchaseOrders.map((p) => p.year))).sort(
      (a, b) => b - a,
    );
    return yrs.length > 0 ? yrs : [2026, 2025, 2024, 2023, 2022, 2021];
  }, [purchaseOrders]);

  const yearRangeLabel = useMemo(() => {
    if (availableYears.length === 0) return '2021–2026';
    const minYr = Math.min(...availableYears);
    const maxYr = Math.max(...availableYears);
    return minYr === maxYr ? `${minYr}` : `${minYr}–${maxYr}`;
  }, [availableYears]);

  const historicalPoSummary = useMemo(() => {
    const uniqueOrders = new Set(purchaseOrders.map((p) => p.poNumber)).size;
    const totalAmount = purchaseOrders.reduce(
      (s, p) => s + (p.amount || 0),
      0,
    );
    return {
      totalLines: purchaseOrders.length,
      uniqueOrders,
      totalAmount,
    };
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
      return sorted[base + 1] !== undefined
        ? sorted[base] + rest * (sorted[base + 1] - sorted[base])
        : sorted[base];
    };

    const byCat = new Map<string, DatawavePurchaseOrder[]>();
    for (const p of purchaseOrders) {
      const arr = byCat.get(p.editorialCategory) || [];
      arr.push(p);
      byCat.set(p.editorialCategory, arr);
    }

    const out = new Map<
      string,
      { ratio: string; median: number; fence: number }
    >();
    for (const [, arr] of byCat.entries()) {
      const vals = arr
        .map((x) => x.amount)
        .filter((v) => v > 0)
        .sort((a, b) => a - b);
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
    return periodScopedOrders.filter((p) => {
      if (
        poCategoryFilter !== 'all' &&
        p.editorialCategory !== poCategoryFilter
      ) {
        return false;
      }
      if (poStateFilter === 'cerradas' && p.isCommittedPending) return false;
      if (poStateFilter === 'transito' && !p.isCommittedPending) return false;
      if (poStateFilter === 'atipicos' && !outlierMetaById.has(p.id)) {
        return false;
      }
      if (poStateFilter === 'duplicadas' && !duplicatePoIds.has(p.id)) {
        return false;
      }
      return true;
    });
  }, [
    periodScopedOrders,
    poCategoryFilter,
    poStateFilter,
    duplicatePoIds,
    outlierMetaById,
  ]);

  const hasPoSubFilters = Boolean(
    poCategoryFilter !== 'all' || poStateFilter !== 'all',
  );

  const poAnalytics = useMemo(() => {
    const srcOrders = filteredOrders;
    const uniquePoSet = new Set(srcOrders.map((p) => p.poNumber));
    const totalAmount = srcOrders.reduce((s, p) => s + (p.amount || 0), 0);
    const closedOrders = srcOrders.filter((p) => !p.isCommittedPending);
    const closedAmount = closedOrders.reduce((s, p) => s + (p.amount || 0), 0);
    const transitOrders = srcOrders.filter((p) => p.isCommittedPending);
    const transitAmount = transitOrders.reduce(
      (s, p) => s + (p.amount || 0),
      0,
    );

    // Yearly historical chart scoped consistently by category/state (including outliers & duplicates)
    const yrMap = new Map<
      number,
      {
        year: string;
        valorMillones: number;
        totalCOP: number;
        ordersSet: Set<string>;
      }
    >();
    for (const p of purchaseOrders) {
      if (
        poCategoryFilter !== 'all' &&
        p.editorialCategory !== poCategoryFilter
      ) {
        continue;
      }
      if (poStateFilter === 'cerradas' && p.isCommittedPending) continue;
      if (poStateFilter === 'transito' && !p.isCommittedPending) continue;
      if (poStateFilter === 'atipicos' && !outlierMetaById.has(p.id)) continue;
      if (poStateFilter === 'duplicadas' && !duplicatePoIds.has(p.id)) continue;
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
    const catMap = new Map<
      string,
      { name: string; value: number; count: number }
    >();
    for (const p of srcOrders) {
      const c = p.editorialCategory || 'Otro';
      const row = catMap.get(c) || { name: c, value: 0, count: 0 };
      row.value += p.amount || 0;
      row.count += 1;
      catMap.set(c, row);
    }
    const byCategory = Array.from(catMap.values())
      .map((c) => ({
        ...c,
        millones: Math.round((c.value / 1_000_000) * 10) / 10,
      }))
      .sort((a, b) => b.value - a.value);

    // Top providers for selected & filtered orders
    const prvMap = new Map<
      string,
      { provider: string; totalCOP: number; ordersSet: Set<string> }
    >();
    for (const p of srcOrders) {
      const row = prvMap.get(p.provider) || {
        provider: p.provider,
        totalCOP: 0,
        ordersSet: new Set<string>(),
      };
      row.totalCOP += p.amount || 0;
      row.ordersSet.add(p.poNumber);
      prvMap.set(p.provider, row);
    }
    const topProviders = Array.from(prvMap.values())
      .map((x) => ({
        provider:
          x.provider.length > 28 ? x.provider.slice(0, 26) + '…' : x.provider,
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
      closedLinesCount: closedOrders.length,
      closedUniquePoCount: new Set(closedOrders.map((p) => p.poNumber)).size,
      closedAmount,
      transitLinesCount: transitOrders.length,
      transitUniquePoCount: new Set(transitOrders.map((p) => p.poNumber)).size,
      transitAmount,
      yearlyHistory,
      byCategory,
      topProviders,
    };
  }, [
    filteredOrders,
    purchaseOrders,
    poCategoryFilter,
    poStateFilter,
    outlierMetaById,
    duplicatePoIds,
  ]);

  const auditCountsInPeriod = useMemo(() => {
    let outliers = 0;
    let duplicates = 0;
    const flaggedSet = new Set<string>();
    for (const p of periodScopedOrders) {
      if (outlierMetaById.has(p.id)) {
        outliers += 1;
        flaggedSet.add(p.id);
      }
      if (duplicatePoIds.has(p.id)) {
        duplicates += 1;
        flaggedSet.add(p.id);
      }
    }
    return {
      outliers,
      duplicates,
      totalFlagged: flaggedSet.size,
    };
  }, [periodScopedOrders, outlierMetaById, duplicatePoIds]);

  const uniquePoCategories = useMemo(
    () =>
      Array.from(
        new Set(purchaseOrders.map((p) => p.editorialCategory)),
      ).sort(),
    [purchaseOrders],
  );

  // Enrich Supabase providers with live PO totals
  const enrichedProviders = useMemo<EnrichedProviderRecord[]>(() => {
    return providers
      .map((p) => {
        const matchingPos = purchaseOrders.filter(
          (o) =>
            (p.nit &&
              o.nit &&
              String(p.nit).trim() === String(o.nit).trim()) ||
            o.provider.toUpperCase().trim() ===
              String(p.name || '').toUpperCase().trim(),
        );
        const totalHist = matchingPos.reduce((s, o) => s + o.amount, 0);
        const total2026 = matchingPos
          .filter((o) => o.year === 2026)
          .reduce((s, o) => s + o.amount, 0);
        const uniqueHist = new Set(matchingPos.map((o) => o.poNumber)).size;
        const unique2026 = new Set(
          matchingPos.filter((o) => o.year === 2026).map((o) => o.poNumber),
        ).size;
        return {
          ...p,
          totalHist,
          total2026,
          uniqueHist,
          unique2026,
        };
      })
      .sort((a, b) => b.total2026 - a.total2026 || b.totalHist - a.totalHist);
  }, [providers, purchaseOrders]);

  const filteredServices = useMemo(() => {
    if (selectedPeriod === 'ALL') return services;
    return services.filter((s) => {
      const d = s.request_date || s.date || s.created_at || '';
      return String(d).startsWith(selectedPeriod);
    });
  }, [services, selectedPeriod]);

  /* ============================================================================
   * DATATABLE COLUMN DEFINITIONS (MOBILE STACKABLE + SORTABLE)
   * ============================================================================ */
  const budgetColumns = useMemo<ColumnDef<DatawaveBudgetAccount>[]>(
    () => [
      {
        id: 'cuenta',
        header: 'Código',
        accessorFn: (a) => `${a.accountId} ${a.accountName} ${a.budgetGroup}`,
        cell: ({ row }) => {
          const a = row.original;
          return (
            <button
              type="button"
              aria-label={`Ver desglose mensual de la cuenta ${a.accountId} ${a.accountName}`}
              onClick={() => setSelectedBudgetAccount(a)}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-muted/50 px-2 py-1 font-mono text-xs font-semibold tabular-nums text-primary hover:border-primary/40 hover:bg-primary-soft/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors duration-fast sm:whitespace-nowrap"
            >
              <Calendar className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{a.accountId}</span>
              <span className="text-[10px] font-sans font-medium text-fg-muted">
                12m
              </span>
            </button>
          );
        },
      },
      {
        id: 'rubro',
        header: 'Cuenta Contable',
        accessorFn: (a) => a.accountName,
        cell: ({ row }) => {
          const a = row.original;
          return (
            <button
              type="button"
              onClick={() => setSelectedBudgetAccount(a)}
              className="min-w-0 text-right sm:text-left font-medium text-fg hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm transition-colors duration-fast break-words"
            >
              {a.accountName}
            </button>
          );
        },
      },
      {
        id: 'categoria',
        header: 'Categoría',
        accessorFn: (a) => a.budgetGroup,
        cell: ({ row }) => {
          const a = row.original;
          return (
            <Badge
              size="sm"
              tone={
                a.budgetGroup === 'GASTOS DE FUNCIONAMIENTO'
                  ? 'primary'
                  : 'neutral'
              }
            >
              {a.budgetGroup === 'GASTOS DE FUNCIONAMIENTO'
                ? 'Funcionamiento'
                : 'Personal'}
            </Badge>
          );
        },
      },
      {
        id: 'aprobado',
        header: 'Aprobado',
        accessorFn: (a) => a.approvedBudget,
        cell: ({ row }) => {
          const a = row.original;
          return (
            <div className="text-right font-mono text-xs tabular-nums text-fg-muted sm:whitespace-nowrap">
              {a.approvedBudget > 0 ? formatCOP(a.approvedBudget) : '—'}
            </div>
          );
        },
      },
      {
        id: 'ejecutado',
        header: 'Ejecutado',
        accessorFn: (a) => a.executedTotal,
        cell: ({ row }) => {
          const a = row.original;
          return (
            <div className="text-right font-mono text-xs font-semibold tabular-nums text-fg sm:whitespace-nowrap">
              {formatCOP(a.executedTotal)}
            </div>
          );
        },
      },
      {
        id: 'saldo',
        header: 'Saldo',
        accessorFn: (a) => a.remainingBalance,
        cell: ({ row }) => {
          const a = row.original;
          const overBudget =
            a.approvedBudget > 0 && a.executedTotal > a.approvedBudget;
          return (
            <div
              className={cn(
                'text-right font-mono text-xs font-semibold tabular-nums sm:whitespace-nowrap',
                a.approvedBudget === 0
                  ? 'text-fg-subtle'
                  : overBudget
                    ? 'text-danger'
                    : 'text-success',
              )}
            >
              {a.approvedBudget > 0
                ? formatCOP(a.remainingBalance)
                : 'Cargo directo'}
            </div>
          );
        },
      },
      {
        id: 'avance',
        header: '% Ejecución',
        accessorFn: (a) => a.executionPct ?? -1,
        cell: ({ row }) => {
          const a = row.original;
          const pct = a.executionPct ?? 0;
          if (a.approvedBudget <= 0) {
            return (
              <div className="text-right text-xs text-fg-subtle sm:whitespace-nowrap">
                Sin ppto. base
              </div>
            );
          }
          return (
            <div className="flex items-center justify-end gap-2 w-28 sm:w-auto sm:min-w-[140px]">
              <Progress
                value={Math.min(100, Math.max(0, pct))}
                tone={pct > 95 ? 'danger' : pct > 80 ? 'warning' : 'primary'}
                aria-label={`Avance cuenta ${a.accountId}: ${pct}%`}
                className="w-16 sm:flex-1"
              />
              <span className="font-mono text-xs font-semibold tabular-nums text-fg w-10 text-right">
                {pct}%
              </span>
            </div>
          );
        },
      },
    ],
    [formatCOP],
  );

  const poColumns = useMemo<ColumnDef<DatawavePurchaseOrder>[]>(
    () => [
      {
        id: 'orden',
        header: 'Orden / Fecha',
        accessorFn: (po) =>
          `${po.poNumber} ${po.date} ${po.provider} ${po.nit || ''} ${po.orderDescription} ${po.productDetail || ''} ${po.productName || ''} ${po.accountCode || ''} ${po.accountName} ${po.editorialCategory}`,
        cell: ({ row }) => {
          const po = row.original;
          const isDup = duplicatePoIds.has(po.id);
          const outlier = outlierMetaById.get(po.id);
          return (
            <div className="min-w-0 flex flex-col items-end sm:items-start gap-0.5 sm:whitespace-nowrap">
              <div
                className={cn(
                  'font-mono text-xs font-semibold tabular-nums',
                  isDup
                    ? 'text-danger'
                    : outlier
                      ? 'text-fg'
                      : 'text-primary',
                )}
              >
                OC {po.poNumber}
              </div>
              <div className="font-mono text-[11px] tabular-nums text-fg-muted">
                {po.date}
              </div>
              {(isDup || outlier) && (
                <div className="mt-1 flex flex-wrap justify-end sm:justify-start gap-1">
                  {isDup && (
                    <Badge size="sm" tone="danger">
                      <Copy className="size-3 mr-1" aria-hidden="true" />
                      Posible duplicada
                    </Badge>
                  )}
                  {outlier && (
                    <Badge
                      size="sm"
                      tone="warning"
                      className="tabular-nums"
                      title={`Mediana histórica de esta línea editorial: ${formatCOP(outlier.median)} · Umbral Tukey: ${formatCOP(outlier.fence)}`}
                    >
                      <AlertTriangle
                        className="size-3 mr-1"
                        aria-hidden="true"
                      />
                      Atípico ({outlier.ratio}× mediana)
                    </Badge>
                  )}
                </div>
              )}
            </div>
          );
        },
      },
      {
        id: 'proveedor',
        header: 'Proveedor / NIT',
        accessorFn: (po) => po.provider,
        cell: ({ row }) => {
          const po = row.original;
          return (
            <div className="min-w-0 text-right sm:text-left">
              <div className="text-xs font-semibold text-fg break-words">
                {po.provider}
              </div>
              <div className="font-mono text-[11px] tabular-nums text-fg-muted mt-0.5">
                NIT: {po.nit || '—'}
              </div>
            </div>
          );
        },
      },
      {
        id: 'descripcion',
        header: 'Descripción DataWave',
        accessorFn: (po) => po.productDetail || po.orderDescription,
        cell: ({ row }) => {
          const po = row.original;
          return (
            <div
              className="min-w-0 max-w-sm text-left sm:text-left"
              title={po.productDetail || po.orderDescription}
            >
              <div className="text-xs font-medium text-fg leading-snug break-words">
                {po.orderDescription}
              </div>
              {po.productDetail &&
              po.productDetail !== po.orderDescription ? (
                <div className="text-[11px] text-info mt-1 leading-snug break-words">
                  {po.productDetail.length > 145
                    ? `${po.productDetail.slice(0, 145)}…`
                    : po.productDetail}
                </div>
              ) : (
                <div className="text-[11px] text-fg-muted mt-0.5 break-words">
                  {po.productName}
                </div>
              )}
            </div>
          );
        },
      },
      {
        id: 'linea',
        header: 'Línea / Cuenta',
        accessorFn: (po) => po.editorialCategory,
        cell: ({ row }) => {
          const po = row.original;
          return (
            <div className="min-w-0 text-right sm:text-left">
              <div className="text-xs font-medium text-fg break-words">
                {po.editorialCategory}
              </div>
              <div className="font-mono text-[11px] tabular-nums text-fg-muted mt-0.5 break-words">
                {po.accountCode
                  ? `${po.accountCode} · ${po.accountName}`
                  : po.accountName}
              </div>
            </div>
          );
        },
      },
      {
        id: 'estado',
        header: 'Estado',
        accessorFn: (po) =>
          po.isCommittedPending ? 'En tránsito' : 'Cerrada',
        cell: ({ row }) => {
          const po = row.original;
          return (
            <div className="sm:whitespace-nowrap">
              <Badge
                size="sm"
                tone={po.isCommittedPending ? 'warning' : 'success'}
                dot
              >
                {po.isCommittedPending
                  ? 'En tránsito (Aplicada)'
                  : 'Cerrada / Ejecutada'}
              </Badge>
            </div>
          );
        },
      },
      {
        id: 'valor',
        header: 'Valor (COP)',
        accessorFn: (po) => po.amount,
        cell: ({ row }) => {
          const po = row.original;
          const isDup = duplicatePoIds.has(po.id);
          return (
            <div
              className={cn(
                'text-right font-mono text-xs font-semibold tabular-nums sm:whitespace-nowrap',
                isDup ? 'text-danger' : 'text-fg',
              )}
            >
              {formatCOP(po.amount)}
            </div>
          );
        },
      },
    ],
    [duplicatePoIds, outlierMetaById, formatCOP],
  );

  const providerColumns = useMemo<ColumnDef<EnrichedProviderRecord>[]>(() => {
    const cols: ColumnDef<EnrichedProviderRecord>[] = [
      {
        id: 'proveedor',
        header: 'Proveedor',
        accessorFn: (p) =>
          `${p.name} ${p.nit || ''} ${(p.service_types || []).join(' ')}`,
        cell: ({ row }) => (
          <div className="min-w-0 text-right sm:text-left font-medium text-fg break-words">
            {row.original.name}
          </div>
        ),
      },
      {
        id: 'nit',
        header: 'NIT / ID Fiscal',
        accessorFn: (p) => p.nit || '',
        cell: ({ row }) => (
          <div className="font-mono text-xs tabular-nums text-fg-muted sm:whitespace-nowrap">
            {row.original.nit || '—'}
          </div>
        ),
      },
      {
        id: 'especialidad',
        header: 'Especialidad',
        accessorFn: (p) => (p.service_types || []).join(', '),
        cell: ({ row }) => {
          const types = row.original.service_types || [];
          if (types.length === 0) {
            return <span className="text-xs text-fg-subtle">—</span>;
          }
          return (
            <div className="min-w-0 flex flex-wrap justify-end sm:justify-start gap-1.5">
              {types.map((t) => (
                <Badge key={t} size="sm" tone="neutral">
                  {t}
                </Badge>
              ))}
            </div>
          );
        },
      },
      {
        id: 'oc_2026',
        header: 'OC 2026',
        accessorFn: (p) => p.unique2026,
        cell: ({ row }) => {
          const p = row.original;
          return (
            <div
              className={cn(
                'text-right font-mono text-xs font-semibold tabular-nums sm:whitespace-nowrap',
                p.unique2026 > 0 ? 'text-primary' : 'text-fg-subtle',
              )}
            >
              {p.unique2026 || '—'}
            </div>
          );
        },
      },
      {
        id: 'contratado_2026',
        header: 'Contratado 2026',
        accessorFn: (p) => p.total2026,
        cell: ({ row }) => {
          const p = row.original;
          return (
            <div
              className={cn(
                'text-right font-mono text-xs font-semibold tabular-nums sm:whitespace-nowrap',
                p.total2026 > 0 ? 'text-primary' : 'text-fg-subtle',
              )}
            >
              {p.total2026 > 0 ? formatCOP(p.total2026) : '—'}
            </div>
          );
        },
      },
      {
        id: 'historico',
        header: 'Histórico',
        accessorFn: (p) => p.totalHist,
        cell: ({ row }) => {
          const p = row.original;
          return (
            <div className="text-right font-mono text-xs tabular-nums text-fg sm:whitespace-nowrap">
              {p.totalHist > 0
                ? `${formatCOP(p.totalHist)} (${p.uniqueHist} OC)`
                : '—'}
            </div>
          );
        },
      },
    ];

    if (canEdit) {
      cols.push({
        id: 'acciones',
        header: 'Acciones',
        enableSorting: false,
        cell: ({ row }) => {
          const p = row.original;
          return (
            <div className="inline-flex items-center justify-end gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Editar proveedor ${p.name}`}
                onClick={() => {
                  setEditProvider(p);
                  setShowProvider(true);
                }}
              >
                <Pencil className="size-4" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Eliminar proveedor ${p.name}`}
                className="text-danger hover:text-danger hover:bg-danger-soft/50"
                onClick={() =>
                  setDeleteItem({
                    table: 'providers',
                    id: p.id,
                    label: p.name,
                  })
                }
              >
                <Trash2 className="size-4" aria-hidden="true" />
              </Button>
            </div>
          );
        },
      });
    }

    return cols;
  }, [formatCOP, canEdit]);

  const serviceColumns = useMemo<ColumnDef<ExternalServiceRecord>[]>(() => {
    const cols: ColumnDef<ExternalServiceRecord>[] = [
      {
        id: 'fecha',
        header: 'Fecha',
        accessorFn: (s) =>
          s.request_date ||
          s.date ||
          (s.created_at ? String(s.created_at).substring(0, 10) : ''),
        cell: ({ row }) => {
          const s = row.original;
          const dateText =
            s.request_date ||
            s.date ||
            (s.created_at ? String(s.created_at).substring(0, 10) : '—');
          return (
            <div className="font-mono text-xs tabular-nums text-fg-muted sm:whitespace-nowrap">
              {dateText}
            </div>
          );
        },
      },
      {
        id: 'entidad',
        header: 'Entidad Aliada',
        accessorFn: (s) =>
          `${s.client_name} ${s.description || ''} ${s.invoice_number || ''}`,
        cell: ({ row }) => (
          <div className="min-w-0 text-right sm:text-left font-medium text-fg break-words">
            {row.original.client_name}
          </div>
        ),
      },
      {
        id: 'concepto',
        header: 'Concepto / Convenio',
        accessorFn: (s) => s.description || '',
        cell: ({ row }) => (
          <div className="min-w-0 max-w-md text-right sm:text-left text-xs text-fg-muted break-words">
            {row.original.description || '—'}
          </div>
        ),
      },
      {
        id: 'monto',
        header: 'Monto',
        accessorFn: (s) => s.amount ?? 0,
        cell: ({ row }) => (
          <div className="text-right font-mono text-xs font-semibold tabular-nums text-fg sm:whitespace-nowrap">
            {formatCOP(row.original.amount ?? 0)}
          </div>
        ),
      },
      {
        id: 'soporte',
        header: 'Soporte / Factura',
        accessorFn: (s) => s.invoice_number || '',
        cell: ({ row }) => (
          <div className="font-mono text-xs tabular-nums text-fg-muted sm:whitespace-nowrap">
            {row.original.invoice_number || '—'}
          </div>
        ),
      },
      {
        id: 'estado',
        header: 'Estado',
        accessorFn: (s) => s.status || '',
        cell: ({ row }) => {
          const s = row.original;
          const statusKey = s.status || '';
          const statusMeta = SERVICE_STATUS_META[statusKey] ?? {
            label: String(s.status || 'Sin estado'),
            tone: 'neutral' as MetrikBadgeTone,
          };
          return (
            <div className="sm:whitespace-nowrap">
              <Badge size="sm" tone={statusMeta.tone} dot>
                {statusMeta.label}
              </Badge>
            </div>
          );
        },
      },
    ];

    if (canEdit) {
      cols.push({
        id: 'acciones',
        header: 'Acciones',
        enableSorting: false,
        cell: ({ row }) => {
          const s = row.original;
          return (
            <div className="inline-flex items-center justify-end gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Editar convenio con ${s.client_name}`}
                onClick={() => {
                  setEditService(s);
                  setShowService(true);
                }}
              >
                <Pencil className="size-4" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Eliminar convenio con ${s.client_name}`}
                className="text-danger hover:text-danger hover:bg-danger-soft/50"
                onClick={() =>
                  setDeleteItem({
                    table: 'external_services',
                    id: s.id,
                    label: s.client_name,
                  })
                }
              >
                <Trash2 className="size-4" aria-hidden="true" />
              </Button>
            </div>
          );
        },
      });
    }

    return cols;
  }, [formatCOP, canEdit]);

  /* ============================================================================
   * KPI STRIPS BY CONTEXT (Z1-05)
   * ============================================================================ */
  const budgetKpiItems = useMemo<MetrikKpiItem[]>(() => {
    const pctTone: MetrikBadgeTone =
      budgetKpis.pct > 95
        ? 'danger'
        : budgetKpis.pct > 80
          ? 'warning'
          : 'primary';

    return [
      {
        id: 'budget-approved',
        label: 'Presupuesto Aprobado 2026',
        value: formatCompactCOP(budgetKpis.totalApproved),
        hint: `Func.: ${formatCompactCOP(budgetKpis.funcApproved)} · Pers.: ${formatCompactCOP(budgetKpis.persApproved)}`,
        icon: <Wallet />,
      },
      {
        id: 'budget-executed',
        label: 'Ejecutado Acumulado',
        value: formatCompactCOP(budgetKpis.totalExecuted),
        badge: {
          text: `${budgetKpis.pct}%`,
          tone: pctTone,
        },
        hint: activeMonthsRangeLabel
          ? `${activeMonthsRangeLabel} · ${formatCOP(budgetKpis.totalExecuted)}`
          : formatCOP(budgetKpis.totalExecuted),
        icon: <TrendingUp />,
      },
      {
        id: 'budget-remaining',
        label: 'Saldo Disponible',
        value: formatCompactCOP(budgetKpis.remaining),
        badge:
          budgetKpis.remaining < 0
            ? { text: 'Sobregiro', tone: 'danger' }
            : { text: 'Vigente', tone: 'success' },
        hint: formatCOP(budgetKpis.remaining),
        icon: <CheckCircle2 />,
      },
      {
        id: 'budget-52111901',
        label: 'Publicaciones y Suscrip. 52111901',
        value: formatCompactCOP(budgetKpis.pubExecuted),
        badge: {
          text: `${budgetKpis.pubPct}%`,
          tone: 'info',
        },
        hint: `Aprobado rubro: ${formatCompactCOP(budgetKpis.pubApproved)}`,
        icon: <BookOpen />,
      },
    ];
  }, [budgetKpis, activeMonthsRangeLabel, formatCompactCOP, formatCOP]);

  const poKpiItems = useMemo<MetrikKpiItem[]>(() => {
    const periodTag =
      selectedPeriod === 'ALL' ? yearRangeLabel : selectedPeriod;
    const closedPct =
      poAnalytics.totalAmount > 0
        ? Math.round((poAnalytics.closedAmount / poAnalytics.totalAmount) * 100)
        : 0;

    return [
      {
        id: 'po-committed',
        label: `Total Comprometido OC (${periodTag})`,
        value: formatCompactCOP(poAnalytics.totalAmount),
        badge: {
          text: `${poAnalytics.uniquePoCount} OC`,
          tone: 'primary',
        },
        hint: `${formatCOP(poAnalytics.totalAmount)} · ${poAnalytics.linesCount} ítems`,
        icon: <FileSpreadsheet />,
      },
      {
        id: 'po-closed',
        label: 'Órdenes Cerradas',
        value: formatCompactCOP(poAnalytics.closedAmount),
        badge: {
          text: `${closedPct}%`,
          tone: 'success',
        },
        hint: `${poAnalytics.closedUniquePoCount} OC (${poAnalytics.closedLinesCount} ítems liquidados)`,
        icon: <CheckCircle2 />,
        active: activeTab === 'ordenes' && poStateFilter === 'cerradas',
        onClick:
          activeTab === 'ordenes'
            ? () => {
                setPoStateFilter((cur) =>
                  cur === 'cerradas' ? 'all' : 'cerradas',
                );
              }
            : undefined,
      },
      {
        id: 'po-transit',
        label: 'En Tránsito / Abiertas',
        value: formatCompactCOP(poAnalytics.transitAmount),
        badge:
          poAnalytics.transitLinesCount > 0
            ? { text: `${poAnalytics.transitLinesCount} ítems`, tone: 'warning' }
            : { text: 'Al día', tone: 'neutral' },
        hint: `${poAnalytics.transitUniquePoCount} OC pendientes de facturación`,
        icon: <Clock />,
        active: activeTab === 'ordenes' && poStateFilter === 'transito',
        onClick:
          activeTab === 'ordenes'
            ? () => {
                setPoStateFilter((cur) =>
                  cur === 'transito' ? 'all' : 'transito',
                );
              }
            : undefined,
      },
      {
        id: 'po-audit',
        label: 'Alertas de Auditoría',
        value: `${auditCountsInPeriod.totalFlagged}`,
        badge:
          auditCountsInPeriod.totalFlagged > 0
            ? {
                text:
                  auditCountsInPeriod.duplicates > 0 ? 'Revisar' : 'Atípicas',
                tone: auditCountsInPeriod.duplicates > 0 ? 'danger' : 'warning',
              }
            : { text: 'Sin alertas', tone: 'success' },
        hint: `${auditCountsInPeriod.outliers} atípicas · ${auditCountsInPeriod.duplicates} posibles duplicadas`,
        icon: <AlertTriangle />,
        active:
          activeTab === 'ordenes' &&
          (poStateFilter === 'atipicos' || poStateFilter === 'duplicadas'),
        onClick:
          activeTab === 'ordenes' && auditCountsInPeriod.totalFlagged > 0
            ? () => {
                setPoStateFilter((cur) => {
                  if (cur === 'atipicos' && auditCountsInPeriod.duplicates > 0) {
                    return 'duplicadas';
                  }
                  if (cur === 'atipicos' || cur === 'duplicadas') {
                    return 'all';
                  }
                  return auditCountsInPeriod.outliers > 0
                    ? 'atipicos'
                    : 'duplicadas';
                });
              }
            : undefined,
      },
    ];
  }, [
    selectedPeriod,
    yearRangeLabel,
    poAnalytics,
    auditCountsInPeriod,
    activeTab,
    poStateFilter,
    formatCompactCOP,
    formatCOP,
  ]);

  /* ============================================================================
   * 3. AUTO-DETECTING DATAWAVE EXCEL IMPORTER (Z1-02)
   * ============================================================================ */
  const handleImportDatawaveExcel = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setImportingDw(true);
    try {
      const XLSX = await import('xlsx');
      const importedOrders: DatawavePurchaseOrder[] = [];
      let importedBudget: DatawaveBudgetAccount[] | null = null;
      let importedMonthly: MonthlyExecutionPoint[] | null = null;

      for (const file of Array.from(files)) {
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: 'array' });
        const firstSheetName = wb.SheetNames[0];
        if (!firstSheetName) continue;
        const ws = wb.Sheets[firstSheetName];
        const rows: unknown[][] = XLSX.utils.sheet_to_json(ws, {
          header: 1,
          defval: '',
        });

        // Detect header row (usually row index 3 in DataWave)
        const headerIdx = rows.findIndex((r) =>
          r.some(
            (c) =>
              String(c).toLowerCase().includes('orden de compra') ||
              String(c).toLowerCase().includes('cuenta contable'),
          ),
        );
        if (headerIdx === -1) continue;
        const headers = rows[headerIdx].map((h) =>
          String(h).toLowerCase().trim(),
        );
        const dataRows = rows
          .slice(headerIdx + 1)
          .filter((r) => r[0] !== '' && r[0] != null);

        // Case A: DataWave Purchase Orders Report
        if (headers.some((h) => h.includes('orden de compra'))) {
          dataRows.forEach((r, idx) => {
            const poNumber = String(r[0]).trim();
            const date = String(r[1] || '').trim();
            const parsedYr = parseInt(date.slice(0, 4), 10);
            const year = Number.isFinite(parsedYr)
              ? parsedYr
              : new Date().getFullYear();
            const nit = String(r[2] || '').trim();
            const provider = String(r[3] || '')
              .trim()
              .replace(/\s+/g, ' ')
              .replace(/\s+\.$/, '');
            const orderDescription = String(r[4] || '')
              .trim()
              .replace(/\s+/g, ' ');
            const productName = String(r[5] || '')
              .trim()
              .replace(/\s+/g, ' ');
            const productDetail = String(r[6] || '')
              .trim()
              .replace(/\s+/g, ' ');
            const accountCode = String(r[7] || '').trim();
            const accountName = String(r[8] || 'PUBLICACIONES').trim();
            const orderStatus = String(r[13] || '').trim();
            const utilizationStatus = String(r[14] || '').trim();
            const amount = Math.round(toSafeNumber(r[15]) * 100) / 100;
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
              isCommittedPending:
                orderStatus === 'APLICADO' &&
                utilizationStatus === 'NO UTILIZADA',
              editorialCategory: classifyOrderCatClient(
                orderDescription,
                productName,
                productDetail,
                accountName,
                provider,
              ),
              amount,
            });
          });
        }
        // Case B: DataWave Budget Execution Report
        else if (headers.some((h) => h.includes('cuenta contable'))) {
          const accMap = new Map<string, DatawaveBudgetAccount>();
          for (const r of dataRows) {
            const campus = String(r[0] || 'Barranquilla').trim();
            const parsedYear = Math.trunc(toSafeNumber(r[1]));
            const year = parsedYear > 0 ? parsedYear : 2026;
            const accountId = String(r[4] || '').trim();
            const accountName = String(r[5] || '')
              .trim()
              .replace(/\s+/g, ' ');
            const budgetGroup = String(r[6] || '').trim();
            const movType = String(r[7] || '').trim();
            const mVals = r
              .slice(8, 20)
              .map((v) => Math.round(toSafeNumber(v) * 100) / 100);
            while (mVals.length < 12) mVals.push(0);
            const sum =
              Math.round(mVals.reduce((s, v) => s + v, 0) * 100) / 100;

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
              approvedMonthly: Array<number>(12).fill(0),
              executedMonthly: Array<number>(12).fill(0),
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
              remainingBalance:
                Math.round((a.approvedBudget - a.executedTotal) * 100) / 100,
              executionPct:
                a.approvedBudget > 0
                  ? Number(
                      ((a.executedTotal / a.approvedBudget) * 100).toFixed(1),
                    )
                  : null,
            }))
            .sort(
              (a, b) =>
                (b.approvedBudget || b.executedTotal) -
                (a.approvedBudget || a.executedTotal),
            );

          importedMonthly = MONTH_NAMES.map((month, idx) => {
            let pub = 0;
            let otros = 0;
            let pers = 0;
            for (const acc of importedBudget!) {
              const v = acc.executedMonthly[idx] || 0;
              if (acc.accountId === '52111901') pub += v;
              else if (acc.budgetGroup === 'GASTOS DE FUNCIONAMIENTO') {
                otros += v;
              } else pers += v;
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
        toast.error(
          'No se detectó estructura de Órdenes de Compra ni Ejecución Presupuestal DataWave en el archivo seleccionado.',
        );
        return;
      }

      const res = await fetch('/api/cloud-store', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          module: 'finances-datawave',
          ...(importedOrders.length > 0
            ? { upsertPurchaseOrders: importedOrders }
            : {}),
          ...(importedBudget
            ? {
                budgetExecution2026: importedBudget,
                monthlyExecution2026: importedMonthly,
              }
            : {}),
          exportedAt: new Date().toLocaleString('es-CO'),
        }),
      });

      if (!res.ok) {
        toast.error(
          `No se pudo guardar el reporte DataWave en la nube (HTTP ${res.status}).`,
        );
        return;
      }

      await loadData(true);
      const summaryParts: string[] = [];
      if (importedOrders.length > 0) {
        summaryParts.push(`${importedOrders.length} líneas de OC`);
      }
      if (importedBudget) {
        summaryParts.push(`${importedBudget.length} cuentas presupuestales`);
      }
      toast.success(
        `Reporte DataWave sincronizado correctamente (${summaryParts.join(' + ')}).`,
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Error procesando el archivo Excel de DataWave.';
      toast.error(msg);
    } finally {
      setImportingDw(false);
    }
  };

  const handleExportConsolidatedExcel = async () => {
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();

      const budRows = budgetAccounts.map((a) => ({
        'Cuenta Contable': a.accountId,
        'Nombre de Cuenta': a.accountName,
        'Categoría Presupuestal': a.budgetGroup,
        'Presupuesto Aprobado 2026 (COP)': a.approvedBudget,
        'Total Ejecutado 2026 (COP)': a.executedTotal,
        'Saldo Disponible (COP)': a.remainingBalance,
        '% Ejecución': a.executionPct != null ? `${a.executionPct}%` : '—',
      }));
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(budRows),
        'Ejecucion_Ppto_2026',
      );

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
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(poRows),
        'Ordenes_Compra_DataWave',
      );

      const provRows = enrichedProviders.map((p) => ({
        Proveedor: p.name,
        NIT: p.nit || '—',
        Especialidad: (p.service_types || []).join(', '),
        'OC en 2026': p.unique2026,
        'Contratado 2026 (COP)': p.total2026,
        [`OC Históricas (${yearRangeLabel})`]: p.uniqueHist,
        'Contratado Histórico (COP)': p.totalHist,
        Estado: p.status || '—',
      }));
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(provRows),
        'Proveedores_CC340201008',
      );

      const fileName = `Finanzas_DataWave_Publicaciones_${selectedPeriod === 'ALL' ? `Historico_${yearRangeLabel.replace('–', '_')}` : selectedPeriod}.xlsx`;
      const periodLabelText =
        selectedPeriod === 'ALL'
          ? `Histórico ${yearRangeLabel}`
          : `Vigencia ${selectedPeriod}`;
      await downloadStyledInstitutionalWorkbook(wb, fileName, {
        reportTitle:
          'Consolidado Financiero y Ejecución Presupuestal DataWave — CC 340201008',
        subtitle: `${periodLabelText} · Grupo: ${
          budgetGroupFilter === 'ALL' ? 'Todo el Centro de Costo' : budgetGroupFilter
        }`,
        includeBanner: true,
      });
      logExportDownload({
        moduleKey: 'finances',
        fileName,
        rowCount: budRows.length + poRows.length + provRows.length,
        exportFormat: 'xlsx',
        filterSummary: `Periodo: ${selectedPeriod} | Grupo: ${budgetGroupFilter} | Categoría OC: ${poCategoryFilter} | Estado OC: ${poStateFilter}`,
      });
      toast.success('Consolidado financiero exportado en formato Excel.');
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo generar el archivo Excel.';
      toast.error(msg);
    }
  };

  /* ============================================================================
   * 4. SAFE DELETE WITH SUPABASE VALIDATION (Z1-03)
   * ============================================================================ */
  const handleDelete = async () => {
    if (!deleteItem) return;
    setDeleting(true);
    try {
      const supabase = createClient();
      const { error: delError } = await supabase
        .from(deleteItem.table)
        .delete()
        .eq('id', deleteItem.id);

      if (delError) {
        toast.error(
          `No se pudo eliminar "${deleteItem.label}": ${delError.message}`,
        );
        return;
      }

      const deletedLabel = deleteItem.label;
      setDeleteItem(null);
      toast.success(`Registro "${deletedLabel}" eliminado correctamente.`);
      await loadData(true);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Error inesperado al eliminar el registro.';
      toast.error(msg);
    } finally {
      setDeleting(false);
    }
  };

  const resetOrderFilters = useCallback(() => {
    setPoCategoryFilter('all');
    setPoStateFilter('all');
  }, []);

  /* ============================================================================
   * 5. INITIAL SKELETON LOADING STATE (Z1-04)
   * ============================================================================ */
  if (loading && budgetAccounts.length === 0 && purchaseOrders.length === 0) {
    return (
      <MetrikPageShell>
        <MetrikLoadingState kpiCount={4} rows={6} />
      </MetrikPageShell>
    );
  }

  return (
    <MetrikPageShell>
      <MetrikPageHeader
        eyebrow="FINANZAS · CENTRO DE COSTO 340201008"
        badgeText={
          exportedAtLabel
            ? `Corte DataWave: ${exportedAtLabel}`
            : 'DataWave Unisimón'
        }
        title="Ejecución Presupuestal y Órdenes de Compra"
        description="Seguimiento analítico del presupuesto aprobado, órdenes de compra, conciliación cambiaria TRM, proveedores y convenios editoriales."
        actions={
          <>
            <MetrikShareViewButton
              title="Ejecución Presupuestal DataWave — Unisimón"
              summaryText="Corte analítico financiero del Departamento de Publicaciones (CC 340201008) — Universidad Simón Bolívar."
            />

            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={loading}
              leftIcon={<RefreshCw aria-hidden="true" />}
              onClick={() => void loadData(true)}
            >
              Actualizar
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              leftIcon={<Download aria-hidden="true" />}
              onClick={handleExportConsolidatedExcel}
            >
              Exportar Excel
            </Button>

            {canEdit && (
              <>
                <input
                  ref={dwInputRef}
                  type="file"
                  accept=".xlsx,.xls"
                  multiple
                  className="hidden"
                  disabled={importingDw}
                  aria-label="Importar archivo Excel DataWave"
                  onChange={(e) => {
                    void handleImportDatawaveExcel(e.target.files);
                    e.target.value = '';
                  }}
                />
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  loading={importingDw}
                  leftIcon={<Upload aria-hidden="true" />}
                  onClick={() => dwInputRef.current?.click()}
                >
                  {importingDw ? 'Sincronizando...' : 'Importar DataWave'}
                </Button>
              </>
            )}
          </>
        }
      />

      {error && (
        <MetrikErrorState
          message={error}
          onRetry={() => void loadData(true)}
        />
      )}

      <Tabs
        value={activeTab}
        onValueChange={(val) => setActiveTab(val as FinTab)}
        className="space-y-4 sm:space-y-6"
      >
        <MetrikScrollableTabsList>
          <TabsTrigger value="presupuesto" className="gap-1.5 sm:gap-2 shrink-0">
            <Wallet className="size-4 shrink-0" aria-hidden="true" />
            <span>Presupuesto 2026</span>
            <Badge size="sm" tone="neutral" className="tabular-nums">
              {budgetAccounts.length}
            </Badge>
          </TabsTrigger>

          <TabsTrigger value="ordenes" className="gap-1.5 sm:gap-2 shrink-0">
            <FileSpreadsheet className="size-4 shrink-0" aria-hidden="true" />
            <span>Órdenes de Compra</span>
            <Badge size="sm" tone="neutral" className="tabular-nums">
              {poAnalytics.uniquePoCount}
            </Badge>
          </TabsTrigger>

          <TabsTrigger
            value="conciliacion"
            className="gap-1.5 sm:gap-2 shrink-0"
          >
            <Scale className="size-4 shrink-0" aria-hidden="true" />
            <span>Conciliación y TRM</span>
          </TabsTrigger>

          <TabsTrigger value="proveedores" className="gap-1.5 sm:gap-2 shrink-0">
            <Building2 className="size-4 shrink-0" aria-hidden="true" />
            <span>Proveedores</span>
            <Badge size="sm" tone="neutral" className="tabular-nums">
              {enrichedProviders.length}
            </Badge>
          </TabsTrigger>

          <TabsTrigger value="convenios" className="gap-1.5 sm:gap-2 shrink-0">
            <Handshake className="size-4 shrink-0" aria-hidden="true" />
            <span>Convenios</span>
            <Badge size="sm" tone="neutral" className="tabular-nums">
              {filteredServices.length}
            </Badge>
          </TabsTrigger>
        </MetrikScrollableTabsList>

        {/* Context-specific KPIs & Period Selector (Z1-05) */}
        {activeTab === 'presupuesto' && (
          <MetrikKpiStrip items={budgetKpiItems} columns={4} />
        )}

        {(activeTab === 'ordenes' || activeTab === 'conciliacion') && (
          <div className="space-y-4 min-w-0">
            <div className="w-full max-w-full min-w-0 rounded-xl border border-border bg-surface px-3.5 py-3 sm:px-4 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
              <div className="flex items-center gap-2 text-fg-subtle shrink-0">
                <Calendar className="size-4 shrink-0" aria-hidden="true" />
                <span className="font-mono text-[11px] uppercase tracking-widest">
                  Vigencia de órdenes y conciliación
                </span>
              </div>

              <div
                role="group"
                aria-label="Seleccionar vigencia de órdenes de compra"
                className="w-full max-w-full min-w-0 overflow-x-auto flex sm:flex-wrap items-center gap-2 pb-1 [-webkit-overflow-scrolling:touch] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                <button
                  type="button"
                  aria-pressed={selectedPeriod === 'ALL'}
                  onClick={() => setSelectedPeriod('ALL')}
                  className={cn(
                    'shrink-0 inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium tabular-nums transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    selectedPeriod === 'ALL'
                      ? 'border-primary bg-primary-soft text-fg font-semibold'
                      : 'border-border bg-surface text-fg-muted hover:border-border-strong hover:text-fg',
                  )}
                >
                  <span>Histórico {yearRangeLabel}</span>
                  <span className="font-mono text-[11px] text-fg-subtle tabular-nums">
                    ({historicalPoSummary.uniqueOrders} OC)
                  </span>
                </button>

                {availableYears.map((yr) => {
                  const isSelected = selectedPeriod === String(yr);
                  return (
                    <button
                      key={yr}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setSelectedPeriod(String(yr))}
                      className={cn(
                        'shrink-0 inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-xs font-medium tabular-nums transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        isSelected
                          ? 'border-primary bg-primary-soft text-fg font-semibold'
                          : 'border-border bg-surface text-fg-muted hover:border-border-strong hover:text-fg',
                      )}
                    >
                      <span>{yr}</span>
                      {yr === 2026 && (
                        <span className="font-mono text-[10px] uppercase text-primary">
                          Vigente
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <MetrikKpiStrip items={poKpiItems} columns={4} />
          </div>
        )}

        {/* ==================================================================== */}
        {/* TAB 1: EJECUCIÓN PRESUPUESTAL OFICIAL DATAWAVE 2026                  */}
        {/* ==================================================================== */}
        <TabsContent value="presupuesto" className="mt-0 space-y-4 sm:space-y-6">
          {/* Sub-filter by Budget Macro-Group */}
          <div
            role="group"
            aria-label="Filtrar por grupo presupuestal"
            className="w-full max-w-full min-w-0 overflow-x-auto flex sm:flex-wrap items-center gap-2 pb-1 [-webkit-overflow-scrolling:touch] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {[
              {
                id: 'ALL' as const,
                label: 'Todo el Centro de Costo',
                amount: budgetKpis.funcApproved + budgetKpis.persApproved,
                icon: Layers,
              },
              {
                id: 'GASTOS DE FUNCIONAMIENTO' as const,
                label: 'Funcionamiento y Publicaciones',
                amount: budgetKpis.funcApproved,
                icon: BookOpen,
              },
              {
                id: 'GASTOS DE PERSONAL' as const,
                label: 'Gastos de Personal',
                amount: budgetKpis.persApproved,
                icon: Users,
              },
            ].map((group) => {
              const Icon = group.icon;
              const active = budgetGroupFilter === group.id;
              return (
                <button
                  key={group.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setBudgetGroupFilter(group.id)}
                  className={cn(
                    'shrink-0 inline-flex items-center gap-2 rounded-md border px-3.5 py-2 text-xs font-medium transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    active
                      ? 'border-primary bg-primary-soft text-fg font-semibold'
                      : 'border-border bg-surface text-fg-muted hover:border-border-strong hover:text-fg',
                  )}
                >
                  <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>{group.label}</span>
                  <span className="font-mono text-[11px] tabular-nums text-fg-subtle">
                    ({formatCompactCOP(group.amount)})
                  </span>
                </button>
              );
            })}
          </div>

          {/* Row 1 Charts: Monthly Execution 2026 + Historical Purchase Orders */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <MetrikSectionCard
              className="min-w-0"
              eyebrow="EJECUCIÓN MENSUAL 2026"
              title={`Curva Mensual de Ejecución Contable${activeMonthsRangeLabel ? ` (${activeMonthsRangeLabel})` : ''}`}
              description="Desembolsos mensuales causados en DataWave: rubro misional 52111901, otros gastos de funcionamiento y personal."
            >
              {monthlyExecution.length === 0 ? (
                <EmptyState
                  icon={<TrendingUp className="size-6" aria-hidden="true" />}
                  title="Sin movimientos mensuales registrados"
                  description="Importa el reporte de ejecución presupuestal DataWave para visualizar la curva mensual."
                />
              ) : (
                <div className="h-60 sm:h-72 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={monthlyExecution}
                      margin={{ top: 8, right: 12, left: 4, bottom: 4 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke={METRIK_CHART_COLORS.border}
                        vertical={false}
                      />
                      <XAxis
                        dataKey="month"
                        tick={METRIK_CHART_AXIS_TICK}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        tickFormatter={(v) =>
                          `$${Math.round(Number(v) / 1_000_000)}M`
                        }
                        tick={METRIK_CHART_AXIS_TICK}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        contentStyle={METRIK_CHART_TOOLTIP_STYLE}
                        formatter={(value: RechartsTooltipValue) =>
                          formatCOP(toNumericTooltipValue(value))
                        }
                      />
                      <Legend
                        iconType="circle"
                        iconSize={8}
                        formatter={(val) => (
                          <span className="text-xs text-fg-muted">{val}</span>
                        )}
                      />
                      <Bar
                        dataKey="publicaciones"
                        name="52111901 Publicaciones"
                        stackId="a"
                        fill={METRIK_CHART_COLORS.teal}
                      />
                      <Bar
                        dataKey="otrosFuncionamiento"
                        name="Otros Funcionamiento"
                        stackId="a"
                        fill={METRIK_CHART_COLORS.blue}
                      />
                      <Bar
                        dataKey="personal"
                        name="Gastos de Personal"
                        stackId="a"
                        fill={METRIK_CHART_COLORS.slate}
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </MetrikSectionCard>

            <MetrikSectionCard
              className="min-w-0"
              eyebrow={`SERIE HISTÓRICA ${yearRangeLabel}`}
              title="Contratación Multianual por Órdenes de Compra"
              description={`Evolución de ${historicalPoSummary.uniqueOrders} órdenes únicas (${purchaseOrders.length} registros) por ${formatCompactCOP(historicalPoSummary.totalAmount)} acumulados.`}
            >
              {poAnalytics.yearlyHistory.length === 0 ? (
                <EmptyState
                  icon={
                    <FileSpreadsheet className="size-6" aria-hidden="true" />
                  }
                  title="Sin historial de órdenes para graficar"
                  description="No hay órdenes de compra cargadas o coincidentes con los filtros activos."
                />
              ) : (
                <div className="h-60 sm:h-72 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={poAnalytics.yearlyHistory}
                      margin={{ top: 8, right: 12, left: 4, bottom: 4 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke={METRIK_CHART_COLORS.border}
                        vertical={false}
                      />
                      <XAxis
                        dataKey="year"
                        tick={METRIK_CHART_AXIS_TICK}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        tickFormatter={(v) => `$${v}M`}
                        tick={METRIK_CHART_AXIS_TICK}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        contentStyle={METRIK_CHART_TOOLTIP_STYLE}
                        formatter={(
                          value: RechartsTooltipValue,
                          name: number | string | undefined,
                        ) =>
                          name === 'Millones COP'
                            ? `$${toNumericTooltipValue(value)} M COP`
                            : `${toNumericTooltipValue(value)} órdenes`
                        }
                      />
                      <Legend
                        iconType="circle"
                        iconSize={8}
                        formatter={(val) => (
                          <span className="text-xs text-fg-muted">{val}</span>
                        )}
                      />
                      <Bar
                        dataKey="millonesCOP"
                        name="Millones COP"
                        fill={METRIK_CHART_COLORS.blue}
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </MetrikSectionCard>
          </div>

          {/* Accounting Accounts DataTable */}
          <MetrikSectionCard
            eyebrow="CONTABILIDAD DATAWAVE · VIGENCIA 2026"
            title="Detalle Oficial por Cuenta Contable — Centro de Costo 340201008"
            description={
              activeMonthsRangeLabel
                ? `Toca el código o nombre de cualquier cuenta para abrir el desglose mensual (${activeMonthsRangeLabel} 2026).`
                : 'Toca el código o nombre de cualquier cuenta para abrir su desglose mensual de los 12 periodos.'
            }
          >
            <MetrikDataTable
              resetKey={`budget-${budgetGroupFilter}`}
              columns={budgetColumns}
              data={filteredBudgetAccounts}
              filterColumn="cuenta"
              filterPlaceholder="Filtrar código o nombre de cuenta contable..."
              pageSize={15}
              emptyIcon={<Wallet className="size-6" aria-hidden="true" />}
              emptyTitle="Sin cuentas presupuestales en esta vista"
              emptyDescription="No existen rubros asociados a esta categoría o aún no se ha cargado el corte contable."
              onClearFilters={
                budgetGroupFilter !== 'ALL'
                  ? () => setBudgetGroupFilter('ALL')
                  : undefined
              }
              clearFiltersLabel="Mostrar todas las cuentas"
            />
          </MetrikSectionCard>
        </TabsContent>

        {/* ==================================================================== */}
        {/* TAB 2: ÓRDENES DE COMPRA DATAWAVE                                    */}
        {/* ==================================================================== */}
        <TabsContent value="ordenes" className="mt-0 space-y-4 sm:space-y-6">
          {/* Top Charts for Selected Period */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <MetrikSectionCard
              className="min-w-0"
              eyebrow={
                selectedPeriod === 'ALL'
                  ? `HISTÓRICO ${yearRangeLabel}`
                  : `VIGENCIA ${selectedPeriod}`
              }
              title="Inversión por Línea Editorial"
              description={`Distribución del valor contratado (${formatCOP(poAnalytics.totalAmount)}) por destino editorial.`}
            >
              {poAnalytics.byCategory.length === 0 ? (
                <EmptyState
                  icon={
                    <FileSpreadsheet className="size-6" aria-hidden="true" />
                  }
                  title="Sin datos de líneas editoriales"
                  description="Ajusta los filtros activos para visualizar la participación por categoría."
                />
              ) : (
                <div className="h-60 sm:h-72 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={poAnalytics.byCategory}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={52}
                        outerRadius={88}
                        label={(entry) =>
                          `$${Math.round(((entry.value ?? 0) / 1_000_000) * 10) / 10}M`
                        }
                      >
                        {poAnalytics.byCategory.map((_, i) => (
                          <Cell
                            key={i}
                            fill={
                              METRIK_CHART_COLORS.categorical[
                                i % METRIK_CHART_COLORS.categorical.length
                              ]
                            }
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={METRIK_CHART_TOOLTIP_STYLE}
                        formatter={(v: RechartsTooltipValue) =>
                          formatCOP(toNumericTooltipValue(v))
                        }
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )}
            </MetrikSectionCard>

            <MetrikSectionCard
              className="min-w-0"
              eyebrow={
                selectedPeriod === 'ALL'
                  ? `TOP PROVEEDORES ${yearRangeLabel}`
                  : `TOP PROVEEDORES ${selectedPeriod}`
              }
              title="Principales Proveedores Contratados"
              description="Ranking por monto total adjudicado en órdenes de compra del periodo seleccionado."
            >
              {poAnalytics.topProviders.length === 0 ? (
                <EmptyState
                  icon={<Building2 className="size-6" aria-hidden="true" />}
                  title="Sin proveedores en este filtro"
                  description="No se registran adjudicaciones para los criterios seleccionados."
                />
              ) : (
                <div className="h-60 sm:h-72 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={poAnalytics.topProviders}
                      layout="vertical"
                      margin={{ top: 4, left: 4, right: 16, bottom: 4 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke={METRIK_CHART_COLORS.border}
                        horizontal={false}
                      />
                      <XAxis
                        type="number"
                        tickFormatter={(v) => `$${v}M`}
                        tick={METRIK_CHART_AXIS_TICK}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        type="category"
                        dataKey="provider"
                        width={112}
                        tickFormatter={(v) => {
                          const s = String(v ?? '');
                          return s.length > 15 ? `${s.slice(0, 15)}…` : s;
                        }}
                        tick={METRIK_CHART_AXIS_TICK}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        contentStyle={METRIK_CHART_TOOLTIP_STYLE}
                        labelFormatter={(label, payload) => {
                          const first = payload?.[0]?.payload as
                            | { fullProvider?: string }
                            | undefined;
                          return first?.fullProvider || label;
                        }}
                        formatter={(v: RechartsTooltipValue) =>
                          `$${toNumericTooltipValue(v)} M COP`
                        }
                      />
                      <Bar
                        dataKey="millones"
                        name="Millones COP"
                        fill={METRIK_CHART_COLORS.teal}
                        radius={[0, 4, 4, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </MetrikSectionCard>
          </div>

          {/* Purchase Orders DataTable */}
          <MetrikSectionCard
            eyebrow="TRAZABILIDAD NOMINAL DATAWAVE"
            title={
              <span className="tabular-nums">
                Registro de Órdenes de Compra ({filteredOrders.length} ítems ·{' '}
                {formatCOP(poAnalytics.totalAmount)})
              </span>
            }
            description={
              <span className="tabular-nums">
                Cerradas / ejecutadas:{' '}
                <strong className="font-semibold text-fg">
                  {formatCOP(poAnalytics.closedAmount)}
                </strong>{' '}
                · En tránsito (aplicadas):{' '}
                <strong className="font-semibold text-fg">
                  {formatCOP(poAnalytics.transitAmount)}
                </strong>
              </span>
            }
            actions={
              hasPoSubFilters ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  leftIcon={<FilterX aria-hidden="true" />}
                  onClick={resetOrderFilters}
                >
                  Limpiar filtros
                </Button>
              ) : undefined
            }
          >
            {/* Category & State Selectors */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
              <Select
                value={poCategoryFilter}
                onValueChange={setPoCategoryFilter}
              >
                <SelectTrigger aria-label="Filtrar por línea editorial">
                  <SelectValue placeholder="Todas las líneas editoriales" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">
                    Todas las líneas editoriales
                  </SelectItem>
                  {uniquePoCategories.map((cat) => (
                    <SelectItem key={cat} value={cat}>
                      {cat}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={poStateFilter}
                onValueChange={(v) => setPoStateFilter(v as PoStateFilter)}
              >
                <SelectTrigger aria-label="Filtrar por estado o alerta de auditoría">
                  <SelectValue placeholder="Todos los estados" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">
                    Todos los estados de orden
                  </SelectItem>
                  <SelectItem value="cerradas">
                    Cerradas / ejecutadas
                  </SelectItem>
                  <SelectItem value="transito">
                    Aplicadas / en tránsito (sin facturar)
                  </SelectItem>
                  <SelectItem value="atipicos">
                    Montos atípicos vs. histórico (
                    {auditCountsInPeriod.outliers})
                  </SelectItem>
                  <SelectItem value="duplicadas">
                    Posibles OC duplicadas ({auditCountsInPeriod.duplicates})
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <MetrikDataTable
              resetKey={`po-${selectedPeriod}-${poCategoryFilter}-${poStateFilter}`}
              columns={poColumns}
              data={filteredOrders}
              filterColumn="orden"
              filterPlaceholder="Buscar N.° OC, proveedor, NIT, descripción o cuenta..."
              pageSize={15}
              emptyIcon={<FileSpreadsheet className="size-6" aria-hidden="true" />}
              emptyTitle="Sin órdenes de compra para estos criterios"
              emptyDescription="No se hallaron líneas de compra que coincidan con la categoría, estado o vigencia activa."
              onClearFilters={
                hasPoSubFilters || selectedPeriod !== 'ALL'
                  ? () => {
                      resetOrderFilters();
                      setSelectedPeriod('ALL');
                    }
                  : undefined
              }
              clearFiltersLabel="Restablecer filtros y vigencia"
            />
          </MetrikSectionCard>
        </TabsContent>

        {/* ==================================================================== */}
        {/* TAB 3: CONCILIACIÓN APC / LIBROS + TRM                               */}
        {/* ==================================================================== */}
        <TabsContent value="conciliacion" className="mt-0">
          <FinanceReconciliationTab
            canEdit={canEdit}
            selectedYearFilter={selectedPeriod}
          />
        </TabsContent>

        {/* ==================================================================== */}
        {/* TAB 4: PROVEEDORES INSTITUCIONALES (SINCRONIZADOS CON DATAWAVE)      */}
        {/* ==================================================================== */}
        <TabsContent value="proveedores" className="mt-0">
          <MetrikSectionCard
            eyebrow="DIRECTORIO CONTRACTUAL · CC 340201008"
            title={
              <span className="tabular-nums">
                Proveedores Institucionales — Publicaciones (
                {enrichedProviders.length})
              </span>
            }
            description={`Proveedores nacionales e internacionales vinculados con trazabilidad de órdenes DataWave (${yearRangeLabel}).`}
            actions={
              canEdit ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  leftIcon={<Plus aria-hidden="true" />}
                  onClick={() => {
                    setEditProvider(null);
                    setShowProvider(true);
                  }}
                >
                  Nuevo Proveedor
                </Button>
              ) : undefined
            }
          >
            <MetrikDataTable
              columns={providerColumns}
              data={enrichedProviders}
              filterColumn="proveedor"
              filterPlaceholder="Buscar proveedor, NIT o especialidad..."
              pageSize={15}
              emptyIcon={<Building2 className="size-6" aria-hidden="true" />}
              emptyTitle="Sin proveedores registrados"
              emptyDescription="Registra proveedores editoriales para cruzar automáticamente su contratación en DataWave."
            />
          </MetrikSectionCard>
        </TabsContent>

        {/* ==================================================================== */}
        {/* TAB 5: CONVENIOS DE COEDICIÓN Y REPORTES GREMIALES (ASCUN / ASEUC)   */}
        {/* ==================================================================== */}
        <TabsContent value="convenios" className="mt-0">
          <MetrikSectionCard
            eyebrow="COEDICIÓN Y GREMIOS EDITORIALES"
            title={
              <span className="tabular-nums">
                Convenios de Coedición y Liquidaciones Gremiales (ASCUN / ASEUC)
              </span>
            }
            description="Ediciones Unisimón opera bajo acceso abierto 100% gratuito; aquí se registran cofinanciaciones interinstitucionales y reportes puntuales de estands colectivos."
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <div className="w-44">
                  <Select
                    value={selectedPeriod}
                    onValueChange={setSelectedPeriod}
                  >
                    <SelectTrigger aria-label="Filtrar convenios por vigencia">
                      <SelectValue placeholder="Vigencia" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">
                        Histórico ({yearRangeLabel})
                      </SelectItem>
                      {availableYears.map((yr) => (
                        <SelectItem key={yr} value={String(yr)}>
                          Vigencia {yr}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {canEdit && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    leftIcon={<Plus aria-hidden="true" />}
                    onClick={() => {
                      setEditService(null);
                      setShowService(true);
                    }}
                  >
                    Registrar Convenio
                  </Button>
                )}
              </div>
            }
          >
            <MetrikDataTable
              resetKey={`services-${selectedPeriod}`}
              columns={serviceColumns}
              data={filteredServices}
              filterColumn="entidad"
              filterPlaceholder="Buscar entidad aliada, concepto o soporte..."
              pageSize={10}
              emptyIcon={<Handshake className="size-6" aria-hidden="true" />}
              emptyTitle="Sin convenios o liquidaciones en esta vigencia"
              emptyDescription="Cambia el selector a histórico completo o registra un nuevo convenio interinstitucional."
              onClearFilters={
                selectedPeriod !== 'ALL'
                  ? () => setSelectedPeriod('ALL')
                  : undefined
              }
              clearFiltersLabel={`Ver histórico ${yearRangeLabel}`}
            />
          </MetrikSectionCard>
        </TabsContent>
      </Tabs>

      {/* Monthly Budget Breakdown Sheet (Bottom Sheet en celular / Side Drawer en PC) */}
      <MetrikResponsiveSheet
        open={Boolean(selectedBudgetAccount)}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedBudgetAccount(null);
          }
        }}
        eyebrow={
          selectedBudgetAccount
            ? `CUENTA CONTABLE · ${selectedBudgetAccount.accountId}`
            : undefined
        }
        title={selectedBudgetAccount?.accountName ?? ''}
        description={
          selectedBudgetAccount
            ? `Centro de Costo ${selectedBudgetAccount.costCenterCode} · Vigencia ${selectedBudgetAccount.year}`
            : undefined
        }
      >
        {selectedBudgetAccount ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge
                size="sm"
                tone={
                  selectedBudgetAccount.budgetGroup ===
                  'GASTOS DE FUNCIONAMIENTO'
                    ? 'primary'
                    : 'neutral'
                }
              >
                {selectedBudgetAccount.budgetGroup ===
                'GASTOS DE FUNCIONAMIENTO'
                  ? 'Funcionamiento y Publicaciones'
                  : 'Gastos de Personal'}
              </Badge>

              <MetrikNativeShareButton
                size="sm"
                variant="outline"
                label="Compartir ficha"
                title={`Cuenta ${selectedBudgetAccount.accountId} — ${selectedBudgetAccount.accountName}`}
                text={`Cuenta contable ${selectedBudgetAccount.accountId} (${selectedBudgetAccount.accountName}) · CC ${selectedBudgetAccount.costCenterCode} (${selectedBudgetAccount.year}) — Aprobado: ${selectedBudgetAccount.approvedBudget > 0 ? formatCOP(selectedBudgetAccount.approvedBudget) : 'Cargo directo'} | Ejecutado: ${formatCOP(selectedBudgetAccount.executedTotal)}${selectedBudgetAccount.executionPct != null ? ` (${selectedBudgetAccount.executionPct}%)` : ''} | Saldo: ${selectedBudgetAccount.approvedBudget > 0 ? formatCOP(selectedBudgetAccount.remainingBalance) : 'N/A'}.`}
                url={
                  typeof window !== 'undefined'
                    ? window.location.href
                    : undefined
                }
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-lg border border-border bg-surface-muted/40 p-3">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                    Aprobado
                  </div>
                  <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-fg">
                    {selectedBudgetAccount.approvedBudget > 0
                      ? formatCOP(selectedBudgetAccount.approvedBudget)
                      : '—'}
                  </div>
                </div>

                <div className="rounded-lg border border-border bg-surface-muted/40 p-3">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                    Ejecutado
                  </div>
                  <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-primary">
                    {formatCOP(selectedBudgetAccount.executedTotal)}
                  </div>
                </div>

                <div className="rounded-lg border border-border bg-surface-muted/40 p-3">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                    Saldo
                  </div>
                  <div
                    className={cn(
                      'mt-1 font-mono text-sm font-semibold tabular-nums',
                      selectedBudgetAccount.approvedBudget === 0
                        ? 'text-fg-subtle'
                        : selectedBudgetAccount.remainingBalance < 0
                          ? 'text-danger'
                          : 'text-success',
                    )}
                  >
                    {selectedBudgetAccount.approvedBudget > 0
                      ? formatCOP(selectedBudgetAccount.remainingBalance)
                      : 'Cargo directo'}
                  </div>
                </div>

                <div className="rounded-lg border border-border bg-surface-muted/40 p-3">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                    % Ejecución
                  </div>
                  <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-fg">
                    {selectedBudgetAccount.executionPct != null
                      ? `${selectedBudgetAccount.executionPct}%`
                      : 'Sin ppto. base'}
                  </div>
                  {selectedBudgetAccount.approvedBudget > 0 && (
                    <Progress
                      value={Math.min(
                        100,
                        Math.max(0, selectedBudgetAccount.executionPct ?? 0),
                      )}
                      tone={
                        (selectedBudgetAccount.executionPct ?? 0) > 95
                          ? 'danger'
                          : (selectedBudgetAccount.executionPct ?? 0) > 80
                            ? 'warning'
                            : 'primary'
                      }
                      aria-label={`Avance anual cuenta ${selectedBudgetAccount.accountId}`}
                      className="mt-2"
                    />
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-border bg-surface overflow-hidden">
                <div className="grid grid-cols-12 gap-2 px-3.5 py-2.5 bg-surface-muted/50 border-b border-border font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                  <div className="col-span-4">Mes</div>
                  <div className="col-span-4 text-right">Aprobado</div>
                  <div className="col-span-4 text-right">Ejecutado</div>
                </div>
                <div className="divide-y divide-border">
                  {MONTH_FULL_NAMES.map((monthFullName, mIdx) => {
                    const appVal =
                      selectedBudgetAccount.approvedMonthly?.[mIdx] || 0;
                    const execVal =
                      selectedBudgetAccount.executedMonthly?.[mIdx] || 0;
                    return (
                      <div
                        key={monthFullName}
                        className={cn(
                          'grid grid-cols-12 items-center gap-2 px-3.5 py-2.5 text-xs',
                          execVal > 0 ? 'bg-surface' : 'bg-surface-muted/20',
                        )}
                      >
                        <div className="col-span-4 font-medium text-fg">
                          {monthFullName}
                        </div>
                        <div className="col-span-4 text-right font-mono text-xs tabular-nums text-fg-muted">
                          {appVal > 0 ? formatCOP(appVal) : '$0'}
                        </div>
                        <div
                          className={cn(
                            'col-span-4 text-right font-mono text-xs font-semibold tabular-nums',
                            execVal > 0 ? 'text-primary' : 'text-fg-subtle',
                          )}
                        >
                          {execVal > 0 ? formatCOP(execVal) : '$0'}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
        ) : null}
      </MetrikResponsiveSheet>

      {/* Modals & Official AlertDialog (Z1-03) */}
      <ServiceForm
        isOpen={showService}
        onClose={() => {
          setShowService(false);
          setEditService(null);
        }}
        onSaved={() => void loadData(true)}
        service={editService}
      />

      <ProviderForm
        isOpen={showProvider}
        onClose={() => {
          setShowProvider(false);
          setEditProvider(null);
        }}
        onSaved={() => void loadData(true)}
        provider={editProvider}
      />

      <AlertDialog
        open={Boolean(deleteItem)}
        onOpenChange={(open) => {
          if (!open && !deleting) {
            setDeleteItem(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar eliminación</AlertDialogTitle>
            <AlertDialogDescription>
              ¿Estás seguro de eliminar permanentemente el registro{' '}
              <strong className="font-semibold text-fg">
                {deleteItem?.label}
              </strong>
              ? Esta acción no se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              onClick={(e) => {
                e.preventDefault();
                void handleDelete();
              }}
              className="bg-danger text-white hover:bg-danger/90"
            >
              {deleting ? 'Eliminando...' : 'Eliminar registro'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </MetrikPageShell>
  );
}
