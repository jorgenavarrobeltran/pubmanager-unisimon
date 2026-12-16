'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import {
  canViewProfessorFinancialInvestment,
  isUnrestrictedAdminRole,
} from '@/lib/roleAccessMatrix';
import { resolveCanonicalTeamMember } from '@/lib/unisimonTeamMaster';
import { OFFICIAL_UNISIMON_FACULTIES, normalizeUnisimonFaculty } from '@/lib/unisimonFaculties';
import { readInitialUrlParam, syncParamsToUrl } from '@/lib/useUrlSyncedState';
import {
  VIGENCIA_LE_2019,
  buildVigenciaItemsFromCounts,
  formatVigenciaSelectionLabel,
  matchesVigenciaYear,
  parseInitialVigenciaYears,
  serializeVigenciaYears,
  toggleVigenciaYear,
} from '@/lib/vigenciaMultiSelect';
import type {
  TranslationOrder,
  TranslationDeposit,
} from '@/lib/translationsExcelGenerator';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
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
  MetrikCrossFilterCard,
  MetrikKpiStrip,
  MetrikLoadingState,
  MetrikNativeShareButton,
  MetrikPageHeader,
  MetrikPageShell,
  MetrikResponsiveSheet,
  MetrikScrollableTabsList,
  MetrikSectionCard,
  MetrikSegmentedBar,
  MetrikShareViewButton,
  MetrikVigenciaBar,
  Progress,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tabs,
  TabsContent,
  TabsTrigger,
  Textarea,
  METRIK_CHART_AXIS_TICK,
  METRIK_CHART_COLORS,
  METRIK_CHART_TOOLTIP_STYLE,
  cn,
  toast,
  type MetrikBadgeTone,
  type MetrikSegmentTone,
} from '@/components/ui/metrik-patterns';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownRight,
  ArrowUpRight,
  Award,
  BookOpen,
  Building2,
  CalendarClock,
  CheckCircle2,
  Clock,
  DollarSign,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Inbox,
  Info,
  Languages,
  Layers,
  PiggyBank,
  Plus,
  Receipt,
  TrendingUp,
  Type,
  Users,
  Wallet,
} from 'lucide-react';

const OperationalServiceInboxPanel = dynamic(
  () => import('@/components/OperationalServiceInboxPanel'),
  { loading: () => <MetrikLoadingState kpiCount={4} rows={5} /> },
);

/* ─── Tipos Extendidos ───────────────────────────────────────────────────── */

interface EnrichedTranslationOrder extends TranslationOrder {
  fee_cop_estimado?: number | null;
  investigador_estandarizado?: string | null;
  cedula?: string | null;
  docente_id?: string | null;
  orcid?: string | null;
  scopus_author_id?: string | null;
}

interface DocenteCompactOption {
  id: string;
  name: string;
  docId?: string | null;
  email?: string | null;
  faculty?: string | null;
  orcid?: string | null;
  scopusAuthorId?: string | null;
}

interface LedgerRow {
  key: string;
  date: string;
  kind: 'dep' | 'svc';
  ref: string;
  detail: string;
  sub: string;
  amount: number;
  balance: number;
  order?: EnrichedTranslationOrder;
}

interface YearClosingRow {
  y: string;
  opening: number;
  recharged: number;
  consumed: number;
  closing: number;
  count: number;
  current: boolean;
}

const ALLOWED_TABS = ['bandeja', 'deposito', 'dashboard', 'tabla'] as const;
type TabKey = (typeof ALLOWED_TABS)[number];

/* ─── Constantes de Dominio y Tokens Semánticos Metri-K ──────────────────── */

const SERVICES = [
  'Traducción + Edición',
  'Corrección de estilo',
  'Edición sustantiva',
  'Servicios varios',
] as const;

const STATUSES = ['Completado', 'En proceso', 'Cancelado'] as const;
const QUARTILES = ['Q1', 'Q2', 'Q3', 'Q4'] as const;
const LOW_BALANCE_USD = 10000;

const SERVICE_BADGE_TONE: Record<string, MetrikBadgeTone> = {
  'Traducción + Edición': 'primary',
  'Corrección de estilo': 'info',
  'Edición sustantiva': 'warning',
  'Servicios varios': 'accent',
};

const SERVICE_SEGMENT_TONE: Record<string, MetrikSegmentTone> = {
  'Traducción + Edición': 'primary',
  'Corrección de estilo': 'info',
  'Edición sustantiva': 'warning',
  'Servicios varios': 'danger',
};

const SERVICE_DOT_CLASS: Record<string, string> = {
  'Traducción + Edición': 'bg-primary',
  'Corrección de estilo': 'bg-info',
  'Edición sustantiva': 'bg-warning',
  'Servicios varios': 'bg-danger',
};

const SERVICE_CHART_COLOR: Record<string, string> = {
  'Traducción + Edición': METRIK_CHART_COLORS.teal,
  'Corrección de estilo': METRIK_CHART_COLORS.blue,
  'Edición sustantiva': METRIK_CHART_COLORS.amber,
  'Servicios varios': METRIK_CHART_COLORS.coral,
};

const STATUS_BADGE_TONE: Record<string, MetrikBadgeTone> = {
  Completado: 'success',
  'En proceso': 'info',
  Cancelado: 'danger',
  'Sin estado': 'neutral',
};

const QUARTILE_BADGE_TONE: Record<string, MetrikBadgeTone> = {
  Q1: 'success',
  Q2: 'info',
  Q3: 'warning',
  Q4: 'accent',
  'S/C': 'neutral',
};

const QUARTILE_SEGMENT_TONE: Record<string, MetrikSegmentTone> = {
  Q1: 'success',
  Q2: 'info',
  Q3: 'warning',
  Q4: 'danger',
  'S/C': 'neutral',
};

const QUARTILE_CHART_COLOR: Record<string, string> = {
  Q1: METRIK_CHART_COLORS.teal,
  Q2: METRIK_CHART_COLORS.blue,
  Q3: METRIK_CHART_COLORS.amber,
  Q4: METRIK_CHART_COLORS.coral,
  'S/C': METRIK_CHART_COLORS.slate,
};

/* ─── Utilidades de Formato y Normalización ──────────────────────────────── */

const usd = (n: number, digits = 0) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(n || 0);

const num = (n: number) => new Intl.NumberFormat('es-CO').format(n || 0);

const fmtDate = (d: string | null | undefined) => {
  if (!d) return '—';
  const parts = d.split('-').map(Number);
  if (parts.length < 3 || parts.some((p) => Number.isNaN(p))) return d;
  const [y, m, day] = parts;
  return new Date(y, m - 1, day).toLocaleDateString('es-CO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

const normText = (s?: string | null) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

const researcherKey = (name: string) =>
  name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\by equipo\b|\bequipo\b/g, '')
    .replace(/[^a-z\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .sort()
    .join(' ');

const shortFaculty = (f: string) =>
  normalizeUnisimonFaculty(f, '', { allowTransversal: true, fallback: f });

function getOrderYear(o: EnrichedTranslationOrder): number | null {
  if (o.year && Number.isFinite(o.year)) return o.year;
  if (o.confirmed_on) {
    const yr = Number(o.confirmed_on.slice(0, 4));
    return Number.isFinite(yr) && yr > 0 ? yr : null;
  }
  return null;
}

const truncateAxisLabel = (value: string, maxLen = 14) =>
  value.length > maxLen ? `${value.slice(0, maxLen - 1)}…` : value;

const EMPTY_ORDER = {
  assignment_number: '',
  service: 'Traducción + Edición',
  status: 'En proceso',
  confirmed_on: new Date().toISOString().slice(0, 10),
  delivered_on: '',
  word_count: '',
  fee_usd: '',
  requested_by: '',
  researcher_email: '',
  researcher_team: '',
  manuscript_title: '',
  journal: '',
  quartile: '',
  facultad: '',
  notes: '',
  charged_to_deposit: true,
};

function buildOrderShareText(
  order: EnrichedTranslationOrder,
  canSeeMoney: boolean,
): string {
  const lines = [
    `Encargo ENAGO ${order.assignment_number} (${order.status})`,
    `Servicio: ${order.service}`,
    `Investigador(es): ${order.investigador_estandarizado || order.researcher_team || order.researcher_email || 'Sin registrar'}`,
    order.manuscript_title ? `Manuscrito: ${order.manuscript_title}` : null,
    order.journal ? `Revista: ${order.journal}${order.quartile ? ` (${order.quartile})` : ''}` : null,
    order.facultad ? `Facultad: ${shortFaculty(order.facultad)}` : null,
    canSeeMoney
      ? `Valor: ${order.fee_usd ? usd(order.fee_usd, 2) : '—'} · Palabras: ${order.word_count ? num(order.word_count) : '—'}`
      : `Palabras: ${order.word_count ? num(order.word_count) : '—'}`,
    `Confirmado: ${fmtDate(order.confirmed_on)}${order.delivered_on ? ` · Entregado: ${fmtDate(order.delivered_on)}` : ''}`,
  ].filter(Boolean);
  return lines.join('\n');
}

/* ─── Página Principal ───────────────────────────────────────────────────── */

export default function TraduccionesPage() {
  const { accessLevel, profile, loading: authLoading } = useAuth();
  const canEdit = accessLevel('traducciones') === 'full';
  const isAdmin = isUnrestrictedAdminRole(profile?.role);
  const canSeeMoney =
    isAdmin || canViewProfessorFinancialInvestment(profile?.role, profile?.email);
  const supabase = useMemo(() => createClient(), []);

  /* Datos base */
  const [orders, setOrders] = useState<EnrichedTranslationOrder[]>([]);
  const [deposits, setDeposits] = useState<TranslationDeposit[]>([]);
  const [docentesOptions, setDocentesOptions] = useState<DocenteCompactOption[]>([]);
  const [source, setSource] = useState<'local' | 'supabase'>('supabase');
  const [loading, setLoading] = useState(true);

  /* Estado sincronizado con URL + prefiltrado RBAC derivado sin useEffect */
  const [userTab, setUserTab] = useState<'' | TabKey>(() =>
    readInitialUrlParam('tab', '' as '' | TabKey, ['', ...ALLOWED_TABS]),
  );
  const [userFaculty, setUserFaculty] = useState<string>(() =>
    readInitialUrlParam('fac', ''),
  );
  const [selectedYears, setSelectedYears] = useState<string[]>(() =>
    parseInitialVigenciaYears('year'),
  );
  const [selectedService, setSelectedService] = useState<string>(() =>
    readInitialUrlParam('srv', 'all'),
  );
  const [selectedQuartile, setSelectedQuartile] = useState<string>(() =>
    readInitialUrlParam('q', 'all'),
  );
  const [selectedStatus, setSelectedStatus] = useState<string>(() =>
    readInitialUrlParam('st', 'all'),
  );
  const [selectedRequester, setSelectedRequester] = useState<string>(() =>
    readInitialUrlParam('req', 'all'),
  );
  const [selectedResearcher, setSelectedResearcher] = useState<string>(() =>
    readInitialUrlParam('inv', 'all'),
  );

  const serializedYears = useMemo(
    () => serializeVigenciaYears(selectedYears, 'all'),
    [selectedYears],
  );
  const vigenciaLabel = useMemo(
    () => formatVigenciaSelectionLabel(selectedYears),
    [selectedYears],
  );

  const isFacultyEditor =
    (profile?.role === 'editor_revista' ||
      profile?.role === 'editor_libros' ||
      profile?.role === 'gestor_mentoria') &&
    Boolean(profile?.canonical_faculty);

  const rawResolvedTab: TabKey =
    userTab ||
    (authLoading && !profile
      ? 'deposito'
      : !canSeeMoney
        ? 'bandeja'
        : isFacultyEditor
          ? 'bandeja'
          : 'deposito');
  const activeTab: TabKey =
    !authLoading &&
    !canSeeMoney &&
    (rawResolvedTab === 'deposito' || rawResolvedTab === 'dashboard')
      ? 'bandeja'
      : rawResolvedTab;
  // Para perfiles operativos (!canSeeMoney) el histórico UNISIL ya viene filtrado por gestor (requested_by),
  // por lo que no se prefiltra por facultad actual para no ocultar encargos retrospectivos tramitados en otras unidades.
  const selectedFaculty: string =
    userFaculty ||
    (canSeeMoney && isFacultyEditor && profile?.canonical_faculty
      ? profile.canonical_faculty
      : 'all');

  const setActiveTab = useCallback((next: TabKey) => {
    setUserTab(next);
  }, []);

  const setSelectedFaculty = useCallback((next: string) => {
    setUserFaculty(next);
  }, []);

  useEffect(() => {
    if (authLoading) return;
    syncParamsToUrl(
      {
        tab: activeTab,
        year: serializeVigenciaYears(selectedYears, 'all'),
        fac: selectedFaculty,
        srv: selectedService,
        q: selectedQuartile,
        st: selectedStatus,
        req: selectedRequester,
        inv: selectedResearcher,
      },
      {
        tab: 'deposito',
        year: 'all',
        fac: 'all',
        srv: 'all',
        q: 'all',
        st: 'all',
        req: 'all',
        inv: 'all',
      },
    );
  }, [
    activeTab,
    selectedYears,
    selectedFaculty,
    selectedService,
    selectedQuartile,
    selectedStatus,
    selectedRequester,
    selectedResearcher,
    authLoading,
  ]);

  /* Vistas locales de sub-secciones */
  const [ledgerScope, setLedgerScope] = useState<'paquete' | 'todo'>('paquete');
  const [monthlyView, setMonthlyView] = useState<'estacional' | 'linea'>('estacional');

  /* Sheets y modales */
  const [selectedOrder, setSelectedOrder] = useState<EnrichedTranslationOrder | null>(null);
  const [showNewOrderModal, setShowNewOrderModal] = useState(false);
  const [showDepositModal, setShowDepositModal] = useState(false);
  const [orderForm, setOrderForm] = useState({ ...EMPTY_ORDER });
  const [depositForm, setDepositForm] = useState({
    deposit_date: new Date().toISOString().slice(0, 10),
    amount_usd: '',
    withholding_tax_usd: '0',
    notes: '',
  });
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);

  /* ─── Carga desde Cloud Store / Supabase ───────────────────────────────── */

  const myProfileEmail = profile?.email ?? '';
  const myProfileFullName = profile?.full_name ?? '';

  const fetchTraduccionesData = useCallback(async () => {
    try {
      const [cloudRes, docRes] = await Promise.all([
        fetch('/api/cloud-store?module=traducciones', { cache: 'no-store' }).catch(() => null),
        canSeeMoney
          ? fetch('/api/docentes?compact=1', { cache: 'no-store' }).catch(() => null)
          : Promise.resolve(null),
      ]);

      if (docRes && docRes.ok) {
        const dJson = (await docRes.json()) as { docentes?: DocenteCompactOption[] };
        if (Array.isArray(dJson.docentes)) {
          setDocentesOptions(dJson.docentes);
        }
      }

      if (cloudRes && cloudRes.ok) {
        const store = (await cloudRes.json()) as {
          orders?: Array<Record<string, unknown>>;
          deposits?: Array<Record<string, unknown>>;
        };
        if (Array.isArray(store.orders)) {
          const mappedOrders = store.orders.map((o) => ({
            ...(o as unknown as EnrichedTranslationOrder),
            fee_usd: Number(o.fee_usd) || 0,
          }));
          if (!canSeeMoney && !isAdmin) {
            const callerMember =
              resolveCanonicalTeamMember(myProfileEmail) ||
              resolveCanonicalTeamMember(myProfileFullName);
            const normFullName = normText(myProfileFullName);
            setOrders(
              mappedOrders.filter((o) => {
                const rawReq = (o.requested_by || '').trim();
                if (!rawReq) return false;
                const reqMember = resolveCanonicalTeamMember(rawReq);
                if (callerMember && reqMember) return callerMember.id === reqMember.id;
                if (callerMember) return false;
                return Boolean(normFullName && normText(rawReq) === normFullName);
              }),
            );
          } else {
            setOrders(mappedOrders);
          }
          setSource('supabase');
        }
        if (Array.isArray(store.deposits)) {
          setDeposits(
            store.deposits.map((d) => ({
              ...(d as unknown as TranslationDeposit),
              amount_usd: Number(d.amount_usd) || 0,
              withholding_tax_usd: Number(d.withholding_tax_usd) || 0,
              received_usd: Number(d.received_usd) || 0,
            })),
          );
        }
        return;
      }

      if (!canSeeMoney) {
        return;
      }

      const { data: oData, error: oErr } = await supabase
        .from('translation_orders')
        .select('*')
        .order('confirmed_on', { ascending: false });

      if (!oErr && oData && oData.length > 0) {
        setOrders(
          oData.map((o: Record<string, unknown>) => ({
            ...(o as unknown as EnrichedTranslationOrder),
            fee_usd: Number(o.fee_usd) || 0,
          })),
        );
        setSource('supabase');
      }

      const { data: dData, error: dErr } = await supabase
        .from('translation_deposits')
        .select('*')
        .order('deposit_date', { ascending: true });

      if (!dErr && dData && dData.length > 0) {
        setDeposits(
          dData.map((d: Record<string, unknown>) => ({
            ...(d as unknown as TranslationDeposit),
            amount_usd: Number(d.amount_usd) || 0,
            withholding_tax_usd: Number(d.withholding_tax_usd) || 0,
            received_usd: Number(d.received_usd) || 0,
          })),
        );
      }
    } catch {
      setSource('local');
    } finally {
      setLoading(false);
    }
  }, [supabase, canSeeMoney, isAdmin, myProfileEmail, myProfileFullName]);

  useEffect(() => {
    if (authLoading) return;
    const id = window.setTimeout(() => {
      void fetchTraduccionesData();
    }, 0);
    return () => window.clearTimeout(id);
  }, [authLoading, fetchTraduccionesData]);

  /* ─── Listas Derivadas y Conteos ───────────────────────────────────────── */

  const sortedOrders = useMemo(
    () =>
      [...orders].sort(
        (a, b) =>
          (b.confirmed_on || '').localeCompare(a.confirmed_on || '') ||
          b.assignment_number.localeCompare(a.assignment_number, undefined, { numeric: true }),
      ),
    [orders],
  );

  const { yearCountsMap, requesters, faculties, journals, researcherNameByKey } = useMemo(() => {
    const yCounts = new Map<number, number>();
    const reqSet = new Set<string>();
    const facSet = new Set<string>(OFFICIAL_UNISIMON_FACULTIES);
    const jrnSet = new Set<string>();
    const rNameMap = new Map<string, string>();

    for (const o of orders) {
      const orderYr = getOrderYear(o);
      if (orderYr) {
        yCounts.set(orderYr, (yCounts.get(orderYr) ?? 0) + 1);
      }
      if (o.requested_by) reqSet.add(o.requested_by);
      if (o.facultad) {
        facSet.add(normalizeUnisimonFaculty(o.facultad, '', { fallback: o.facultad }));
      }
      if (o.journal) jrnSet.add(o.journal);

      const label = o.investigador_estandarizado || o.researcher_team;
      if (label) {
        const rKey = researcherKey(label);
        if (rKey) {
          const current = rNameMap.get(rKey);
          if (o.investigador_estandarizado) {
            rNameMap.set(rKey, o.investigador_estandarizado);
          } else if (!current || label.length > current.length) {
            rNameMap.set(rKey, label);
          }
        }
      }
    }

    return {
      yearCountsMap: yCounts,
      requesters: Array.from(reqSet).sort(),
      faculties: Array.from(facSet),
      journals: Array.from(jrnSet).sort(),
      researcherNameByKey: rNameMap,
    };
  }, [orders]);

  const yearChipItems = useMemo(
    () =>
      buildVigenciaItemsFromCounts(yearCountsMap, orders.length, {
        alwaysIncludeYears: [2026],
      }),
    [orders.length, yearCountsMap],
  );

  const matchesOrderFilters = useCallback(
    (
      o: EnrichedTranslationOrder,
      omit?: 'service' | 'faculty' | 'researcher' | 'quartile',
    ): boolean => {
      if (!matchesVigenciaYear(getOrderYear(o), selectedYears)) return false;
      if (omit !== 'service' && selectedService !== 'all' && o.service !== selectedService) {
        return false;
      }
      if (selectedStatus !== 'all' && o.status !== selectedStatus) return false;
      if (selectedRequester !== 'all' && o.requested_by !== selectedRequester) return false;
      if (omit !== 'faculty' && selectedFaculty !== 'all') {
        const canonFac = o.facultad
          ? normalizeUnisimonFaculty(o.facultad, '', { fallback: o.facultad })
          : '';
        if (canonFac !== (selectedFaculty === 'none' ? '' : selectedFaculty)) return false;
      }
      if (
        omit !== 'quartile' &&
        selectedQuartile !== 'all' &&
        (o.quartile || 'S/C') !== selectedQuartile
      ) {
        return false;
      }
      if (omit !== 'researcher' && selectedResearcher !== 'all') {
        const label = o.investigador_estandarizado || o.researcher_team || '';
        if (!label || researcherKey(label) !== selectedResearcher) return false;
      }
      return true;
    },
    [
      selectedYears,
      selectedService,
      selectedStatus,
      selectedRequester,
      selectedFaculty,
      selectedQuartile,
      selectedResearcher,
    ],
  );

  const filteredOrders = useMemo(
    () => sortedOrders.filter((o) => matchesOrderFilters(o)),
    [sortedOrders, matchesOrderFilters],
  );

  const hasActiveFilters =
    selectedYears.length > 0 ||
    selectedFaculty !== 'all' ||
    selectedService !== 'all' ||
    selectedQuartile !== 'all' ||
    selectedStatus !== 'all' ||
    selectedRequester !== 'all' ||
    selectedResearcher !== 'all';

  const resetFilters = useCallback(() => {
    setSelectedYears([]);
    setSelectedFaculty('all');
    setSelectedService('all');
    setSelectedQuartile('all');
    setSelectedStatus('all');
    setSelectedRequester('all');
    setSelectedResearcher('all');
  }, [setSelectedFaculty]);

  /* ─── Conciliación Financiera del Depósito Prepagado (USD) ─────────────── */

  const balance = useMemo(() => {
    let dep = 0;
    for (const d of deposits) {
      dep += Number(d.received_usd) || 0;
    }
    let used = 0;
    let latest = '';
    for (const o of orders) {
      if (o.charged_to_deposit) {
        used += Number(o.fee_usd) || 0;
      }
      if (o.confirmed_on && o.confirmed_on > latest) {
        latest = o.confirmed_on;
      }
    }
    const available = dep - used;

    const ref = latest ? new Date(latest) : new Date();
    const from = new Date(ref);
    from.setFullYear(from.getFullYear() - 1);
    let last12 = 0;
    for (const o of orders) {
      if (o.charged_to_deposit && o.confirmed_on && new Date(o.confirmed_on) > from) {
        last12 += o.fee_usd;
      }
    }
    const monthlyBurn = last12 / 12;
    const monthsLeft = monthlyBurn > 0 ? available / monthlyBurn : Infinity;

    return {
      deposits: Math.round(dep * 100) / 100,
      utilized: Math.round(used * 100) / 100,
      available: Math.round(available * 100) / 100,
      pctUsed: dep > 0 ? Math.round((used / dep) * 100) : 0,
      monthlyBurn,
      monthsLeft,
      last12,
    };
  }, [orders, deposits]);

  const packageInfo = useMemo(() => {
    const deps = [...deposits].sort((a, b) => a.deposit_date.localeCompare(b.deposit_date));
    const last = deps[deps.length - 1];
    if (!last) return null;

    const charged = orders.filter((o) => o.charged_to_deposit && (Number(o.fee_usd) || 0) > 0);
    const prevDeposits = deps
      .slice(0, -1)
      .reduce((a, d) => a + (Number(d.received_usd) || 0), 0);
    const usedBefore = charged
      .filter((o) => (o.confirmed_on || '') < last.deposit_date)
      .reduce((a, o) => a + Number(o.fee_usd), 0);
    const since = charged
      .filter((o) => (o.confirmed_on || '') >= last.deposit_date)
      .sort(
        (a, b) =>
          (b.confirmed_on || '').localeCompare(a.confirmed_on || '') ||
          b.assignment_number.localeCompare(a.assignment_number, undefined, { numeric: true }),
      );

    const carry = Math.round((prevDeposits - usedBefore) * 100) / 100;
    const received = Number(last.received_usd) || 0;
    const startBalance = received + carry;
    const consumed = Math.round(since.reduce((a, o) => a + Number(o.fee_usd), 0) * 100) / 100;
    const remaining = Math.round((startBalance - consumed) * 100) / 100;
    const now = new Date();
    const months = Math.max(
      1,
      (now.getTime() - new Date(`${last.deposit_date}T00:00:00`).getTime()) / (86400000 * 30.44),
    );
    const monthlyAvg = consumed / months;
    const monthsLeft = monthlyAvg > 0 ? Math.max(0, remaining / monthlyAvg) : Infinity;
    const exhaust = Number.isFinite(monthsLeft)
      ? new Date(now.getTime() + monthsLeft * 30.44 * 86400000)
      : null;

    return {
      last,
      received,
      carry,
      startBalance,
      consumed,
      remaining,
      count: since.length,
      pct:
        startBalance > 0
          ? Math.min(100, Math.round(((startBalance - remaining) / startBalance) * 1000) / 10)
          : 100,
      monthlyAvg,
      monthsLeft,
      exhaustLabel: exhaust
        ? exhaust.toLocaleDateString('es-CO', { month: 'long', year: 'numeric' })
        : null,
      lastOrder: since[0] || null,
    };
  }, [orders, deposits]);

  const yearInfo = useMemo(() => {
    if (selectedYears.length === 0) return null;

    const today = new Date();
    const currentCalendarYear = today.getFullYear();
    const MONTHS = [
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
    const charged = orders.filter(
      (o) => o.charged_to_deposit && (Number(o.fee_usd) || 0) > 0 && Boolean(o.confirmed_on),
    );
    const sumDep = (arr: TranslationDeposit[]) =>
      arr.reduce((a, d) => a + (Number(d.received_usd) || 0), 0);
    const sumFee = (arr: EnrichedTranslationOrder[]) =>
      arr.reduce((a, o) => a + Number(o.fee_usd), 0);
    const r2 = (n: number) => Math.round(n * 100) / 100;

    // Caso 1: un único año individual explícito (ej. '2026', '2025')
    if (selectedYears.length === 1 && selectedYears[0] !== VIGENCIA_LE_2019) {
      const y = selectedYears[0];
      const start = `${y}-01-01`;
      const end = `${y}-12-31`;
      const isCurrent = parseInt(y, 10) === currentCalendarYear;

      const opening = r2(
        sumDep(deposits.filter((d) => d.deposit_date < start)) -
          sumFee(charged.filter((o) => (o.confirmed_on as string) < start)),
      );
      const yDeps = deposits
        .filter((d) => d.deposit_date >= start && d.deposit_date <= end)
        .sort((a, b) => a.deposit_date.localeCompare(b.deposit_date));
      const yOrders = charged.filter(
        (o) => (o.confirmed_on as string) >= start && (o.confirmed_on as string) <= end,
      );
      const recharged = r2(sumDep(yDeps));
      const consumed = r2(sumFee(yOrders));
      const closing = r2(opening + recharged - consumed);
      const availableInYear = opening + recharged;

      const lastMonth = isCurrent ? today.getMonth() : 11;
      const { monthly } = MONTHS.slice(0, lastMonth + 1).reduce<{
        running: number;
        monthly: Array<{
          mes: string;
          consumo: number;
          recarga: number;
          saldo: number;
          servicios: number;
        }>;
      }>(
        (acc, mes, i) => {
          const k = `${y}-${String(i + 1).padStart(2, '0')}`;
          const rec = sumDep(yDeps.filter((d) => d.deposit_date.startsWith(k)));
          const os = yOrders.filter((o) => (o.confirmed_on as string).startsWith(k));
          const con = sumFee(os);
          const nextRunning = acc.running + rec - con;
          return {
            running: nextRunning,
            monthly: [
              ...acc.monthly,
              {
                mes,
                consumo: Math.round(con),
                recarga: Math.round(rec),
                saldo: Math.round(nextRunning),
                servicios: os.length,
              },
            ],
          };
        },
        { running: opening, monthly: [] },
      );

      const peak = monthly.reduce(
        (m, r) => (r.consumo > (m?.consumo ?? 0) ? r : m),
        null as null | (typeof monthly)[number],
      );
      const activeMonths = Math.max(1, monthly.length);
      const pkg =
        [...deposits]
          .filter((d) => d.deposit_date <= end)
          .sort((a, b) => b.deposit_date.localeCompare(a.deposit_date))[0] || null;

      return {
        y,
        isMulti: false,
        isCurrent,
        opening,
        recharged,
        consumed,
        closing,
        yDeps,
        count: yOrders.length,
        pct:
          availableInYear > 0
            ? Math.min(100, Math.round((consumed / availableInYear) * 1000) / 10)
            : 100,
        monthly,
        peak,
        monthlyAvg: consumed / activeMonths,
        pkg,
        closeLabel: isCurrent
          ? `Saldo a la fecha (${fmtDate(today.toISOString().slice(0, 10))})`
          : `Saldo al cierre de ${y}`,
      };
    }

    // Caso 2: múltiples años seleccionados (o corte histórico <= 2019)
    const label = formatVigenciaSelectionLabel(selectedYears);
    const concreteYearsSet = new Set<number>();
    for (const token of selectedYears) {
      if (token === VIGENCIA_LE_2019) {
        for (const d of deposits) {
          const dy = d.year || Number(d.deposit_date.slice(0, 4));
          if (Number.isFinite(dy) && dy > 0 && dy <= 2019) concreteYearsSet.add(dy);
        }
        for (const o of charged) {
          const oy = getOrderYear(o);
          if (oy && oy <= 2019) concreteYearsSet.add(oy);
        }
        if (concreteYearsSet.size === 0) concreteYearsSet.add(2019);
      } else {
        const numY = parseInt(token, 10);
        if (Number.isFinite(numY) && numY > 0) concreteYearsSet.add(numY);
      }
    }
    const sortedConcreteYears = Array.from(concreteYearsSet).sort((a, b) => a - b);
    const minYear = sortedConcreteYears[0] ?? currentCalendarYear;
    const maxYear = sortedConcreteYears[sortedConcreteYears.length - 1] ?? currentCalendarYear;
    const minStart = selectedYears.includes(VIGENCIA_LE_2019)
      ? '0000-01-01'
      : `${minYear}-01-01`;
    const maxEnd = `${maxYear}-12-31`;
    const isCurrent = sortedConcreteYears.includes(currentCalendarYear);

    const opening = r2(
      sumDep(deposits.filter((d) => d.deposit_date < minStart)) -
        sumFee(charged.filter((o) => (o.confirmed_on as string) < minStart)),
    );
    const yDeps = deposits
      .filter((d) =>
        matchesVigenciaYear(d.year || Number(d.deposit_date.slice(0, 4)), selectedYears),
      )
      .sort((a, b) => a.deposit_date.localeCompare(b.deposit_date));
    const yOrders = charged.filter((o) => matchesVigenciaYear(getOrderYear(o), selectedYears));

    const recharged = r2(sumDep(yDeps));
    const consumed = r2(sumFee(yOrders));
    const closing = r2(
      sumDep(deposits.filter((d) => d.deposit_date <= maxEnd)) -
        sumFee(charged.filter((o) => (o.confirmed_on as string) <= maxEnd)),
    );
    const availableInYear = opening + recharged;

    const monthly: Array<{
      mes: string;
      consumo: number;
      recarga: number;
      saldo: number;
      servicios: number;
    }> = [];

    for (const yr of sortedConcreteYears) {
      let running =
        sumDep(deposits.filter((d) => d.deposit_date < `${yr}-01-01`)) -
        sumFee(charged.filter((o) => (o.confirmed_on as string) < `${yr}-01-01`));
      const lastM = yr === currentCalendarYear ? today.getMonth() : 11;
      for (let i = 0; i <= lastM; i++) {
        const k = `${yr}-${String(i + 1).padStart(2, '0')}`;
        const rec = sumDep(yDeps.filter((d) => d.deposit_date.startsWith(k)));
        const os = yOrders.filter((o) => (o.confirmed_on as string).startsWith(k));
        const con = sumFee(os);
        running = running + rec - con;
        monthly.push({
          mes: `${MONTHS[i]} ${String(yr).slice(2)}`,
          consumo: Math.round(con),
          recarga: Math.round(rec),
          saldo: Math.round(running),
          servicios: os.length,
        });
      }
    }

    const peak = monthly.reduce(
      (m, r) => (r.consumo > (m?.consumo ?? 0) ? r : m),
      null as null | (typeof monthly)[number],
    );
    const activeMonths = Math.max(1, monthly.length);
    const pkg =
      [...deposits]
        .filter((d) => d.deposit_date <= maxEnd)
        .sort((a, b) => b.deposit_date.localeCompare(a.deposit_date))[0] || null;

    return {
      y: label,
      isMulti: true,
      isCurrent,
      opening,
      recharged,
      consumed,
      closing,
      yDeps,
      count: yOrders.length,
      pct:
        availableInYear > 0
          ? Math.min(100, Math.round((consumed / availableInYear) * 1000) / 10)
          : 100,
      monthly,
      peak,
      monthlyAvg: consumed / activeMonths,
      pkg,
      closeLabel: isCurrent
        ? `Saldo a la fecha (${fmtDate(today.toISOString().slice(0, 10))})`
        : `Saldo al cierre de ${maxYear}`,
    };
  }, [selectedYears, orders, deposits]);

  const yearClosings = useMemo<YearClosingRow[]>(() => {
    const charged = orders.filter(
      (o) => o.charged_to_deposit && (Number(o.fee_usd) || 0) > 0 && o.confirmed_on,
    );
    const years = Array.from(
      new Set([
        ...deposits.map((d) => d.deposit_date.slice(0, 4)),
        ...charged.map((o) => (o.confirmed_on as string).slice(0, 4)),
      ]),
    ).sort();
    const nowY = String(new Date().getFullYear());
    const r2 = (n: number) => Math.round(n * 100) / 100;

    const { rows } = years.reduce<{ running: number; rows: YearClosingRow[] }>(
      (acc, y) => {
        const recharged = deposits
          .filter((d) => d.deposit_date.startsWith(y))
          .reduce((a, d) => a + (Number(d.received_usd) || 0), 0);
        const os = charged.filter((o) => (o.confirmed_on as string).startsWith(y));
        const consumed = os.reduce((a, o) => a + Number(o.fee_usd), 0);
        const opening = acc.running;
        const closing = opening + recharged - consumed;
        return {
          running: closing,
          rows: [
            ...acc.rows,
            {
              y,
              opening: r2(opening),
              recharged: r2(recharged),
              consumed: r2(consumed),
              closing: r2(closing),
              count: os.length,
              current: y === nowY,
            },
          ],
        };
      },
      { running: 0, rows: [] },
    );

    return rows.reverse();
  }, [orders, deposits]);

  const reversedDeposits = useMemo(
    () => [...deposits].sort((a, b) => b.deposit_date.localeCompare(a.deposit_date)),
    [deposits],
  );

  const ledger = useMemo<LedgerRow[]>(() => {
    const events: Array<Omit<LedgerRow, 'balance'>> = [
      ...deposits.map((d) => ({
        key: `d-${d.id}`,
        date: d.deposit_date,
        kind: 'dep' as const,
        ref: 'Recarga ENAGO',
        detail: d.notes || 'Compra de paquete prepagado',
        sub: d.withholding_tax_usd ? `Retención ${usd(d.withholding_tax_usd, 2)}` : '',
        amount: Number(d.received_usd) || 0,
      })),
      ...orders
        .filter((o) => o.charged_to_deposit && (Number(o.fee_usd) || 0) > 0)
        .map((o) => ({
          key: `o-${o.id}`,
          date: o.confirmed_on || '',
          kind: 'svc' as const,
          ref: o.assignment_number,
          detail:
            o.investigador_estandarizado ||
            o.researcher_team ||
            o.researcher_email ||
            'Investigador sin registrar',
          sub: [o.service, o.word_count ? `${num(o.word_count)} palabras` : '']
            .filter(Boolean)
            .join(' · '),
          amount: -Number(o.fee_usd),
          order: o,
        })),
    ].sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        (a.kind === b.kind
          ? a.ref.localeCompare(b.ref, undefined, { numeric: true })
          : a.kind === 'dep'
            ? -1
            : 1),
    );

    const { rows } = events.reduce<{ running: number; rows: LedgerRow[] }>(
      (acc, e) => {
        const nextRunning = acc.running + e.amount;
        return {
          running: nextRunning,
          rows: [...acc.rows, { ...e, balance: Math.round(nextRunning * 100) / 100 }],
        };
      },
      { running: 0, rows: [] },
    );

    return rows.reverse();
  }, [orders, deposits]);

  const ledgerRows = useMemo(
    () =>
      selectedYears.length > 0
        ? ledger.filter((r) =>
            matchesVigenciaYear(r.date ? Number(r.date.slice(0, 4)) : null, selectedYears),
          )
        : ledgerScope === 'paquete' && packageInfo
          ? ledger.filter((r) => r.date >= packageInfo.last.deposit_date)
          : ledger,
    [ledger, ledgerScope, packageInfo, selectedYears],
  );

  /* ─── Indicadores Reactivos y Series Analíticas ────────────────────────── */

  const stats = useMemo(() => {
    let activeCount = 0;
    let totalUSD = 0;
    let pricedCount = 0;
    let pricedWords = 0;
    let pricedUSD = 0;
    let totalWords = 0;
    let taSum = 0;
    let taCount = 0;
    let inProgress = 0;
    let withArticle = 0;
    let withQuartile = 0;
    let highImpact = 0;
    const researcherSet = new Set<string>();

    for (const o of filteredOrders) {
      if (o.status === 'En proceso') inProgress++;
      if (o.status === 'Cancelado') continue;

      activeCount++;
      totalUSD += o.fee_usd || 0;
      totalWords += o.word_count || 0;

      if (o.fee_usd > 0 && o.word_count) {
        pricedCount++;
        pricedWords += o.word_count;
        pricedUSD += o.fee_usd;
      }
      if (o.turnaround_days != null && o.turnaround_days >= 0 && o.turnaround_days < 120) {
        taSum += o.turnaround_days;
        taCount++;
      }
      const rKey = o.researcher_team
        ? researcherKey(o.researcher_team)
        : o.researcher_email || '';
      if (rKey) researcherSet.add(rKey);
      if (o.manuscript_title) withArticle++;
      if (o.quartile) {
        withQuartile++;
        if (o.quartile === 'Q1' || o.quartile === 'Q2') highImpact++;
      }
    }

    return {
      totalOrders: activeCount,
      totalUSD: Math.round(totalUSD * 100) / 100,
      totalWords,
      avgCostPerWord: pricedWords > 0 ? Number((pricedUSD / pricedWords).toFixed(4)) : 0,
      avgTicket: pricedCount > 0 ? pricedUSD / pricedCount : 0,
      avgTurnaround: taCount > 0 ? Math.round(taSum / taCount) : 0,
      avgWords: activeCount > 0 ? Math.round(totalWords / activeCount) : 0,
      inProgress,
      researchers: researcherSet.size,
      withArticle,
      highImpact,
      highImpactPct: withQuartile > 0 ? Math.round((highImpact / withQuartile) * 100) : 0,
      withQuartile,
    };
  }, [filteredOrders]);

  const yearlyTrend = useMemo(() => {
    const map = new Map<number, { year: string; encargos: number; usd: number; palabrasK: number }>();
    for (const o of orders) {
      if (!o.year || o.status === 'Cancelado') continue;
      const entry = map.get(o.year) ?? { year: String(o.year), encargos: 0, usd: 0, palabrasK: 0 };
      entry.encargos++;
      entry.usd += o.fee_usd || 0;
      entry.palabrasK += (o.word_count || 0) / 1000;
      map.set(o.year, entry);
    }
    return Array.from(map.values())
      .sort((a, b) => a.year.localeCompare(b.year))
      .map((r) => ({ ...r, usd: Math.round(r.usd), palabrasK: Math.round(r.palabrasK) }));
  }, [orders]);

  const monthlyTrend = useMemo(() => {
    const MONTHS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
    const pad = (n: number) => String(n).padStart(2, '0');
    const act = orders.filter(
      (o) =>
        o.status !== 'Cancelado' &&
        Boolean(o.confirmed_on) &&
        matchesVigenciaYear(getOrderYear(o), selectedYears),
    );
    if (act.length === 0) return null;

    const years = Array.from(
      new Set(act.map((o) => (o.confirmed_on as string).slice(0, 4))),
    ).sort();
    const first = act
      .reduce((m, o) => ((o.confirmed_on as string) < m ? (o.confirmed_on as string) : m), '9999')
      .slice(0, 7);
    const today = new Date();
    const currentCalendarYear = today.getFullYear();
    const nowYM = `${currentCalendarYear}-${pad(today.getMonth() + 1)}`;
    const byYM: Record<string, { n: number; usd: number }> = {};

    for (const o of act) {
      const k = (o.confirmed_on as string).slice(0, 7);
      byYM[k] ??= { n: 0, usd: 0 };
      byYM[k].n++;
      byYM[k].usd += o.fee_usd || 0;
    }

    const seasonal = MONTHS.map((mes, i) => {
      const row: Record<string, number | string> = { mes };
      let total = 0;
      let usdT = 0;
      let elapsed = 0;
      for (const y of years) {
        const ym = `${y}-${pad(i + 1)}`;
        const v = byYM[ym];
        row[y] = v?.n || 0;
        total += v?.n || 0;
        usdT += v?.usd || 0;
        if (ym >= first && ym <= nowYM) elapsed++;
      }
      row.total = total;
      row.usd = Math.round(usdT);
      row.promedio = elapsed ? Number((total / elapsed).toFixed(1)) : 0;
      row.elapsed = elapsed;
      return row;
    });

    const timeline: Array<{ mes: string; encargos: number; usd: number; media3: number }> = [];
    if (selectedYears.length === 0) {
      let [cy, cm] = first.split('-').map(Number);
      while (`${cy}-${pad(cm)}` <= nowYM) {
        const k = `${cy}-${pad(cm)}`;
        timeline.push({
          mes: `${MONTHS[cm - 1]} ${String(cy).slice(2)}`,
          encargos: byYM[k]?.n || 0,
          usd: Math.round(byYM[k]?.usd || 0),
          media3: 0,
        });
        cm++;
        if (cm > 12) {
          cm = 1;
          cy++;
        }
      }
    } else {
      for (const yStr of years) {
        const cy = Number(yStr);
        const lastM = cy === currentCalendarYear ? today.getMonth() + 1 : 12;
        for (let cm = 1; cm <= lastM; cm++) {
          const k = `${yStr}-${pad(cm)}`;
          timeline.push({
            mes: `${MONTHS[cm - 1]} ${yStr.slice(2)}`,
            encargos: byYM[k]?.n || 0,
            usd: Math.round(byYM[k]?.usd || 0),
            media3: 0,
          });
        }
      }
    }

    timeline.forEach((r, i) => {
      const win = timeline.slice(Math.max(0, i - 2), i + 1);
      r.media3 = Number((win.reduce((a, x) => a + x.encargos, 0) / win.length).toFixed(1));
    });

    const ranked = [...seasonal].sort((a, b) => (b.total as number) - (a.total as number));
    const totalN = seasonal.reduce((a, r) => a + (r.total as number), 0);
    const QNAMES = ['Ene–Mar', 'Abr–Jun', 'Jul–Sep', 'Oct–Dic'];
    const quarters = QNAMES.map((name, q) => ({
      name,
      n: seasonal.slice(q * 3, q * 3 + 3).reduce((a, r) => a + (r.total as number), 0),
    }));
    const topQ = [...quarters].sort((a, b) => b.n - a.n)[0];
    const activeMonths = timeline.filter((r) => r.encargos > 0).length;

    return {
      years,
      seasonal,
      timeline,
      totalN,
      peak: ranked[0],
      low: [...ranked].reverse().find((r) => (r.elapsed as number) > 0) || null,
      top3: ranked.slice(0, 3).filter((r) => (r.total as number) > 0),
      topQ,
      topQPct: totalN ? Math.round((topQ.n / totalN) * 100) : 0,
      avgPerMonth: timeline.length ? totalN / timeline.length : 0,
      activeMonths,
    };
  }, [orders, selectedYears]);

  const serviceData = useMemo(() => {
    const map: Record<
      string,
      { name: string; value: number; usd: number; words: number; pricedWords: number; pricedUsd: number }
    > = {};
    for (const o of filteredOrders) {
      if (o.status === 'Cancelado') continue;
      map[o.service] ??= {
        name: o.service,
        value: 0,
        usd: 0,
        words: 0,
        pricedWords: 0,
        pricedUsd: 0,
      };
      const m = map[o.service];
      m.value++;
      m.usd += o.fee_usd;
      m.words += o.word_count || 0;
      if (o.fee_usd > 0 && o.word_count) {
        m.pricedWords += o.word_count;
        m.pricedUsd += o.fee_usd;
      }
    }
    return Object.values(map)
      .sort((a, b) => b.value - a.value)
      .map((s) => ({
        ...s,
        color: SERVICE_CHART_COLOR[s.name] || METRIK_CHART_COLORS.slate,
        centsPerWord: s.pricedWords
          ? Number(((s.pricedUsd / s.pricedWords) * 100).toFixed(2))
          : 0,
      }));
  }, [filteredOrders]);

  /* Datos para tarjetas Cross-Filter (mantienen las opciones del corte para conmutar en 1 clic) */
  const serviceCrossFilterRows = useMemo(() => {
    const map = new Map<string, { name: string; value: number; usd: number; words: number; pricedWords: number; pricedUsd: number }>();
    for (const o of sortedOrders) {
      if (o.status === 'Cancelado' || !matchesOrderFilters(o, 'service')) continue;
      const entry = map.get(o.service) ?? {
        name: o.service,
        value: 0,
        usd: 0,
        words: 0,
        pricedWords: 0,
        pricedUsd: 0,
      };
      entry.value++;
      entry.usd += o.fee_usd;
      entry.words += o.word_count || 0;
      if (o.fee_usd > 0 && o.word_count) {
        entry.pricedWords += o.word_count;
        entry.pricedUsd += o.fee_usd;
      }
      map.set(o.service, entry);
    }
    const list = Array.from(map.values()).sort((a, b) => b.value - a.value);
    const total = list.reduce((a, x) => a + x.value, 0) || 1;
    return list.map((s) => {
      const cents = s.pricedWords
        ? Number(((s.pricedUsd / s.pricedWords) * 100).toFixed(2))
        : 0;
      return {
        id: s.name,
        label: s.name,
        primaryMetric: `${s.value} (${usd(s.usd)})`,
        secondaryLeft: `${num(s.words)} palabras`,
        secondaryRight: cents > 0 ? `${cents} ¢/pal.` : `${Math.round((s.value / total) * 100)}%`,
        sharePct: (s.value / total) * 100,
        tone: SERVICE_SEGMENT_TONE[s.name] ?? 'primary',
      };
    });
  }, [sortedOrders, matchesOrderFilters]);

  const researcherCrossFilterRows = useMemo(() => {
    const map = new Map<
      string,
      { key: string; name: string; count: number; usd: number; q12: number; faculty: string | null }
    >();
    for (const o of sortedOrders) {
      if (o.status === 'Cancelado' || !matchesOrderFilters(o, 'researcher')) continue;
      const label = o.investigador_estandarizado || o.researcher_team;
      if (!label) continue;
      const k = researcherKey(label);
      if (!k) continue;
      const entry = map.get(k) ?? {
        key: k,
        name: label,
        count: 0,
        usd: 0,
        q12: 0,
        faculty: null,
      };
      if (o.investigador_estandarizado) entry.name = o.investigador_estandarizado;
      else if (label.length > entry.name.length) entry.name = label;
      entry.count++;
      entry.usd += o.fee_usd;
      if (o.quartile === 'Q1' || o.quartile === 'Q2') entry.q12++;
      if (!entry.faculty && o.facultad) entry.faculty = o.facultad;
      map.set(k, entry);
    }
    const list = Array.from(map.values())
      .sort((a, b) => b.count - a.count || b.usd - a.usd)
      .slice(0, 10);
    const maxCount = list[0]?.count || 1;
    return list.map((r) => ({
      id: r.key,
      label: r.name,
      primaryMetric: `${r.count} · ${usd(r.usd)}`,
      secondaryLeft: r.faculty ? shortFaculty(r.faculty) : 'Sin facultad asignada',
      secondaryRight: r.q12 > 0 ? `${r.q12} en Q1/Q2` : undefined,
      sharePct: (r.count / maxCount) * 100,
      tone: 'primary' as MetrikSegmentTone,
    }));
  }, [sortedOrders, matchesOrderFilters]);

  const facultyCrossFilterRows = useMemo(() => {
    const map = new Map<string, { name: string; count: number; usd: number }>();
    for (const o of sortedOrders) {
      if (o.status === 'Cancelado' || !o.facultad || !matchesOrderFilters(o, 'faculty')) continue;
      const canon = normalizeUnisimonFaculty(o.facultad, '', {
        allowTransversal: true,
        fallback: o.facultad,
      });
      const entry = map.get(canon) ?? { name: canon, count: 0, usd: 0 };
      entry.count++;
      entry.usd += o.fee_usd;
      map.set(canon, entry);
    }
    const list = Array.from(map.values()).sort((a, b) => b.count - a.count);
    const total = list.reduce((a, x) => a + x.count, 0) || 1;
    return list.map((f) => ({
      id: f.name,
      label: f.name,
      primaryMetric: `${f.count} (${usd(f.usd)})`,
      secondaryLeft: `${Math.round((f.count / total) * 100)}% de encargos con facultad`,
      secondaryRight: `Prom. ${usd(f.count > 0 ? f.usd / f.count : 0)}`,
      sharePct: (f.count / total) * 100,
      tone: 'info' as MetrikSegmentTone,
    }));
  }, [sortedOrders, matchesOrderFilters]);

  const quartileCrossFilterRows = useMemo(() => {
    const map = new Map<string, { name: string; value: number; usd: number }>();
    for (const o of sortedOrders) {
      if (
        o.status === 'Cancelado' ||
        (!o.manuscript_title && !o.quartile) ||
        !matchesOrderFilters(o, 'quartile')
      ) {
        continue;
      }
      const k = o.quartile || 'S/C';
      const entry = map.get(k) ?? { name: k, value: 0, usd: 0 };
      entry.value++;
      entry.usd += o.fee_usd;
      map.set(k, entry);
    }
    const ordered = ['Q1', 'Q2', 'Q3', 'Q4', 'S/C']
      .map((k) => map.get(k))
      .filter((item): item is { name: string; value: number; usd: number } => Boolean(item));
    const total = ordered.reduce((a, x) => a + x.value, 0) || 1;
    return ordered.map((q) => ({
      id: q.name,
      label: q.name === 'S/C' ? 'Sin cuartil reportado (S/C)' : `Cuartil ${q.name}`,
      primaryMetric: `${q.value} (${usd(q.usd)})`,
      secondaryLeft: `${Math.round((q.value / total) * 100)}% de manuscritos`,
      secondaryRight: `Prom. ${usd(q.value > 0 ? q.usd / q.value : 0)}`,
      sharePct: (q.value / total) * 100,
      tone: QUARTILE_SEGMENT_TONE[q.name] ?? 'neutral',
    }));
  }, [sortedOrders, matchesOrderFilters]);

  const topRequesters = useMemo(() => {
    const map: Record<string, { name: string; count: number; usd: number; words: number }> = {};
    for (const o of filteredOrders) {
      if (o.status === 'Cancelado') continue;
      const k = o.requested_by || 'Sin registrar';
      map[k] ??= { name: k, count: 0, usd: 0, words: 0 };
      map[k].count++;
      map[k].usd += o.fee_usd;
      map[k].words += o.word_count || 0;
    }
    return Object.values(map)
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
  }, [filteredOrders]);

  const quartileData = useMemo(() => {
    const map: Record<string, { name: string; value: number; usd: number }> = {};
    for (const o of filteredOrders) {
      if (o.status === 'Cancelado' || (!o.manuscript_title && !o.quartile)) continue;
      const k = o.quartile || 'S/C';
      map[k] ??= { name: k, value: 0, usd: 0 };
      map[k].value++;
      map[k].usd += o.fee_usd;
    }
    return ['Q1', 'Q2', 'Q3', 'Q4', 'S/C']
      .filter((k) => Boolean(map[k]))
      .map((k) => ({ ...map[k], color: QUARTILE_CHART_COLOR[k] || METRIK_CHART_COLORS.slate }));
  }, [filteredOrders]);

  const facultyData = useMemo(() => {
    const map: Record<string, { name: string; short: string; count: number; usd: number }> = {};
    for (const o of filteredOrders) {
      if (o.status === 'Cancelado' || !o.facultad) continue;
      const canon = normalizeUnisimonFaculty(o.facultad, '', {
        allowTransversal: true,
        fallback: o.facultad,
      });
      map[canon] ??= { name: canon, short: canon, count: 0, usd: 0 };
      map[canon].count++;
      map[canon].usd += o.fee_usd;
    }
    return Object.values(map)
      .sort((a, b) => b.count - a.count)
      .map((f) => ({ ...f, usd: Math.round(f.usd) }));
  }, [filteredOrders]);

  const balanceTimeline = useMemo(() => {
    const events: Array<{ date: string; delta: number }> = [
      ...deposits.map((d) => ({ date: d.deposit_date, delta: Number(d.received_usd) || 0 })),
      ...orders
        .filter((o) => o.charged_to_deposit && o.confirmed_on)
        .map((o) => ({ date: o.confirmed_on as string, delta: -o.fee_usd })),
    ].sort((a, b) => a.date.localeCompare(b.date));

    const { monthly } = events.reduce<{
      running: number;
      monthly: Record<string, { mes: string; saldo: number; consumo: number; deposito: number }>;
    }>(
      (acc, e) => {
        const nextRunning = acc.running + e.delta;
        const k = e.date.slice(0, 7);
        const prevMonth = acc.monthly[k] ?? { mes: k, saldo: 0, consumo: 0, deposito: 0 };
        return {
          running: nextRunning,
          monthly: {
            ...acc.monthly,
            [k]: {
              mes: k,
              saldo: Math.round(nextRunning),
              consumo: prevMonth.consumo + (e.delta < 0 ? -e.delta : 0),
              deposito: prevMonth.deposito + (e.delta > 0 ? e.delta : 0),
            },
          },
        };
      },
      { running: 0, monthly: {} },
    );

    return Object.values(monthly).map((m) => ({ ...m, consumo: Math.round(m.consumo) }));
  }, [orders, deposits]);

  /* ─── Funciones de Búsqueda Diferida para MetrikDataTable ──────────────── */

  const orderSearchFn = useCallback((o: EnrichedTranslationOrder, query: string): boolean => {
    const tokens = normText(query).split(' ').filter(Boolean);
    if (tokens.length === 0) return true;
    const hay = normText(
      [
        o.assignment_number,
        o.requested_by,
        o.researcher_email,
        o.researcher_team,
        o.investigador_estandarizado,
        o.cedula,
        o.inquiry_number,
        o.manuscript_title,
        o.journal,
        o.facultad,
        o.notes,
      ]
        .filter(Boolean)
        .join(' '),
    );
    return tokens.every((t) => hay.includes(t));
  }, []);

  const ledgerSearchFn = useCallback((row: LedgerRow, query: string): boolean => {
    const tokens = normText(query).split(' ').filter(Boolean);
    if (tokens.length === 0) return true;
    const hay = normText([row.ref, row.detail, row.sub, row.date].filter(Boolean).join(' '));
    return tokens.every((t) => hay.includes(t));
  }, []);

  /* ─── Columnas Tipadas de MetrikDataTable ──────────────────────────────── */

  const orderColumns = useMemo<ColumnDef<EnrichedTranslationOrder>[]>(
    () => [
      {
        id: 'asignacion',
        header: 'Asignación',
        accessorFn: (o) => o.assignment_number,
        cell: ({ row }) => {
          const o = row.original;
          return (
            <div className="inline-flex items-center gap-1.5 sm:whitespace-nowrap">
              <button
                type="button"
                onClick={() => setSelectedOrder(o)}
                className="font-mono text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
              >
                {o.assignment_number}
              </button>
              {o.notes ? (
                <span title={o.notes} className="text-warning inline-flex">
                  <Info className="size-3.5" aria-hidden="true" />
                </span>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'investigador',
        header: 'Investigador y Manuscrito',
        accessorFn: (o) =>
          o.investigador_estandarizado || o.researcher_team || o.researcher_email || '',
        cell: ({ row }) => {
          const o = row.original;
          const displayResearcher =
            o.investigador_estandarizado || o.researcher_team || o.researcher_email;
          return (
            <div className="min-w-0 max-w-md space-y-0.5">
              <div className="text-sm font-medium text-fg break-words">
                {displayResearcher ? (
                  displayResearcher
                ) : (
                  <span className="text-fg-subtle">Sin registrar</span>
                )}
              </div>
              {o.manuscript_title ? (
                <div className="text-xs text-fg-muted line-clamp-2" title={o.manuscript_title}>
                  {o.manuscript_title}
                </div>
              ) : null}
              {o.facultad ? (
                <div className="font-mono text-[11px] text-info">
                  {shortFaculty(o.facultad)}
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'revista',
        header: 'Revista',
        accessorFn: (o) => o.journal || o.quartile || '',
        cell: ({ row }) => {
          const o = row.original;
          if (!o.journal && !o.quartile) {
            return <span className="text-xs text-fg-subtle">—</span>;
          }
          const q = o.quartile || 'S/C';
          return (
            <div className="min-w-0 max-w-xs flex flex-wrap items-center gap-1.5">
              <Badge tone={QUARTILE_BADGE_TONE[q] ?? 'neutral'} size="sm">
                {q}
              </Badge>
              <span className="text-xs text-fg break-words line-clamp-2" title={o.journal || ''}>
                {o.journal || '—'}
              </span>
            </div>
          );
        },
      },
      {
        id: 'servicio',
        header: 'Servicio',
        accessorFn: (o) => o.service,
        cell: ({ row }) => {
          const o = row.original;
          return (
            <div className="space-y-1">
              <Badge tone={SERVICE_BADGE_TONE[o.service] ?? 'neutral'} size="sm">
                {o.service}
              </Badge>
              {o.requested_by ? (
                <div className="text-[11px] text-fg-muted">{o.requested_by}</div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'confirmado',
        header: 'Confirmado',
        accessorFn: (o) => o.confirmed_on || '',
        cell: ({ row }) => {
          const o = row.original;
          return (
            <div className="inline-flex flex-wrap items-center gap-1.5 text-xs text-fg sm:whitespace-nowrap tabular-nums">
              <span>{fmtDate(o.confirmed_on)}</span>
              {o.turnaround_days != null ? (
                <Badge tone="neutral" size="sm" className="font-mono tabular-nums">
                  {o.turnaround_days}d
                </Badge>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'palabras',
        header: 'Palabras',
        accessorFn: (o) => o.word_count ?? 0,
        cell: ({ row }) => {
          const o = row.original;
          return (
            <div className="text-right font-mono text-xs tabular-nums text-fg sm:whitespace-nowrap">
              {o.word_count ? num(o.word_count) : '—'}
            </div>
          );
        },
      },
      ...(canSeeMoney
        ? ([
            {
              id: 'valor_usd',
              header: 'Valor (USD)',
              accessorFn: (o) => o.fee_usd || 0,
              cell: ({ row }) => {
                const o = row.original;
                return (
                  <div className="text-right font-mono text-xs font-semibold tabular-nums text-fg sm:whitespace-nowrap">
                    {o.fee_usd ? (
                      usd(o.fee_usd, 2)
                    ) : o.quoted_off_deposit_usd ? (
                      <span className="text-fg-muted font-normal">
                        ({usd(o.quoted_off_deposit_usd, 2)})
                      </span>
                    ) : (
                      '—'
                    )}
                  </div>
                );
              },
            },
          ] as ColumnDef<EnrichedTranslationOrder>[])
        : []),
      {
        id: 'estado',
        header: 'Estado',
        accessorFn: (o) => o.status,
        cell: ({ row }) => {
          const st = row.original.status;
          return (
            <Badge tone={STATUS_BADGE_TONE[st] ?? 'neutral'} size="sm" dot>
              {st}
            </Badge>
          );
        },
      },
      {
        id: 'acciones',
        header: 'Acciones',
        enableSorting: false,
        cell: ({ row }) => (
          <div data-stack-full="true" className="w-full flex flex-wrap items-center justify-end gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              leftIcon={<Eye className="size-3.5" aria-hidden="true" />}
              onClick={() => setSelectedOrder(row.original)}
            >
              Ficha
            </Button>
          </div>
        ),
      },
    ],
    [canSeeMoney],
  );

  const ledgerColumns = useMemo<ColumnDef<LedgerRow>[]>(
    () => [
      {
        id: 'fecha',
        header: 'Fecha',
        accessorFn: (r) => r.date,
        cell: ({ row }) => (
          <span className="text-xs text-fg tabular-nums sm:whitespace-nowrap">
            {fmtDate(row.original.date)}
          </span>
        ),
      },
      {
        id: 'movimiento',
        header: 'Movimiento',
        accessorFn: (r) => (r.kind === 'dep' ? 'Recarga' : 'Servicio'),
        cell: ({ row }) =>
          row.original.kind === 'dep' ? (
            <Badge tone="success" size="sm">
              <ArrowUpRight className="size-3 mr-1 inline-block" aria-hidden="true" />
              Recarga
            </Badge>
          ) : (
            <Badge tone="neutral" size="sm">
              <ArrowDownRight className="size-3 mr-1 inline-block" aria-hidden="true" />
              Servicio
            </Badge>
          ),
      },
      {
        id: 'referencia',
        header: 'Referencia',
        accessorFn: (r) => r.ref,
        cell: ({ row }) => {
          const r = row.original;
          if (r.order) {
            const ord = r.order;
            return (
              <button
                type="button"
                onClick={() => setSelectedOrder(ord)}
                className="font-mono text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm sm:whitespace-nowrap"
              >
                {r.ref}
              </button>
            );
          }
          return <span className="font-mono text-xs font-semibold text-fg">{r.ref}</span>;
        },
      },
      {
        id: 'detalle',
        header: 'Investigador / Detalle',
        accessorFn: (r) => `${r.detail} ${r.sub}`,
        cell: ({ row }) => (
          <div className="min-w-0 max-w-md space-y-0.5">
            <div className="text-xs font-medium text-fg break-words">{row.original.detail}</div>
            {row.original.sub ? (
              <div className="text-[11px] text-fg-muted">{row.original.sub}</div>
            ) : null}
          </div>
        ),
      },
      {
        id: 'descuento',
        header: 'Descuento (USD)',
        accessorFn: (r) => (r.amount < 0 ? Math.abs(r.amount) : 0),
        cell: ({ row }) => (
          <div className="text-right font-mono text-xs tabular-nums sm:whitespace-nowrap">
            {row.original.amount < 0 ? (
              <span className="text-danger font-medium">
                − {usd(Math.abs(row.original.amount), 2)}
              </span>
            ) : (
              <span className="text-fg-subtle">—</span>
            )}
          </div>
        ),
      },
      {
        id: 'recarga',
        header: 'Recarga (USD)',
        accessorFn: (r) => (r.amount > 0 ? r.amount : 0),
        cell: ({ row }) => (
          <div className="text-right font-mono text-xs tabular-nums sm:whitespace-nowrap">
            {row.original.amount > 0 ? (
              <span className="text-success font-semibold">
                + {usd(row.original.amount, 2)}
              </span>
            ) : (
              <span className="text-fg-subtle">—</span>
            )}
          </div>
        ),
      },
      {
        id: 'saldo',
        header: 'Saldo (USD)',
        accessorFn: (r) => r.balance,
        cell: ({ row }) => (
          <div
            className={cn(
              'text-right font-mono text-xs font-semibold tabular-nums sm:whitespace-nowrap',
              row.original.balance < 0 ? 'text-danger' : 'text-fg',
            )}
          >
            {usd(row.original.balance, 2)}
          </div>
        ),
      },
      {
        id: 'ficha',
        header: 'Acción',
        enableSorting: false,
        cell: ({ row }) => {
          const ord = row.original.order;
          if (!ord) return <span className="text-xs text-fg-subtle">—</span>;
          return (
            <div data-stack-full="true" className="w-full flex justify-end">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                leftIcon={<Eye className="size-3.5" aria-hidden="true" />}
                onClick={() => setSelectedOrder(ord)}
              >
                Ver
              </Button>
            </div>
          );
        },
      },
    ],
    [],
  );

  const yearClosingColumns = useMemo<ColumnDef<YearClosingRow>[]>(
    () => [
      {
        id: 'vigencia',
        header: 'Año',
        accessorFn: (r) => Number(r.y),
        cell: ({ row }) => {
          const r = row.original;
          const isRowActive =
            selectedYears.length > 0 && matchesVigenciaYear(Number(r.y), selectedYears);
          return (
            <div className="inline-flex flex-wrap items-center gap-1.5 sm:whitespace-nowrap">
              <span className="font-mono text-xs font-semibold text-fg">{r.y}</span>
              {r.current ? (
                <Badge tone="info" size="sm">
                  En curso
                </Badge>
              ) : null}
              {isRowActive ? (
                <Badge tone="primary" size="sm">
                  Activo
                </Badge>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'apertura',
        header: 'Saldo inicial',
        accessorFn: (r) => r.opening,
        cell: ({ row }) => (
          <div
            className={cn(
              'text-right font-mono text-xs tabular-nums sm:whitespace-nowrap',
              row.original.opening < 0 ? 'text-danger' : 'text-fg',
            )}
          >
            {usd(row.original.opening, 2)}
          </div>
        ),
      },
      {
        id: 'recargas',
        header: 'Recargas',
        accessorFn: (r) => r.recharged,
        cell: ({ row }) => (
          <div className="text-right font-mono text-xs tabular-nums sm:whitespace-nowrap">
            {row.original.recharged > 0 ? (
              <span className="text-success font-semibold">
                + {usd(row.original.recharged, 2)}
              </span>
            ) : (
              <span className="text-fg-subtle">—</span>
            )}
          </div>
        ),
      },
      {
        id: 'consumido',
        header: 'Consumido',
        accessorFn: (r) => r.consumed,
        cell: ({ row }) => (
          <div className="text-right font-mono text-xs tabular-nums text-danger sm:whitespace-nowrap">
            − {usd(row.original.consumed, 2)}
          </div>
        ),
      },
      {
        id: 'servicios',
        header: 'Servicios',
        accessorFn: (r) => r.count,
        cell: ({ row }) => (
          <div className="text-right font-mono text-xs tabular-nums text-fg">
            {num(row.original.count)}
          </div>
        ),
      },
      {
        id: 'cierre',
        header: 'Saldo cierre',
        accessorFn: (r) => r.closing,
        cell: ({ row }) => (
          <div
            className={cn(
              'text-right font-mono text-xs font-semibold tabular-nums sm:whitespace-nowrap',
              row.original.closing < 0 ? 'text-danger' : 'text-fg',
            )}
          >
            {usd(row.original.closing, 2)}
          </div>
        ),
      },
      {
        id: 'filtro',
        header: 'Corte',
        enableSorting: false,
        cell: ({ row }) => {
          const active =
            selectedYears.length > 0 &&
            matchesVigenciaYear(Number(row.original.y), selectedYears);
          return (
            <div data-stack-full="true" className="w-full flex justify-end">
              <Button
                type="button"
                variant={active ? 'secondary' : 'outline'}
                size="sm"
                onClick={() =>
                  setSelectedYears((prev) => toggleVigenciaYear(prev, String(row.original.y)))
                }
              >
                {active ? 'Quitar año' : 'Ver año'}
              </Button>
            </div>
          );
        },
      },
    ],
    [selectedYears],
  );

  const depositColumns = useMemo<ColumnDef<TranslationDeposit>[]>(
    () => [
      {
        id: 'fecha',
        header: 'Fecha',
        accessorFn: (d) => d.deposit_date,
        cell: ({ row }) => (
          <div className="min-w-0 space-y-0.5">
            <div className="text-xs font-medium text-fg tabular-nums sm:whitespace-nowrap">
              {fmtDate(row.original.deposit_date)}
            </div>
            {row.original.notes ? (
              <div className="text-[11px] text-fg-muted break-words">{row.original.notes}</div>
            ) : null}
          </div>
        ),
      },
      {
        id: 'monto_bruto',
        header: 'Monto (USD)',
        accessorFn: (d) => d.amount_usd,
        cell: ({ row }) => (
          <div className="text-right font-mono text-xs tabular-nums text-fg sm:whitespace-nowrap">
            {usd(row.original.amount_usd, 2)}
          </div>
        ),
      },
      {
        id: 'retencion',
        header: 'Retención (USD)',
        accessorFn: (d) => d.withholding_tax_usd,
        cell: ({ row }) => (
          <div className="text-right font-mono text-xs tabular-nums text-fg-muted sm:whitespace-nowrap">
            {usd(row.original.withholding_tax_usd, 2)}
          </div>
        ),
      },
      {
        id: 'recibido',
        header: 'Recibido Neto (USD)',
        accessorFn: (d) => d.received_usd,
        cell: ({ row }) => (
          <div className="text-right font-mono text-xs font-semibold tabular-nums text-success sm:whitespace-nowrap">
            {usd(row.original.received_usd, 2)}
          </div>
        ),
      },
    ],
    [],
  );

  /* ─── Acciones de Exportación y Escritura ──────────────────────────────── */

  const handleExportExcel = async () => {
    try {
      setExporting(true);
      const { exportTranslationsToExcel } = await import('@/lib/translationsExcelGenerator');
      exportTranslationsToExcel({
        yearFilter: selectedYears.length === 0 ? 'all' : vigenciaLabel,
        stats,
        balance,
        orders: filteredOrders,
        deposits,
      });
      toast.success('Informe Excel de Traducciones ENAGO descargado.');
    } catch {
      toast.error('No fue posible generar el archivo Excel.');
    } finally {
      setExporting(false);
    }
  };

  const openNewOrder = () => {
    const nums = orders
      .map((o) => parseInt(o.assignment_number.replace(/\D/g, ''), 10))
      .filter((n) => !Number.isNaN(n));
    const next = nums.length > 0 ? Math.max(...nums) + 1 : 1;
    setOrderForm({ ...EMPTY_ORDER, assignment_number: `UNISIL-${next}` });
    setShowNewOrderModal(true);
  };

  const handleSaveOrder = async () => {
    const cleanAssignment = orderForm.assignment_number.trim();
    if (!cleanAssignment) {
      toast.error('El número de asignación es obligatorio.');
      return;
    }
    if (orders.some((o) => o.id === cleanAssignment)) {
      toast.error('Ya existe un encargo registrado con ese número de asignación.');
      return;
    }

    setSaving(true);
    const confirmed = orderForm.confirmed_on || null;
    const delivered = orderForm.delivered_on || null;
    const turnaround =
      confirmed && delivered
        ? Math.round((new Date(delivered).getTime() - new Date(confirmed).getTime()) / 86400000)
        : null;
    const fee = parseFloat(String(orderForm.fee_usd)) || 0;
    const matchedDocente = docentesOptions.find(
      (d) => researcherKey(d.name) === researcherKey(orderForm.researcher_team),
    );

    const record: EnrichedTranslationOrder = {
      id: cleanAssignment,
      assignment_number: cleanAssignment,
      provider: 'ENAGO',
      membership_id: 'UNISIL',
      year: confirmed ? parseInt(confirmed.slice(0, 4), 10) : new Date().getFullYear(),
      fee_usd: fee,
      fee_cop_estimado: Math.round(fee * 3708.5),
      quoted_off_deposit_usd: null,
      charged_to_deposit:
        orderForm.charged_to_deposit && orderForm.status !== 'Cancelado' && fee > 0,
      confirmed_on: confirmed,
      delivered_on: delivered,
      turnaround_days: turnaround != null && turnaround >= 0 ? turnaround : null,
      service: orderForm.service,
      word_count: parseInt(String(orderForm.word_count), 10) || null,
      status: orderForm.status,
      inquiry_number: null,
      priority: 'Standard',
      requested_by: orderForm.requested_by.trim() || null,
      researcher_email:
        orderForm.researcher_email.trim().toLowerCase() || matchedDocente?.email || null,
      researcher_team: orderForm.researcher_team.trim() || null,
      investigador_estandarizado: matchedDocente?.name || orderForm.researcher_team.trim() || null,
      cedula: matchedDocente?.docId || null,
      docente_id: matchedDocente?.id || null,
      orcid: matchedDocente?.orcid || null,
      scopus_author_id: matchedDocente?.scopusAuthorId || null,
      manuscript_title: orderForm.manuscript_title.trim() || null,
      journal: orderForm.journal.trim() || null,
      quartile: orderForm.quartile || null,
      facultad:
        orderForm.facultad.trim() ||
        (matchedDocente?.faculty && matchedDocente.faculty !== 'Sin Facultad Asignada'
          ? matchedDocente.faculty
          : null) ||
        null,
      notes: orderForm.notes.trim() || null,
    };

    try {
      const cloudSave = await fetch('/api/cloud-store', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ module: 'traducciones', newOrder: record }),
      });
      if (cloudSave.ok) {
        setSource('supabase');
        toast.success('Encargo guardado permanentemente en la nube (Supabase).');
      } else {
        toast.info('Encargo guardado en la sesión actual.');
      }
    } catch {
      toast.info('Encargo guardado en la sesión actual.');
    }

    setOrders((prev) => [record, ...prev]);
    setSaving(false);
    setShowNewOrderModal(false);
  };

  const handleSaveDeposit = async () => {
    const amount = parseFloat(depositForm.amount_usd) || 0;
    if (amount <= 0) {
      toast.error('Indique un monto en USD mayor a cero.');
      return;
    }
    setSaving(true);
    const tax = parseFloat(depositForm.withholding_tax_usd) || 0;
    const record: TranslationDeposit = {
      id: `DEP-${depositForm.deposit_date}`,
      provider: 'ENAGO',
      deposit_date: depositForm.deposit_date,
      year: parseInt(depositForm.deposit_date.slice(0, 4), 10),
      amount_usd: amount,
      withholding_tax_usd: tax,
      received_usd: amount - tax,
      notes: depositForm.notes.trim() || null,
    };

    try {
      const cloudSave = await fetch('/api/cloud-store', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ module: 'traducciones', upsertDeposit: record }),
      });
      if (cloudSave.ok) {
        setSource('supabase');
        toast.success('Depósito registrado permanentemente en la nube (Supabase).');
      } else {
        toast.info('Depósito guardado en la sesión actual.');
      }
    } catch {
      toast.info('Depósito guardado en la sesión actual.');
    }

    setDeposits((prev) =>
      [...prev.filter((d) => d.id !== record.id), record].sort((a, b) =>
        a.deposit_date.localeCompare(b.deposit_date),
      ),
    );
    setSaving(false);
    setShowDepositModal(false);
  };

  /* ─── Resúmenes para Barras de Estado y KPIs ───────────────────────────── */

  const lowBalance = balance.available < LOW_BALANCE_USD;

  const activeFilterSummary = useMemo(() => {
    const parts: string[] = [];
    if (selectedYears.length > 0) parts.push(`Vigencia: ${vigenciaLabel}`);
    if (selectedFaculty !== 'all') {
      parts.push(
        `Facultad: ${selectedFaculty === 'none' ? 'Sin facultad' : shortFaculty(selectedFaculty)}`,
      );
    }
    if (selectedService !== 'all') parts.push(`Servicio: ${selectedService}`);
    if (selectedQuartile !== 'all') parts.push(`Cuartil: ${selectedQuartile}`);
    if (selectedStatus !== 'all') parts.push(`Estado: ${selectedStatus}`);
    if (selectedRequester !== 'all') parts.push(`Gestor: ${selectedRequester}`);
    if (selectedResearcher !== 'all') {
      parts.push(
        `Investigador: ${researcherNameByKey.get(selectedResearcher) ?? selectedResearcher}`,
      );
    }
    return `${parts.join(' · ')} — ${num(filteredOrders.length)} encargo${filteredOrders.length === 1 ? '' : 's'}${canSeeMoney ? ` (${usd(stats.totalUSD)})` : ''}`;
  }, [
    selectedYears.length,
    vigenciaLabel,
    selectedFaculty,
    selectedService,
    selectedQuartile,
    selectedStatus,
    selectedRequester,
    selectedResearcher,
    researcherNameByKey,
    filteredOrders.length,
    stats.totalUSD,
    canSeeMoney,
  ]);

  const depositKpiItems = useMemo(() => {
    if (yearInfo) {
      const yearTone: MetrikBadgeTone =
        yearInfo.closing < 0
          ? 'danger'
          : yearInfo.closing < LOW_BALANCE_USD
            ? 'warning'
            : 'success';
      const yearBadgeText =
        yearInfo.closing < 0
          ? 'Negativo'
          : yearInfo.closing < LOW_BALANCE_USD
            ? 'Saldo bajo'
            : 'Disponible';
      return [
        {
          id: 'dep-year-in',
          label: `Disponible en ${yearInfo.y}`,
          value: usd(yearInfo.opening + yearInfo.recharged, 2),
          hint: `Apertura ${usd(yearInfo.opening, 2)} · Recargas +${usd(yearInfo.recharged, 2)} (${yearInfo.yDeps.length})`,
          icon: <PiggyBank />,
        },
        {
          id: 'dep-year-used',
          label: `Utilizado en ${yearInfo.y}`,
          value: usd(yearInfo.consumed, 2),
          hint: `${num(yearInfo.count)} servicios descontados · Prom. ${usd(yearInfo.monthlyAvg)}/mes`,
          icon: <DollarSign />,
        },
        {
          id: 'dep-year-close',
          label: yearInfo.closeLabel,
          value: usd(yearInfo.closing, 2),
          badge: { text: yearBadgeText, tone: yearTone },
          hint: yearInfo.peak
            ? `Mayor consumo: ${yearInfo.peak.mes} (${usd(yearInfo.peak.consumo)})`
            : 'Sin servicios registrados en el año',
          icon: <Wallet />,
        },
        {
          id: 'dep-year-pct',
          label: `Consumo Vigencia ${yearInfo.y}`,
          value: `${yearInfo.pct}%`,
          hint: (
            <div className="space-y-1.5 pt-0.5">
              <Progress
                value={Math.min(100, Math.max(0, yearInfo.pct))}
                tone={
                  yearInfo.pct >= 85
                    ? 'danger'
                    : yearInfo.pct >= 70
                      ? 'warning'
                      : 'primary'
                }
              />
              <span className="block text-[11px] text-fg-muted">
                Del saldo inicial más recargas del año
              </span>
            </div>
          ),
        },
      ];
    }

    const availTone: MetrikBadgeTone =
      balance.available < 0 ? 'danger' : lowBalance ? 'warning' : 'success';
    const availText =
      balance.available < 0 ? 'Sobregiro' : lowBalance ? 'Saldo bajo' : 'Saludable';

    return [
      {
        id: 'dep-neto',
        label: 'Total Depositado Neto (USD)',
        value: usd(balance.deposits, 2),
        hint: `${num(deposits.length)} paquetes acreditados por ENAGO`,
        icon: <PiggyBank />,
      },
      {
        id: 'dep-usado',
        label: 'Total Utilizado (USD)',
        value: usd(balance.utilized, 2),
        hint: packageInfo
          ? `${num(packageInfo.count)} servicios en paquete vigente (${usd(packageInfo.consumed, 2)})`
          : 'Acumulado histórico descontado',
        icon: <DollarSign />,
      },
      {
        id: 'dep-saldo',
        label: 'Saldo Disponible (USD)',
        value: usd(balance.available, 2),
        badge: { text: availText, tone: availTone },
        hint: Number.isFinite(balance.monthsLeft)
          ? `Alcance est. ${balance.monthsLeft.toFixed(1)} meses (${usd(balance.monthlyBurn)}/mes)`
          : 'Sin consumo en los últimos 12 meses',
        icon: <Wallet />,
      },
      {
        id: 'dep-pct',
        label: 'Consumo Acumulado (%)',
        value: `${balance.pctUsed}%`,
        hint: (
          <div className="space-y-1.5 pt-0.5">
            <Progress
              value={Math.min(100, Math.max(0, balance.pctUsed))}
              tone={
                balance.pctUsed >= 85
                  ? 'danger'
                  : balance.pctUsed >= 70
                    ? 'warning'
                    : 'primary'
              }
            />
            <span className="block text-[11px] text-fg-muted">
              {packageInfo
                ? `Paquete vigente: ${packageInfo.pct}% consumido`
                : `${Math.max(0, 100 - balance.pctUsed)}% disponible`}
            </span>
          </div>
        ),
      },
    ];
  }, [yearInfo, balance, lowBalance, deposits.length, packageInfo]);

  const dashboardKpiItems = useMemo(() => {
    const balValue = yearInfo ? yearInfo.closing : balance.available;
    const balTone: MetrikBadgeTone =
      balValue < 0 ? 'danger' : balValue < LOW_BALANCE_USD ? 'warning' : 'success';
    return [
      {
        id: 'kpi-encargos',
        label: 'Encargos Atendidos',
        value: num(stats.totalOrders),
        hint: `${stats.inProgress > 0 ? `${stats.inProgress} en proceso · ` : ''}${num(stats.researchers)} investigadores`,
        icon: <FileText />,
      },
      {
        id: 'kpi-inversion',
        label: 'Inversión USD',
        value: usd(stats.totalUSD),
        hint: `Ticket promedio ${usd(stats.avgTicket)}`,
        icon: <DollarSign />,
      },
      {
        id: 'kpi-palabras',
        label: 'Palabras Procesadas',
        value: num(stats.totalWords),
        hint: `${num(stats.avgWords)} palabras / manuscrito`,
        icon: <Type />,
      },
      {
        id: 'kpi-costo-palabra',
        label: 'Costo / Palabra USD',
        value: `$${stats.avgCostPerWord.toFixed(4)}`,
        hint: `${(stats.avgCostPerWord * 100).toFixed(2)} ¢ USD ponderado`,
        icon: <TrendingUp />,
      },
      {
        id: 'kpi-entrega',
        label: 'Tiempo Prom. Entrega',
        value: `${stats.avgTurnaround} días`,
        hint: 'Confirmación a entrega final',
        icon: <Clock />,
      },
      {
        id: 'kpi-saldo',
        label: yearInfo ? `Saldo Cierre ${yearInfo.y}` : 'Saldo Disponible USD',
        value: usd(balValue),
        badge: {
          text: balValue < 0 ? 'Negativo' : balValue < LOW_BALANCE_USD ? 'Bajo' : 'Activo',
          tone: balTone,
        },
        hint: yearInfo
          ? `${yearInfo.pct}% usado en ${yearInfo.y} · Recargas ${usd(yearInfo.recharged)}`
          : `${balance.pctUsed}% utilizado del histórico`,
        icon: <Wallet />,
      },
    ];
  }, [stats, yearInfo, balance]);

  const monthlyInsightItems = useMemo(() => {
    if (!monthlyTrend) return [];
    const items = [];
    if (monthlyTrend.peak && (monthlyTrend.peak.total as number) > 0) {
      items.push({
        id: 'm-peak',
        label: 'Mes con Más Solicitudes',
        value: String(monthlyTrend.peak.mes),
        hint: `${monthlyTrend.peak.total as number} encargos${monthlyTrend.years.length > 1 ? ` · prom. ${monthlyTrend.peak.promedio}/año` : ''}`,
        badge: { text: 'Pico', tone: 'primary' as MetrikBadgeTone },
      });
    }
    if (monthlyTrend.low) {
      items.push({
        id: 'm-low',
        label: 'Mes de Menor Demanda',
        value: String(monthlyTrend.low.mes),
        hint: `${monthlyTrend.low.total as number} encargos confirmados`,
      });
    }
    items.push({
      id: 'm-quarter',
      label: 'Trimestre Más Activo',
      value: monthlyTrend.topQ.name,
      hint: `${monthlyTrend.topQPct}% de las solicitudes`,
    });
    items.push({
      id: 'm-avg',
      label: 'Promedio Mensual',
      value: monthlyTrend.avgPerMonth.toFixed(1),
      hint: `encargos / mes (${monthlyTrend.activeMonths} meses activos)`,
    });
    if (monthlyTrend.top3.length > 0) {
      items.push({
        id: 'm-top3',
        label: 'Top 3 Meses',
        value: monthlyTrend.top3.map((r) => r.mes).join(' · '),
        hint: `${monthlyTrend.top3.map((r) => r.total).join(' · ')} encargos`,
      });
    }
    return items;
  }, [monthlyTrend]);

  const packageSegments = useMemo(() => {
    if (yearInfo) {
      return [
        {
          id: 'seg-year-used',
          label: `Consumido en ${yearInfo.y}`,
          value: Math.max(0, yearInfo.consumed),
          tone: 'primary' as MetrikSegmentTone,
          detail: `${usd(yearInfo.consumed, 2)} (${yearInfo.pct}%)`,
        },
        {
          id: 'seg-year-rem',
          label: 'Saldo disponible al cierre',
          value: Math.max(0, yearInfo.closing),
          tone: (yearInfo.closing < LOW_BALANCE_USD ? 'warning' : 'success') as MetrikSegmentTone,
          detail: usd(Math.max(0, yearInfo.closing), 2),
        },
      ];
    }
    if (packageInfo) {
      return [
        {
          id: 'seg-pkg-used',
          label: 'Consumido del paquete vigente',
          value: Math.max(0, packageInfo.consumed),
          tone: 'primary' as MetrikSegmentTone,
          detail: `${usd(packageInfo.consumed, 2)} (${packageInfo.pct}%)`,
        },
        {
          id: 'seg-pkg-rem',
          label: 'Disponible en bolsa prepagada',
          value: Math.max(0, packageInfo.remaining),
          tone: (packageInfo.remaining < LOW_BALANCE_USD
            ? 'warning'
            : 'success') as MetrikSegmentTone,
          detail: usd(Math.max(0, packageInfo.remaining), 2),
        },
      ];
    }
    return [
      {
        id: 'seg-hist-used',
        label: 'Total utilizado histórico',
        value: Math.max(0, balance.utilized),
        tone: 'primary' as MetrikSegmentTone,
        detail: `${usd(balance.utilized, 2)} (${balance.pctUsed}%)`,
      },
      {
        id: 'seg-hist-rem',
        label: 'Saldo disponible',
        value: Math.max(0, balance.available),
        tone: (lowBalance ? 'warning' : 'success') as MetrikSegmentTone,
        detail: usd(Math.max(0, balance.available), 2),
      },
    ];
  }, [yearInfo, packageInfo, balance, lowBalance]);

  const depositNetPreview = useMemo(() => {
    const gross = parseFloat(depositForm.amount_usd) || 0;
    const tax = parseFloat(depositForm.withholding_tax_usd) || 0;
    return Math.round((gross - tax) * 100) / 100;
  }, [depositForm.amount_usd, depositForm.withholding_tax_usd]);

  /* ─── Renderizado Principal ────────────────────────────────────────────── */

  return (
    <MetrikPageShell>
      {/* 1. Cabecera Ejecutiva Metri-K */}
      <MetrikPageHeader
        eyebrow="APOYOS EDITORIALES · CONVENIO ENAGO / CRIMSON"
        badgeText={canSeeMoney ? 'Bolsa Prepagada USD' : 'Seguimiento y Respuesta'}
        badgeTone="primary"
        title="Traducciones y Edición Científica (ENAGO)"
        description={
          <div className="space-y-2">
            <p>
              {canSeeMoney
                ? 'Control financiero del paquete prepagado en dólares, bandeja de solicitudes por investigador y métricas de entrega.'
                : 'Bandeja operativa para responder solicitudes de traducción y edición científica de tus grupos e investigadores y consultar el estado de encargos UNISIL.'}
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-muted">
              <span className="font-medium text-fg">
                Líder: Fernando Alberto Peñaranda
              </span>
              <span className="font-mono text-[11px] text-fg-subtle">
                fernando.penaranda@unisimon.edu.co
              </span>
              <Badge tone={source === 'supabase' ? 'success' : 'neutral'} size="sm" dot>
                {source === 'supabase' ? 'PostgreSQL en línea' : 'Histórico UNISIL'}
              </Badge>
            </div>
          </div>
        }
        actions={
          <>
            <MetrikShareViewButton
              title="Traducciones y Edición ENAGO — Unisimón"
              summaryText={
                canSeeMoney
                  ? `Balance ENAGO: saldo disponible ${usd(balance.available, 2)} · ${num(filteredOrders.length)} encargos en vista activa.`
                  : `Seguimiento ENAGO: ${num(filteredOrders.length)} encargos UNISIL en vista activa.`
              }
            />
            {canSeeMoney ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={exporting}
                leftIcon={<Download className="size-3.5" aria-hidden="true" />}
                onClick={handleExportExcel}
              >
                Exportar Excel
              </Button>
            ) : null}
            {canEdit ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  leftIcon={<PiggyBank className="size-3.5" aria-hidden="true" />}
                  onClick={() => setShowDepositModal(true)}
                >
                  Registrar Depósito
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  leftIcon={<Plus className="size-3.5" aria-hidden="true" />}
                  onClick={openNewOrder}
                >
                  Nuevo Encargo
                </Button>
              </>
            ) : null}
          </>
        }
      />

      {/* Alerta de saldo bajo (exclusiva para cuentas financieras autorizadas) */}
      {canSeeMoney && !loading && lowBalance ? (
        <Alert tone="warning">
          <AlertTitle>
            Saldo del paquete prepagado por debajo de {usd(LOW_BALANCE_USD)}
          </AlertTitle>
          <AlertDescription>
            Con el consumo promedio de los últimos 12 meses ({usd(balance.monthlyBurn)} / mes), el
            saldo disponible ({usd(balance.available, 2)}) cubre aproximadamente{' '}
            {Number.isFinite(balance.monthsLeft) ? balance.monthsLeft.toFixed(1) : '—'} meses.
            Gestione oportunamente una nueva recarga con ENAGO.
          </AlertDescription>
        </Alert>
      ) : null}

      {loading && orders.length === 0 ? (
        <MetrikLoadingState kpiCount={4} rows={6} />
      ) : (
        <>
          {/* 2. Barra Fija (Sticky) Multi-Año de Vigencia + Navegación de 3 Pestañas */}
          <MetrikVigenciaBar
            items={yearChipItems}
            selectedYears={selectedYears}
            onToggleYear={(val) => setSelectedYears((prev) => toggleVigenciaYear(prev, val))}
            onClear={() => setSelectedYears([])}
          />

          <Tabs
            value={activeTab}
            onValueChange={(next) => setActiveTab(next as TabKey)}
            className="w-full min-w-0 space-y-4 sm:space-y-6"
          >
            <MetrikScrollableTabsList>
              {!canSeeMoney ? (
                <TabsTrigger value="bandeja" className="inline-flex items-center gap-1.5">
                  <Inbox className="size-4" aria-hidden="true" />
                  <span>Bandeja de Solicitudes</span>
                </TabsTrigger>
              ) : null}
              {canSeeMoney ? (
                <>
                  <TabsTrigger value="deposito" className="inline-flex items-center gap-1.5">
                    <PiggyBank className="size-4" aria-hidden="true" />
                    <span>Paquete Prepagado y Saldo</span>
                  </TabsTrigger>
                  <TabsTrigger value="dashboard" className="inline-flex items-center gap-1.5">
                    <TrendingUp className="size-4" aria-hidden="true" />
                    <span>Analítica y Métricas</span>
                  </TabsTrigger>
                </>
              ) : null}
              <TabsTrigger value="tabla" className="inline-flex items-center gap-1.5">
                <BookOpen className="size-4" aria-hidden="true" />
                <span>
                  {canSeeMoney ? 'Registro de Encargos UNISIL' : 'Histórico de Traducciones'}
                </span>
                <Badge
                  tone={activeTab === 'tabla' ? 'primary' : 'neutral'}
                  size="sm"
                  className="ml-1 tabular-nums"
                >
                  {num(filteredOrders.length)}
                </Badge>
              </TabsTrigger>
              {canSeeMoney ? (
                <TabsTrigger value="bandeja" className="inline-flex items-center gap-1.5">
                  <Inbox className="size-4" aria-hidden="true" />
                  <span>Bandeja de Solicitudes</span>
                </TabsTrigger>
              ) : null}
            </MetrikScrollableTabsList>

            {/* ─── PESTAÑA 0: BANDEJA OPERATIVA DE SOLICITUDES Y RESPUESTA DEL MENTOR ─── */}
            <TabsContent value="bandeja" className="space-y-4 sm:space-y-6 focus-visible:outline-none">
              <OperationalServiceInboxPanel
                service="TRADUCCION"
                selectedYears={selectedYears}
                externalFacultyFilter={selectedFaculty}
              />
            </TabsContent>

            {/* ─── PESTAÑA 1: PAQUETE PREPAGADO Y SALDO USD ─── */}
            <TabsContent value="deposito" className="space-y-4 sm:space-y-6 focus-visible:outline-none">
              <MetrikSectionCard
                eyebrow={
                  yearInfo
                    ? `CONCILIACIÓN ${yearInfo.isMulti ? 'MULTIVIGENCIA' : 'ANUAL'} · VIGENCIA ${yearInfo.y}`
                    : 'PAQUETE PREPAGADO ENAGO · MEMBRESÍA UNISIL'
                }
                title={
                  yearInfo
                    ? yearInfo.isMulti
                      ? `Balance consolidado del depósito · Vigencia ${yearInfo.y}`
                      : `Balance del depósito del 1 de enero al ${yearInfo.isCurrent ? 'día de hoy' : `31 de diciembre de ${yearInfo.y}`}`
                    : packageInfo
                      ? `Paquete vigente acreditado el ${fmtDate(packageInfo.last.deposit_date)} por ${usd(packageInfo.received, 2)}`
                      : 'Estado financiero acumulado del paquete prepagado'
                }
                description={
                  yearInfo
                    ? yearInfo.pkg
                      ? `Paquete aplicable: recarga del ${fmtDate(yearInfo.pkg.deposit_date)} por ${usd(yearInfo.pkg.received_usd, 2)}. Seleccione Histórico Completo para revisar el paquete vigente.`
                      : 'Flujo de apertura, recargas y servicios descontados durante la vigencia seleccionada.'
                    : 'Cada encargo confirmado y cargado a la bolsa se descuenta automáticamente del saldo en dólares.'
                }
                actions={
                  yearInfo ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setSelectedYears([])}
                    >
                      Ver paquete vigente
                    </Button>
                  ) : null
                }
              >
                <div className="space-y-4">
                  <MetrikKpiStrip items={depositKpiItems} columns={4} />

                  <MetrikSegmentedBar
                    ariaLabel="Proporción consumida frente a saldo disponible del paquete prepagado"
                    segments={packageSegments}
                  />

                  {!yearInfo && packageInfo ? (
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-lg border border-border bg-bg px-3.5 py-2.5 text-xs text-fg-muted tabular-nums">
                      <span className="inline-flex items-center gap-1.5">
                        <Wallet className="size-3.5 text-primary" aria-hidden="true" />
                        <span>
                          Arrastre paquete anterior:{' '}
                          <strong className="text-fg">
                            {packageInfo.carry < 0 ? '− ' : '+ '}
                            {usd(Math.abs(packageInfo.carry), 2)}
                          </strong>
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <TrendingUp className="size-3.5 text-info" aria-hidden="true" />
                        <span>
                          Consumo promedio desde recarga:{' '}
                          <strong className="text-fg">{usd(packageInfo.monthlyAvg)}/mes</strong>
                        </span>
                      </span>
                      {packageInfo.exhaustLabel ? (
                        <span className="inline-flex items-center gap-1.5">
                          <CalendarClock className="size-3.5 text-warning" aria-hidden="true" />
                          <span>
                            Proyección agotamiento:{' '}
                            <strong className="text-fg">{packageInfo.exhaustLabel}</strong> (
                            {packageInfo.monthsLeft.toFixed(1)} meses)
                          </span>
                        </span>
                      ) : null}
                      {packageInfo.lastOrder ? (
                        <button
                          type="button"
                          onClick={() => setSelectedOrder(packageInfo.lastOrder)}
                          className="inline-flex items-center gap-1.5 text-left hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                        >
                          <Receipt className="size-3.5 text-fg-subtle" aria-hidden="true" />
                          <span>
                            Último descuento:{' '}
                            <strong className="font-mono text-primary">
                              {packageInfo.lastOrder.assignment_number}
                            </strong>{' '}
                            · {fmtDate(packageInfo.lastOrder.confirmed_on)} ·{' '}
                            {usd(packageInfo.lastOrder.fee_usd, 2)}
                          </span>
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </MetrikSectionCard>

              {/* Gráficos Financieros del Depósito */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
                <MetrikSectionCard
                  eyebrow={yearInfo ? `FLUJO MENSUAL · ${yearInfo.y}` : 'SERIE HISTÓRICA'}
                  title={
                    yearInfo
                      ? `Consumo y saldo mes a mes (${yearInfo.y})`
                      : 'Evolución del saldo del depósito (USD)'
                  }
                  description={
                    yearInfo
                      ? 'Barras: consumo y recargas mensuales · Línea: saldo disponible al cierre de cada mes.'
                      : 'Saldo disponible al cierre de cada mes considerando todas las recargas y servicios descontados.'
                  }
                >
                  <div className="h-64 sm:h-72 w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                      {yearInfo ? (
                        <ComposedChart
                          data={yearInfo.monthly}
                          margin={{ top: 8, right: 8, left: -8, bottom: 0 }}
                        >
                          <CartesianGrid
                            strokeDasharray="3 3"
                            stroke={METRIK_CHART_COLORS.border}
                            vertical={false}
                          />
                          <XAxis
                            dataKey="mes"
                            tick={METRIK_CHART_AXIS_TICK}
                            minTickGap={yearInfo.isMulti ? 18 : 6}
                          />
                          <YAxis
                            tick={METRIK_CHART_AXIS_TICK}
                            tickFormatter={(v: number) => `$${Math.round(v / 1000)}k`}
                          />
                          <Tooltip
                            contentStyle={METRIK_CHART_TOOLTIP_STYLE}
                            formatter={(value, name) => [
                              usd(Number(value ?? 0)),
                              String(name ?? ''),
                            ]}
                          />
                          <Legend />
                          <Bar
                            dataKey="consumo"
                            name="Consumido"
                            fill={METRIK_CHART_COLORS.coral}
                            radius={[6, 6, 0, 0]}
                          />
                          <Bar
                            dataKey="recarga"
                            name="Recarga"
                            fill={METRIK_CHART_COLORS.teal}
                            radius={[6, 6, 0, 0]}
                          />
                          <Line
                            type="monotone"
                            dataKey="saldo"
                            name="Saldo cierre"
                            stroke={METRIK_CHART_COLORS.blue}
                            strokeWidth={2.5}
                            dot={{ r: 3 }}
                          />
                        </ComposedChart>
                      ) : (
                        <AreaChart
                          data={balanceTimeline}
                          margin={{ top: 8, right: 8, left: -8, bottom: 0 }}
                        >
                          <CartesianGrid
                            strokeDasharray="3 3"
                            stroke={METRIK_CHART_COLORS.border}
                            vertical={false}
                          />
                          <XAxis dataKey="mes" tick={METRIK_CHART_AXIS_TICK} minTickGap={24} />
                          <YAxis
                            tick={METRIK_CHART_AXIS_TICK}
                            tickFormatter={(v: number) => `$${Math.round(v / 1000)}k`}
                          />
                          <Tooltip
                            contentStyle={METRIK_CHART_TOOLTIP_STYLE}
                            formatter={(value, name) => [
                              usd(Number(value ?? 0)),
                              String(name ?? ''),
                            ]}
                          />
                          <Area
                            type="monotone"
                            dataKey="saldo"
                            name="Saldo disponible"
                            stroke={METRIK_CHART_COLORS.teal}
                            strokeWidth={2.5}
                            fill={METRIK_CHART_COLORS.tealSoft}
                          />
                        </AreaChart>
                      )}
                    </ResponsiveContainer>
                  </div>
                </MetrikSectionCard>

                <MetrikSectionCard
                  eyebrow="EJECUCIÓN POR VIGENCIA"
                  title="Consumo anual del depósito (USD)"
                  description="Inversión anual ejecutada sobre encargos activos. Los encargos cancelados o fuera de bolsa no descuentan saldo."
                >
                  <div className="h-64 sm:h-72 w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                      <BarChart
                        data={yearlyTrend}
                        margin={{ top: 8, right: 8, left: -8, bottom: 0 }}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke={METRIK_CHART_COLORS.border}
                          vertical={false}
                        />
                        <XAxis dataKey="year" tick={METRIK_CHART_AXIS_TICK} />
                        <YAxis
                          tick={METRIK_CHART_AXIS_TICK}
                          tickFormatter={(v: number) => `$${Math.round(v / 1000)}k`}
                        />
                        <Tooltip
                          contentStyle={METRIK_CHART_TOOLTIP_STYLE}
                          formatter={(value) => [usd(Number(value ?? 0)), 'Consumo USD']}
                        />
                        <Bar
                          dataKey="usd"
                          name="Consumo USD"
                          radius={[6, 6, 0, 0]}
                          onClick={(entry) => {
                            const yr = (entry?.payload as { year?: string } | undefined)?.year;
                            if (yr) {
                              setSelectedYears((prev) => toggleVigenciaYear(prev, String(yr)));
                            }
                          }}
                        >
                          {yearlyTrend.map((r, i) => {
                            const highlighted =
                              selectedYears.length === 0
                                ? i === yearlyTrend.length - 1
                                : matchesVigenciaYear(Number(r.year), selectedYears);
                            return (
                              <Cell
                                key={r.year}
                                fill={
                                  highlighted
                                    ? METRIK_CHART_COLORS.teal
                                    : METRIK_CHART_COLORS.blue
                                }
                              />
                            );
                          })}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </MetrikSectionCard>
              </div>

              {/* Cierre Anual Interactivo y Recargas al Depósito */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
                <MetrikSectionCard
                  eyebrow="CONCILIACIÓN MULTIANUAL"
                  title="Cierre anual del depósito"
                  description="Saldo de apertura, recargas, consumo y cierre de cada año. Use el botón Corte para filtrar una vigencia."
                >
                  <MetrikDataTable
                    columns={yearClosingColumns}
                    data={yearClosings}
                    pageSize={10}
                    hideToolbar
                    stackOnMobile
                    resetKey={serializedYears}
                    emptyTitle="Sin cierres anuales registrados"
                  />
                </MetrikSectionCard>

                <MetrikSectionCard
                  eyebrow="HISTORIAL DE RECARGAS"
                  title="Recargas acreditadas a ENAGO"
                  description="Compras de bolsa prepagada con detalle de retención bancaria y neto recibido en USD."
                  actions={
                    <Badge tone="success" size="md" className="font-mono tabular-nums">
                      Neto total: {usd(balance.deposits, 2)}
                    </Badge>
                  }
                >
                  <MetrikDataTable
                    columns={depositColumns}
                    data={reversedDeposits}
                    pageSize={10}
                    hideToolbar
                    stackOnMobile
                    resetKey={reversedDeposits.length}
                    emptyTitle="Sin recargas registradas"
                  />
                </MetrikSectionCard>
              </div>

              {/* Extracto Completo de Movimientos (Ledger) */}
              <MetrikSectionCard
                eyebrow="LIBRO AUXILIAR DE BOLSA"
                title={
                  yearInfo
                    ? `Extracto de movimientos del depósito (${yearInfo.y})`
                    : 'Extracto completo de movimientos del depósito'
                }
                description="Cada recarga acreditada y cada servicio descontado con saldo corrido resultante en dólares."
                actions={
                  yearInfo ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setSelectedYears([])}
                    >
                      Ver todos los años
                    </Button>
                  ) : (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant={ledgerScope === 'paquete' ? 'secondary' : 'outline'}
                        onClick={() => setLedgerScope('paquete')}
                      >
                        Paquete vigente
                        {packageInfo ? ` (${fmtDate(packageInfo.last.deposit_date)})` : ''}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={ledgerScope === 'todo' ? 'secondary' : 'outline'}
                        onClick={() => setLedgerScope('todo')}
                      >
                        Todo el histórico
                      </Button>
                    </div>
                  )
                }
              >
                <MetrikDataTable
                  columns={ledgerColumns}
                  data={ledgerRows}
                  pageSize={20}
                  stackOnMobile
                  resetKey={`${ledgerScope}-${serializedYears}-${ledgerRows.length}`}
                  searchFn={ledgerSearchFn}
                  searchPlaceholder="Buscar movimiento por código UNISIL, investigador o concepto..."
                  searchAriaLabel="Buscar movimientos en el extracto del depósito"
                  emptyTitle="Sin movimientos para el alcance seleccionado"
                />
              </MetrikSectionCard>
            </TabsContent>

            {/* ─── PESTAÑA 2: ANALÍTICA Y MÉTRICAS ─── */}
            <TabsContent value="dashboard" className="space-y-4 sm:space-y-6 focus-visible:outline-none">
              <MetrikActiveFilterBar
                visible={hasActiveFilters}
                summary={
                  <span className="inline-flex flex-wrap items-center gap-2">
                    <span>{activeFilterSummary}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setActiveTab('tabla')}
                    >
                      Ver listado ({num(filteredOrders.length)})
                    </Button>
                  </span>
                }
                onReset={resetFilters}
              />

              {/* 6 KPIs Reactivos */}
              <MetrikKpiStrip items={dashboardKpiItems} columns={6} />

              {/* Estacionalidad y Serie Mensual */}
              {monthlyTrend ? (
                <MetrikSectionCard
                  eyebrow="COMPORTAMIENTO TEMPORAL"
                  title={`Solicitudes de traducción por mes${selectedYears.length > 0 ? ` · ${vigenciaLabel}` : ''}`}
                  description={
                    monthlyView === 'estacional'
                      ? monthlyTrend.years.length > 1 || selectedYears.length === 0
                        ? 'Encargos confirmados en cada mes calendario apilados por vigencia, con línea de promedio mensual.'
                        : 'Encargos confirmados mes a mes y monto descontado en USD durante la vigencia seleccionada.'
                      : 'Serie cronológica continua con media móvil de 3 meses para identificar tendencias de demanda.'
                  }
                  actions={
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant={monthlyView === 'estacional' ? 'secondary' : 'outline'}
                        onClick={() => setMonthlyView('estacional')}
                      >
                        Por mes del año
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={monthlyView === 'linea' ? 'secondary' : 'outline'}
                        onClick={() => setMonthlyView('linea')}
                      >
                        Línea de tiempo
                      </Button>
                    </div>
                  }
                >
                  <div className="space-y-4">
                    <MetrikKpiStrip items={monthlyInsightItems} />

                    <div className="h-64 sm:h-72 w-full min-w-0">
                      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                        {monthlyView === 'estacional' ? (
                          monthlyTrend.years.length > 1 || selectedYears.length === 0 ? (
                            <ComposedChart
                              data={monthlyTrend.seasonal}
                              margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
                            >
                              <CartesianGrid
                                strokeDasharray="3 3"
                                stroke={METRIK_CHART_COLORS.border}
                                vertical={false}
                              />
                              <XAxis dataKey="mes" tick={METRIK_CHART_AXIS_TICK} />
                              <YAxis allowDecimals={false} tick={METRIK_CHART_AXIS_TICK} />
                              <Tooltip
                                contentStyle={METRIK_CHART_TOOLTIP_STYLE}
                                formatter={(value, name) => [
                                  `${value ?? 0} encargos`,
                                  String(name ?? ''),
                                ]}
                              />
                              <Legend />
                              {monthlyTrend.years.map((y, i) => (
                                <Bar
                                  key={y}
                                  dataKey={y}
                                  name={y}
                                  stackId="m"
                                  fill={
                                    METRIK_CHART_COLORS.categorical[
                                      i % METRIK_CHART_COLORS.categorical.length
                                    ]
                                  }
                                  radius={
                                    i === monthlyTrend.years.length - 1
                                      ? [5, 5, 0, 0]
                                      : [0, 0, 0, 0]
                                  }
                                />
                              ))}
                              <Line
                                type="monotone"
                                dataKey="promedio"
                                name="Promedio / año"
                                stroke={METRIK_CHART_COLORS.coral}
                                strokeWidth={2}
                                strokeDasharray="5 4"
                                dot={{ r: 3 }}
                              />
                            </ComposedChart>
                          ) : (
                            <ComposedChart
                              data={monthlyTrend.seasonal}
                              margin={{ top: 8, right: 4, left: -12, bottom: 0 }}
                            >
                              <CartesianGrid
                                strokeDasharray="3 3"
                                stroke={METRIK_CHART_COLORS.border}
                                vertical={false}
                              />
                              <XAxis dataKey="mes" tick={METRIK_CHART_AXIS_TICK} />
                              <YAxis
                                yAxisId="n"
                                allowDecimals={false}
                                tick={METRIK_CHART_AXIS_TICK}
                              />
                              <YAxis
                                yAxisId="u"
                                orientation="right"
                                tick={METRIK_CHART_AXIS_TICK}
                                tickFormatter={(v: number) => `$${Math.round(v / 1000)}k`}
                              />
                              <Tooltip
                                contentStyle={METRIK_CHART_TOOLTIP_STYLE}
                                formatter={(value, name) => [
                                  name === 'Valor USD'
                                    ? usd(Number(value ?? 0))
                                    : `${value ?? 0} encargos`,
                                  String(name ?? ''),
                                ]}
                              />
                              <Legend />
                              <Bar
                                yAxisId="n"
                                dataKey="total"
                                name="Encargos"
                                radius={[6, 6, 0, 0]}
                              >
                                {monthlyTrend.seasonal.map((r) => (
                                  <Cell
                                    key={String(r.mes)}
                                    fill={
                                      r.mes === monthlyTrend.peak?.mes
                                        ? METRIK_CHART_COLORS.teal
                                        : METRIK_CHART_COLORS.blue
                                    }
                                  />
                                ))}
                              </Bar>
                              <Line
                                yAxisId="u"
                                type="monotone"
                                dataKey="usd"
                                name="Valor USD"
                                stroke={METRIK_CHART_COLORS.amber}
                                strokeWidth={2.5}
                                dot={{ r: 3 }}
                              />
                            </ComposedChart>
                          )
                        ) : (
                          <ComposedChart
                            data={monthlyTrend.timeline}
                            margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
                          >
                            <CartesianGrid
                              strokeDasharray="3 3"
                              stroke={METRIK_CHART_COLORS.border}
                              vertical={false}
                            />
                            <XAxis dataKey="mes" tick={METRIK_CHART_AXIS_TICK} minTickGap={18} />
                            <YAxis allowDecimals={false} tick={METRIK_CHART_AXIS_TICK} />
                            <Tooltip
                              contentStyle={METRIK_CHART_TOOLTIP_STYLE}
                              formatter={(value, name) => [
                                `${value ?? 0} encargos`,
                                String(name ?? ''),
                              ]}
                            />
                            <Legend />
                            <Bar
                              dataKey="encargos"
                              name="Encargos del mes"
                              fill={METRIK_CHART_COLORS.blue}
                              radius={[4, 4, 0, 0]}
                            />
                            <Line
                              type="monotone"
                              dataKey="media3"
                              name="Media móvil 3 meses"
                              stroke={METRIK_CHART_COLORS.teal}
                              strokeWidth={2.5}
                              dot={false}
                            />
                          </ComposedChart>
                        )}
                      </ResponsiveContainer>
                    </div>
                  </div>
                </MetrikSectionCard>
              ) : null}

              {/* Tarjetas Interactivas de Cross-Filtering */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 min-w-0">
                <MetrikCrossFilterCard
                  eyebrow="CONCENTRACIÓN POR AUTOR"
                  title="Top Investigadores"
                  icon={<Award />}
                  rows={researcherCrossFilterRows}
                  selectedId={selectedResearcher === 'all' ? null : selectedResearcher}
                  onSelect={(id) =>
                    setSelectedResearcher((prev) => (prev === id ? 'all' : id))
                  }
                  footer={
                    researcherCrossFilterRows.length === 0 ? (
                      <EmptyState
                        title="Sin investigadores en este corte"
                        description="Ajuste la vigencia o filtros activos."
                      />
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        fullWidth
                        onClick={() => setActiveTab('tabla')}
                      >
                        Ver {num(filteredOrders.length)} encargos en tabla
                      </Button>
                    )
                  }
                />

                <MetrikCrossFilterCard
                  eyebrow="PORTAFOLIO EDITORIAL"
                  title="Servicios ENAGO"
                  icon={<Languages />}
                  rows={serviceCrossFilterRows}
                  selectedId={selectedService === 'all' ? null : selectedService}
                  onSelect={(id) => setSelectedService((prev) => (prev === id ? 'all' : id))}
                  footer={
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      fullWidth
                      onClick={() => setActiveTab('tabla')}
                    >
                      Explorar por servicio ({num(filteredOrders.length)})
                    </Button>
                  }
                />

                <MetrikCrossFilterCard
                  eyebrow="UNIDADES ACADÉMICAS"
                  title="Facultades y Departamentos"
                  icon={<Building2 />}
                  rows={facultyCrossFilterRows}
                  selectedId={selectedFaculty === 'all' ? null : selectedFaculty}
                  onSelect={(id) => setSelectedFaculty(selectedFaculty === id ? 'all' : id)}
                  footer={
                    facultyCrossFilterRows.length === 0 ? (
                      <EmptyState
                        title="Sin facultad asociada en este corte"
                        description="Los registros históricos previos a 2024 pueden no incluir facultad."
                      />
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        fullWidth
                        onClick={() => setActiveTab('tabla')}
                      >
                        Ver encargos de la facultad ({num(filteredOrders.length)})
                      </Button>
                    )
                  }
                />
              </div>

              {/* Gráficos Analíticos: Fila 1 (Evolución Anual + Servicios PieChart) */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
                <MetrikSectionCard
                  eyebrow="TENDENCIA MULTIANUAL"
                  title="Evolución anual de encargos e inversión"
                  description="Encargos atendidos (barras) e inversión total en USD (línea) por año de confirmación."
                >
                  <div className="h-64 sm:h-72 w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                      <ComposedChart
                        data={yearlyTrend}
                        margin={{ top: 8, right: 8, left: -8, bottom: 0 }}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke={METRIK_CHART_COLORS.border}
                          vertical={false}
                        />
                        <XAxis dataKey="year" tick={METRIK_CHART_AXIS_TICK} />
                        <YAxis yAxisId="l" tick={METRIK_CHART_AXIS_TICK} />
                        <YAxis
                          yAxisId="r"
                          orientation="right"
                          tick={METRIK_CHART_AXIS_TICK}
                          tickFormatter={(v: number) => `$${Math.round(v / 1000)}k`}
                        />
                        <Tooltip
                          contentStyle={METRIK_CHART_TOOLTIP_STYLE}
                          formatter={(value, name) => [
                            name === 'Inversión USD'
                              ? usd(Number(value ?? 0))
                              : num(Number(value ?? 0)),
                            String(name ?? ''),
                          ]}
                        />
                        <Legend />
                        <Bar
                          yAxisId="l"
                          dataKey="encargos"
                          name="Encargos"
                          fill={METRIK_CHART_COLORS.blue}
                          radius={[6, 6, 0, 0]}
                        />
                        <Line
                          yAxisId="r"
                          type="monotone"
                          dataKey="usd"
                          name="Inversión USD"
                          stroke={METRIK_CHART_COLORS.teal}
                          strokeWidth={2.5}
                          dot={{ r: 3.5 }}
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                </MetrikSectionCard>

                <MetrikSectionCard
                  eyebrow="COMPOSICIÓN DE DEMANDA"
                  title="Distribución por tipo de servicio"
                  description="Participación de encargos activos y tarifa efectiva por palabra en centavos USD."
                >
                  <div className="space-y-3">
                    <div className="h-56 sm:h-60 w-full min-w-0">
                      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                        <PieChart>
                          <Pie
                            data={serviceData}
                            dataKey="value"
                            nameKey="name"
                            innerRadius={50}
                            outerRadius={82}
                            paddingAngle={3}
                          >
                            {serviceData.map((s) => (
                              <Cell key={s.name} fill={s.color} />
                            ))}
                          </Pie>
                          <Tooltip
                            contentStyle={METRIK_CHART_TOOLTIP_STYLE}
                            formatter={(value, name) => [
                              `${value ?? 0} encargos`,
                              String(name ?? ''),
                            ]}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>

                    <div className="divide-y divide-border rounded-lg border border-border bg-bg px-3 py-1">
                      {serviceData.map((s) => (
                        <div
                          key={s.name}
                          className="flex items-center justify-between gap-2 py-1.5 text-xs tabular-nums"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              aria-hidden="true"
                              className={cn(
                                'size-2.5 rounded-full shrink-0',
                                SERVICE_DOT_CLASS[s.name] ?? 'bg-border-strong',
                              )}
                            />
                            <span className="truncate font-medium text-fg">{s.name}</span>
                          </div>
                          <div className="flex items-center gap-3 shrink-0 font-mono">
                            <span className="font-semibold text-fg">{num(s.value)}</span>
                            <span className="text-fg-muted">{s.centsPerWord} ¢/pal.</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </MetrikSectionCard>
              </div>

              {/* Gráficos Analíticos: Fila 2 (Gestores Horizontal + Facultades Horizontal con YAxis <= 112) */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
                <MetrikSectionCard
                  eyebrow="GESTIÓN OPERATIVA"
                  title="Gestores Unisimón con más encargos"
                  description="Personal editorial que tramitó encargos ante ENAGO. Clic en barra para filtrar gestor."
                  actions={
                    selectedRequester !== 'all' ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setSelectedRequester('all')}
                      >
                        Quitar gestor
                      </Button>
                    ) : null
                  }
                >
                  {topRequesters.length === 0 ? (
                    <EmptyState
                      icon={<Users aria-hidden="true" />}
                      title="Sin gestores registrados"
                      description="No hay encargos activos con gestor identificado en este filtro."
                    />
                  ) : (
                    <div className="h-64 sm:h-72 w-full min-w-0">
                      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                        <BarChart
                          data={topRequesters}
                          layout="vertical"
                          margin={{ top: 4, right: 16, left: 4, bottom: 0 }}
                        >
                          <CartesianGrid
                            strokeDasharray="3 3"
                            stroke={METRIK_CHART_COLORS.border}
                            horizontal={false}
                          />
                          <XAxis
                            type="number"
                            allowDecimals={false}
                            tick={METRIK_CHART_AXIS_TICK}
                          />
                          <YAxis
                            type="category"
                            dataKey="name"
                            width={112}
                            tick={METRIK_CHART_AXIS_TICK}
                            tickFormatter={(v: string) => truncateAxisLabel(v, 14)}
                          />
                          <Tooltip
                            contentStyle={METRIK_CHART_TOOLTIP_STYLE}
                            labelFormatter={(label, payload) => {
                              const full = (payload?.[0]?.payload as { name?: string } | undefined)
                                ?.name;
                              return full || label;
                            }}
                            formatter={(value, name) => [
                              name === 'Encargos'
                                ? `${value ?? 0} encargos`
                                : usd(Number(value ?? 0)),
                              String(name ?? ''),
                            ]}
                          />
                          <Bar
                            dataKey="count"
                            name="Encargos"
                            radius={[0, 6, 6, 0]}
                            onClick={(entry) => {
                              const reqName = (entry?.payload as { name?: string } | undefined)
                                ?.name;
                              if (reqName && reqName !== 'Sin registrar') {
                                setSelectedRequester((prev) =>
                                  prev === reqName ? 'all' : reqName,
                                );
                              }
                            }}
                          >
                            {topRequesters.map((r) => (
                              <Cell
                                key={r.name}
                                fill={
                                  selectedRequester === r.name
                                    ? METRIK_CHART_COLORS.coral
                                    : METRIK_CHART_COLORS.teal
                                }
                              />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </MetrikSectionCard>

                <MetrikSectionCard
                  eyebrow="PARTICIPACIÓN POR FACULTAD"
                  title="Encargos por facultad oficial"
                  description="Distribución de manuscritos atendidos según la unidad académica normalizada."
                >
                  {facultyData.length === 0 ? (
                    <EmptyState
                      icon={<Building2 aria-hidden="true" />}
                      title="Sin información de facultad"
                      description="No se registran encargos con facultad asociada en este periodo."
                    />
                  ) : (
                    <div className="h-64 sm:h-72 w-full min-w-0">
                      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                        <BarChart
                          data={facultyData}
                          layout="vertical"
                          margin={{ top: 4, right: 16, left: 4, bottom: 0 }}
                        >
                          <CartesianGrid
                            strokeDasharray="3 3"
                            stroke={METRIK_CHART_COLORS.border}
                            horizontal={false}
                          />
                          <XAxis
                            type="number"
                            allowDecimals={false}
                            tick={METRIK_CHART_AXIS_TICK}
                          />
                          <YAxis
                            type="category"
                            dataKey="short"
                            width={112}
                            tick={METRIK_CHART_AXIS_TICK}
                            tickFormatter={(v: string) => truncateAxisLabel(v, 14)}
                          />
                          <Tooltip
                            contentStyle={METRIK_CHART_TOOLTIP_STYLE}
                            labelFormatter={(label, payload) => {
                              const full = (payload?.[0]?.payload as { name?: string } | undefined)
                                ?.name;
                              return full || label;
                            }}
                            formatter={(value, name) => [
                              name === 'Encargos'
                                ? `${value ?? 0} encargos`
                                : usd(Number(value ?? 0)),
                              String(name ?? ''),
                            ]}
                          />
                          <Bar
                            dataKey="count"
                            name="Encargos"
                            radius={[0, 6, 6, 0]}
                            onClick={(entry) => {
                              const facName = (entry?.payload as { name?: string } | undefined)
                                ?.name;
                              if (facName) {
                                setSelectedFaculty(
                                  selectedFaculty === facName ? 'all' : facName,
                                );
                              }
                            }}
                          >
                            {facultyData.map((f) => (
                              <Cell
                                key={f.name}
                                fill={
                                  selectedFaculty === f.name
                                    ? METRIK_CHART_COLORS.teal
                                    : METRIK_CHART_COLORS.blue
                                }
                              />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </MetrikSectionCard>
              </div>

              {/* Gráficos Analíticos: Fila 3 (Cuartil Revista BarChart + CrossFilter de Cuartiles) */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
                <MetrikSectionCard
                  eyebrow="IMPACTO CIENTÍFICO"
                  title="Cuartil de la revista destino"
                  description={
                    stats.withQuartile > 0
                      ? `${stats.highImpactPct}% de los manuscritos con cuartil apuntan a revistas Q1/Q2 (${stats.highImpact} de ${stats.withQuartile}).`
                      : 'Sin información de cuartil reportada en este corte.'
                  }
                >
                  {quartileData.length === 0 ? (
                    <EmptyState
                      icon={<Layers aria-hidden="true" />}
                      title="Sin datos de cuartil"
                      description="Ajuste los filtros para visualizar manuscritos con revista destino."
                    />
                  ) : (
                    <div className="h-60 sm:h-64 w-full min-w-0">
                      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                        <BarChart
                          data={quartileData}
                          margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
                        >
                          <CartesianGrid
                            strokeDasharray="3 3"
                            stroke={METRIK_CHART_COLORS.border}
                            vertical={false}
                          />
                          <XAxis dataKey="name" tick={METRIK_CHART_AXIS_TICK} />
                          <YAxis allowDecimals={false} tick={METRIK_CHART_AXIS_TICK} />
                          <Tooltip
                            contentStyle={METRIK_CHART_TOOLTIP_STYLE}
                            formatter={(value, name) => [
                              name === 'Encargos'
                                ? `${value ?? 0} encargos`
                                : usd(Number(value ?? 0)),
                              String(name ?? ''),
                            ]}
                          />
                          <Bar
                            dataKey="value"
                            name="Encargos"
                            radius={[6, 6, 0, 0]}
                            onClick={(entry) => {
                              const qName = (entry?.payload as { name?: string } | undefined)?.name;
                              if (qName) {
                                setSelectedQuartile((prev) => (prev === qName ? 'all' : qName));
                              }
                            }}
                          >
                            {quartileData.map((q) => (
                              <Cell key={q.name} fill={q.color} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </MetrikSectionCard>

                <MetrikCrossFilterCard
                  eyebrow="FILTRO DE IMPACTO EDITORIAL"
                  title="Inversión y Volumen por Cuartil (Q1–Q4)"
                  icon={<Layers />}
                  rows={quartileCrossFilterRows}
                  selectedId={selectedQuartile === 'all' ? null : selectedQuartile}
                  onSelect={(id) => setSelectedQuartile((prev) => (prev === id ? 'all' : id))}
                  footer={
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      fullWidth
                      onClick={() => setActiveTab('tabla')}
                    >
                      Abrir tabla filtrada por cuartil ({num(filteredOrders.length)})
                    </Button>
                  }
                />
              </div>
            </TabsContent>

            {/* ─── PESTAÑA 3: REGISTRO DE ENCARGOS ─── */}
            <TabsContent value="tabla" className="space-y-4 sm:space-y-6 focus-visible:outline-none">
              <MetrikSectionCard
                eyebrow="TRAZABILIDAD DE ENCARGOS ENAGO"
                title={
                  canSeeMoney
                    ? 'Registro operativo de traducciones y edición'
                    : 'Mis encargos de traducción y edición gestionados'
                }
                description={
                  canSeeMoney
                    ? 'Consulte códigos UNISIL, investigadores, manuscritos, tiempos de entrega y valores descontados. Toque cualquier encargo para abrir su ficha completa.'
                    : 'Histórico nominal de encargos UNISIL gestionados directamente por ti y nuevos encargos tramitados desde tu bandeja operativa.'
                }
                actions={
                  <Badge tone="info" size="md" className="font-mono tabular-nums">
                    {canSeeMoney
                      ? `${num(filteredOrders.length)} encargos · ${usd(stats.totalUSD, 2)}`
                      : `${num(filteredOrders.length)} encargos gestionados`}
                  </Badge>
                }
              >
                <div className="space-y-4">
                  {/* Filtros Superiores Select Metri-K */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 min-w-0">
                    <div className="space-y-1 min-w-0">
                      <Label htmlFor="filter-facultad" className="text-xs text-fg-muted">
                        Facultad / Unidad
                      </Label>
                      <Select value={selectedFaculty} onValueChange={setSelectedFaculty}>
                        <SelectTrigger id="filter-facultad">
                          <SelectValue placeholder="Todas las facultades" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">Todas las facultades</SelectItem>
                          {faculties.map((f) => (
                            <SelectItem key={f} value={f}>
                              {shortFaculty(f)}
                            </SelectItem>
                          ))}
                          <SelectItem value="none">Sin facultad asignada</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1 min-w-0">
                      <Label htmlFor="filter-servicio" className="text-xs text-fg-muted">
                        Tipo de Servicio
                      </Label>
                      <Select value={selectedService} onValueChange={setSelectedService}>
                        <SelectTrigger id="filter-servicio">
                          <SelectValue placeholder="Todos los servicios" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">Todos los servicios</SelectItem>
                          {SERVICES.map((s) => (
                            <SelectItem key={s} value={s}>
                              {s}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1 min-w-0">
                      <Label htmlFor="filter-cuartil" className="text-xs text-fg-muted">
                        Cuartil Revista
                      </Label>
                      <Select value={selectedQuartile} onValueChange={setSelectedQuartile}>
                        <SelectTrigger id="filter-cuartil">
                          <SelectValue placeholder="Todos los cuartiles" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">Todos los cuartiles</SelectItem>
                          {QUARTILES.map((q) => (
                            <SelectItem key={q} value={q}>
                              {q}
                            </SelectItem>
                          ))}
                          <SelectItem value="S/C">Sin cuartil (S/C)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1 min-w-0">
                      <Label htmlFor="filter-estado" className="text-xs text-fg-muted">
                        Estado del Encargo
                      </Label>
                      <Select value={selectedStatus} onValueChange={setSelectedStatus}>
                        <SelectTrigger id="filter-estado">
                          <SelectValue placeholder="Todos los estados" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">Todos los estados</SelectItem>
                          {STATUSES.map((st) => (
                            <SelectItem key={st} value={st}>
                              {st}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <MetrikActiveFilterBar
                    visible={hasActiveFilters}
                    summary={activeFilterSummary}
                    onReset={resetFilters}
                  />

                  <MetrikDataTable
                    stackOnMobile
                    pageSize={15}
                    resetKey={`${serializedYears}-${selectedFaculty}-${selectedService}-${selectedQuartile}-${selectedStatus}-${selectedRequester}-${selectedResearcher}`}
                    searchFn={orderSearchFn}
                    searchPlaceholder="Buscar por código UNISIL, investigador, título, revista o facultad..."
                    searchAriaLabel="Buscar encargos por código UNISIL, investigador, título, revista o facultad"
                    columns={orderColumns}
                    data={filteredOrders}
                    onClearFilters={hasActiveFilters ? resetFilters : undefined}
                    emptyTitle={
                      !canSeeMoney && orders.length === 0
                        ? 'Sin encargos históricos UNISIL gestionados a tu nombre'
                        : 'No se encontraron encargos con los filtros seleccionados'
                    }
                    emptyDescription={
                      !canSeeMoney && orders.length === 0
                        ? 'Los servicios retrospectivos corresponden a quien los tramitó originalmente. Los nuevos encargos UNISIL que gestiones desde tu Bandeja de Solicitudes aparecerán aquí automáticamente.'
                        : 'Pruebe limpiando los criterios de búsqueda o restableciendo los filtros activos.'
                    }
                  />
                </div>
              </MetrikSectionCard>
            </TabsContent>
          </Tabs>
        </>
      )}

      {/* ─── 6A. SHEET DETALLE DE ENCARGO ─── */}
      <MetrikResponsiveSheet
        open={selectedOrder !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedOrder(null);
        }}
        eyebrow="FICHA DE ENCARGO · PROVEEDOR ENAGO"
        title={
          selectedOrder ? (
            <span className="font-mono">{selectedOrder.assignment_number}</span>
          ) : (
            'Detalle del encargo'
          )
        }
        description={
          selectedOrder
            ? `${selectedOrder.service} · Confirmado: ${fmtDate(selectedOrder.confirmed_on)}`
            : undefined
        }
        desktopClassName="sm:max-w-xl"
        footer={
          selectedOrder ? (
            <div className="w-full flex flex-wrap items-center justify-between gap-2">
              <MetrikNativeShareButton
                title={`Encargo ENAGO ${selectedOrder.assignment_number}`}
                text={buildOrderShareText(selectedOrder, canSeeMoney)}
                url={typeof window !== 'undefined' ? window.location.href : undefined}
                label="Compartir ficha"
              />
              <Button
                asChild
                variant="primary"
                size="sm"
                rightIcon={<ExternalLink className="size-3.5" aria-hidden="true" />}
              >
                <Link
                  href={`/articulos?q=${encodeURIComponent(selectedOrder.assignment_number || selectedOrder.manuscript_title || '')}`}
                >
                  Historia 360° del Artículo
                </Link>
              </Button>
            </div>
          ) : undefined
        }
      >
        {selectedOrder ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                tone={STATUS_BADGE_TONE[selectedOrder.status] ?? 'neutral'}
                size="md"
                dot
              >
                {selectedOrder.status}
              </Badge>
              <Badge
                tone={SERVICE_BADGE_TONE[selectedOrder.service] ?? 'neutral'}
                size="md"
              >
                {selectedOrder.service}
              </Badge>
              <Badge
                tone={QUARTILE_BADGE_TONE[selectedOrder.quartile || 'S/C'] ?? 'neutral'}
                size="md"
              >
                {selectedOrder.quartile ? `Cuartil ${selectedOrder.quartile}` : 'Sin cuartil'}
              </Badge>
              {canSeeMoney ? (
                <Badge
                  tone={selectedOrder.charged_to_deposit ? 'primary' : 'neutral'}
                  size="md"
                >
                  {selectedOrder.charged_to_deposit ? 'Descontado de bolsa' : 'Fuera de bolsa'}
                </Badge>
              ) : null}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 min-w-0">
              {(
                [
                  ...(canSeeMoney
                    ? ([
                        [
                          'Valor USD',
                          selectedOrder.fee_usd
                            ? usd(selectedOrder.fee_usd, 2)
                            : selectedOrder.quoted_off_deposit_usd
                              ? `${usd(selectedOrder.quoted_off_deposit_usd, 2)} (fuera del depósito)`
                              : '—',
                        ],
                        [
                          'Equivalente COP (TRM año)',
                          selectedOrder.fee_cop_estimado
                            ? `$${num(selectedOrder.fee_cop_estimado)} COP`
                            : '—',
                        ],
                      ] as Array<[string, string]>)
                    : []),
                  [
                    'Palabras procesadas',
                    selectedOrder.word_count ? num(selectedOrder.word_count) : '—',
                  ],
                  ...(canSeeMoney
                    ? ([
                        [
                          'Costo por palabra',
                          selectedOrder.fee_usd && selectedOrder.word_count
                            ? `${((selectedOrder.fee_usd / selectedOrder.word_count) * 100).toFixed(2)} ¢ USD`
                            : '—',
                        ],
                      ] as Array<[string, string]>)
                    : []),
                  ['Fecha de confirmación', fmtDate(selectedOrder.confirmed_on)],
                  ['Fecha de entrega', fmtDate(selectedOrder.delivered_on)],
                  [
                    'Tiempo de entrega',
                    selectedOrder.turnaround_days != null
                      ? `${selectedOrder.turnaround_days} días`
                      : '—',
                  ],
                  ['Prioridad / Inquiry', `${selectedOrder.priority || 'Standard'} · ${selectedOrder.inquiry_number || 'S/N'}`],
                  [
                    'Investigador(es)',
                    selectedOrder.investigador_estandarizado ||
                      selectedOrder.researcher_team ||
                      '—',
                  ],
                  ['Cédula / ID Docente', selectedOrder.cedula || '—'],
                  ['Correo investigador', selectedOrder.researcher_email || '—'],
                  ['Gestionado por', selectedOrder.requested_by || '—'],
                  [
                    'Facultad / Unidad',
                    selectedOrder.facultad ? shortFaculty(selectedOrder.facultad) : '—',
                  ],
                  ['Revista destino', selectedOrder.journal || '—'],
                ] as Array<[string, string]>
              ).map(([label, val]) => (
                <div
                  key={label}
                  className="rounded-lg border border-border bg-bg px-3 py-2.5 min-w-0 space-y-0.5"
                >
                  <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                    {label}
                  </div>
                  <div className="text-xs sm:text-sm font-medium text-fg break-words tabular-nums">
                    {val}
                  </div>
                </div>
              ))}

              <div className="sm:col-span-2 rounded-lg border border-border bg-bg px-3 py-2.5 min-w-0 space-y-0.5">
                <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                  Título del manuscrito
                </div>
                <div className="text-xs sm:text-sm font-medium text-fg break-words">
                  {selectedOrder.manuscript_title || '—'}
                </div>
              </div>
            </div>

            {selectedOrder.notes ? (
              <Alert tone="info">
                <AlertTitle>Observaciones del encargo</AlertTitle>
                <AlertDescription>{selectedOrder.notes}</AlertDescription>
              </Alert>
            ) : null}
          </div>
        ) : null}
      </MetrikResponsiveSheet>

      {/* ─── 6B. SHEET NUEVO ENCARGO ENAGO ─── */}
      <MetrikResponsiveSheet
        open={showNewOrderModal}
        onOpenChange={setShowNewOrderModal}
        eyebrow="REGISTRO OPERATIVO · MEMBRESÍA UNISIL"
        title="Nuevo Encargo ENAGO"
        description="Complete los metadatos del servicio editorial. Se vinculará automáticamente con el Directorio Maestro Docente si coincide el investigador."
        desktopClassName="sm:max-w-xl"
        footer={
          <div className="w-full flex flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowNewOrderModal(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={saving}
              leftIcon={<CheckCircle2 className="size-3.5" aria-hidden="true" />}
              onClick={handleSaveOrder}
            >
              Guardar Encargo
            </Button>
          </div>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 min-w-0">
          <div className="space-y-1.5 min-w-0">
            <Label htmlFor="f-assignment" required>
              N° de asignación
            </Label>
            <Input
              id="f-assignment"
              value={orderForm.assignment_number}
              placeholder="Ej. UNISIL-420"
              onChange={(e) =>
                setOrderForm((prev) => ({ ...prev, assignment_number: e.target.value }))
              }
            />
          </div>

          <div className="space-y-1.5 min-w-0">
            <Label htmlFor="f-service">Servicio contratado</Label>
            <Select
              value={orderForm.service}
              onValueChange={(val) => setOrderForm((prev) => ({ ...prev, service: val }))}
            >
              <SelectTrigger id="f-service">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SERVICES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5 min-w-0">
            <Label htmlFor="f-confirmed">Fecha de confirmación</Label>
            <Input
              id="f-confirmed"
              type="date"
              value={orderForm.confirmed_on}
              onChange={(e) =>
                setOrderForm((prev) => ({ ...prev, confirmed_on: e.target.value }))
              }
            />
          </div>

          <div className="space-y-1.5 min-w-0">
            <Label htmlFor="f-delivered">Fecha de entrega</Label>
            <Input
              id="f-delivered"
              type="date"
              value={orderForm.delivered_on}
              onChange={(e) =>
                setOrderForm((prev) => ({ ...prev, delivered_on: e.target.value }))
              }
            />
          </div>

          <div className="space-y-1.5 min-w-0">
            <Label htmlFor="f-words">Número de palabras</Label>
            <Input
              id="f-words"
              type="number"
              min="0"
              placeholder="0"
              value={orderForm.word_count}
              onChange={(e) =>
                setOrderForm((prev) => ({ ...prev, word_count: e.target.value }))
              }
            />
          </div>

          <div className="space-y-1.5 min-w-0">
            <Label htmlFor="f-fee">Valor (USD)</Label>
            <Input
              id="f-fee"
              type="number"
              min="0"
              step="0.01"
              placeholder="0.00"
              value={orderForm.fee_usd}
              onChange={(e) => setOrderForm((prev) => ({ ...prev, fee_usd: e.target.value }))}
            />
          </div>

          <div className="space-y-1.5 min-w-0">
            <Label htmlFor="f-status">Estado</Label>
            <Select
              value={orderForm.status}
              onValueChange={(val) => setOrderForm((prev) => ({ ...prev, status: val }))}
            >
              <SelectTrigger id="f-status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUSES.map((st) => (
                  <SelectItem key={st} value={st}>
                    {st}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5 min-w-0">
            <Label htmlFor="f-requester">Gestionado por</Label>
            <Input
              id="f-requester"
              list="requesters-list"
              placeholder="Gestor editorial"
              value={orderForm.requested_by}
              onChange={(e) =>
                setOrderForm((prev) => ({ ...prev, requested_by: e.target.value }))
              }
            />
            <datalist id="requesters-list">
              {requesters.map((r) => (
                <option key={r} value={r} />
              ))}
            </datalist>
          </div>

          <div className="sm:col-span-2 space-y-1.5 min-w-0">
            <Label htmlFor="f-team">
              Docente / Equipo de investigadores (Directorio Maestro Unisimón)
            </Label>
            <Input
              id="f-team"
              list="docentes-master-enago"
              placeholder="Escriba nombre o seleccione docente del directorio..."
              value={orderForm.researcher_team}
              onChange={(e) => {
                const val = e.target.value;
                const hit = docentesOptions.find(
                  (d) => d.name === val || `${d.name} y equipo` === val,
                );
                setOrderForm((prev) => ({
                  ...prev,
                  researcher_team: val,
                  facultad:
                    hit?.faculty && hit.faculty !== 'Sin Facultad Asignada'
                      ? hit.faculty
                      : prev.facultad,
                  researcher_email:
                    !prev.researcher_email && hit?.email ? hit.email : prev.researcher_email,
                }));
              }}
            />
            <datalist id="docentes-master-enago">
              {docentesOptions.map((d) => (
                <option
                  key={d.id}
                  value={d.name}
                  label={`CC ${d.docId || 'S/D'} · ${d.faculty || ''}`}
                />
              ))}
            </datalist>
          </div>

          <div className="sm:col-span-2 space-y-1.5 min-w-0">
            <Label htmlFor="f-email">Correo del investigador</Label>
            <Input
              id="f-email"
              type="email"
              placeholder="investigador@unisimon.edu.co"
              value={orderForm.researcher_email}
              onChange={(e) =>
                setOrderForm((prev) => ({ ...prev, researcher_email: e.target.value }))
              }
            />
          </div>

          <div className="sm:col-span-2 space-y-1.5 min-w-0">
            <Label htmlFor="f-title">Título del manuscrito</Label>
            <Input
              id="f-title"
              placeholder="Título del artículo científico"
              value={orderForm.manuscript_title}
              onChange={(e) =>
                setOrderForm((prev) => ({ ...prev, manuscript_title: e.target.value }))
              }
            />
          </div>

          <div className="space-y-1.5 min-w-0">
            <Label htmlFor="f-journal">Revista destino</Label>
            <Input
              id="f-journal"
              list="journals-list"
              placeholder="Nombre de la revista"
              value={orderForm.journal}
              onChange={(e) => setOrderForm((prev) => ({ ...prev, journal: e.target.value }))}
            />
            <datalist id="journals-list">
              {journals.map((j) => (
                <option key={j} value={j} />
              ))}
            </datalist>
          </div>

          <div className="space-y-1.5 min-w-0">
            <Label htmlFor="f-quartile">Cuartil de la revista</Label>
            <Select
              value={orderForm.quartile || '__none__'}
              onValueChange={(val) =>
                setOrderForm((prev) => ({ ...prev, quartile: val === '__none__' ? '' : val }))
              }
            >
              <SelectTrigger id="f-quartile">
                <SelectValue placeholder="Sin cuartil" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">Sin cuartil</SelectItem>
                {QUARTILES.map((q) => (
                  <SelectItem key={q} value={q}>
                    {q}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="sm:col-span-2 space-y-1.5 min-w-0">
            <Label htmlFor="f-faculty">Facultad / Departamento Oficial</Label>
            <Select
              value={orderForm.facultad || '__none__'}
              onValueChange={(val) =>
                setOrderForm((prev) => ({ ...prev, facultad: val === '__none__' ? '' : val }))
              }
            >
              <SelectTrigger id="f-faculty">
                <SelectValue placeholder="Seleccionar Facultad / Departamento" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">— Seleccionar Facultad / Departamento —</SelectItem>
                {OFFICIAL_UNISIMON_FACULTIES.map((f) => (
                  <SelectItem key={f} value={f}>
                    {f}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="sm:col-span-2 space-y-1.5 min-w-0">
            <Label htmlFor="f-notes">Observaciones</Label>
            <Textarea
              id="f-notes"
              rows={2}
              placeholder="Notas adicionales o número de cotización..."
              value={orderForm.notes}
              onChange={(e) => setOrderForm((prev) => ({ ...prev, notes: e.target.value }))}
            />
          </div>

          <div className="sm:col-span-2 flex items-center gap-2.5 pt-1">
            <Checkbox
              id="f-charged"
              checked={orderForm.charged_to_deposit}
              onCheckedChange={(checked) =>
                setOrderForm((prev) => ({ ...prev, charged_to_deposit: checked === true }))
              }
            />
            <Label htmlFor="f-charged" className="cursor-pointer font-medium">
              Descontar del paquete prepagado en dólares
            </Label>
          </div>

          {orderForm.charged_to_deposit ? (
            <div className="sm:col-span-2 space-y-2.5">
              {(() => {
                const fee = parseFloat(String(orderForm.fee_usd)) || 0;
                const after = Math.round((balance.available - fee) * 100) / 100;
                return (
                  <>
                    <div className="grid grid-cols-3 gap-2 rounded-xl border border-border bg-bg p-3 text-xs tabular-nums">
                      <div>
                        <span className="block text-[10px] font-mono uppercase text-fg-subtle">
                          Saldo actual
                        </span>
                        <strong className="font-mono text-sm text-fg">
                          {usd(balance.available, 2)}
                        </strong>
                      </div>
                      <div>
                        <span className="block text-[10px] font-mono uppercase text-fg-subtle">
                          Este servicio
                        </span>
                        <strong className="font-mono text-sm text-danger">
                          − {usd(fee, 2)}
                        </strong>
                      </div>
                      <div>
                        <span className="block text-[10px] font-mono uppercase text-fg-subtle">
                          Nuevo saldo
                        </span>
                        <strong
                          className={cn(
                            'font-mono text-sm',
                            after < 0
                              ? 'text-danger'
                              : after < LOW_BALANCE_USD
                                ? 'text-warning'
                                : 'text-success',
                          )}
                        >
                          {usd(after, 2)}
                        </strong>
                      </div>
                    </div>
                    {after < 0 ? (
                      <Alert tone="danger">
                        <AlertTitle>Saldo insuficiente en la bolsa prepagada</AlertTitle>
                        <AlertDescription>
                          El paquete actual no cubre este encargo. Gestione una recarga con ENAGO.
                        </AlertDescription>
                      </Alert>
                    ) : null}
                  </>
                );
              })()}
            </div>
          ) : null}
        </div>
      </MetrikResponsiveSheet>

      {/* ─── 6C. DIALOG REGISTRAR DEPÓSITO ENAGO ─── */}
      <Dialog open={showDepositModal} onOpenChange={setShowDepositModal}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Registrar Depósito a ENAGO</DialogTitle>
            <DialogDescription>
              Registre una nueva compra o recarga de bolsa prepagada en dólares para actualizar el
              saldo disponible.
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 py-2">
            <div className="sm:col-span-2 space-y-1.5">
              <Label htmlFor="d-date" required>
                Fecha de acreditación
              </Label>
              <Input
                id="d-date"
                type="date"
                value={depositForm.deposit_date}
                onChange={(e) =>
                  setDepositForm((prev) => ({ ...prev, deposit_date: e.target.value }))
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="d-amount" required>
                Monto bruto (USD)
              </Label>
              <Input
                id="d-amount"
                type="number"
                min="0"
                step="0.01"
                placeholder="0.00"
                value={depositForm.amount_usd}
                onChange={(e) =>
                  setDepositForm((prev) => ({ ...prev, amount_usd: e.target.value }))
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="d-tax">Retención / comisión (USD)</Label>
              <Input
                id="d-tax"
                type="number"
                min="0"
                step="0.01"
                placeholder="0.00"
                value={depositForm.withholding_tax_usd}
                onChange={(e) =>
                  setDepositForm((prev) => ({ ...prev, withholding_tax_usd: e.target.value }))
                }
              />
            </div>

            <div className="sm:col-span-2 rounded-lg border border-border bg-bg px-3.5 py-2.5 flex items-center justify-between text-xs tabular-nums">
              <span className="font-mono uppercase tracking-wider text-fg-subtle">
                Neto acreditado en bolsa
              </span>
              <strong className="font-mono text-sm font-semibold text-success">
                {usd(depositNetPreview, 2)}
              </strong>
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <Label htmlFor="d-notes">Notas / Orden de compra</Label>
              <Textarea
                id="d-notes"
                rows={2}
                placeholder="Referencia de pago internacional u observaciones..."
                value={depositForm.notes}
                onChange={(e) =>
                  setDepositForm((prev) => ({ ...prev, notes: e.target.value }))
                }
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowDepositModal(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={saving}
              leftIcon={<CheckCircle2 className="size-3.5" aria-hidden="true" />}
              onClick={handleSaveDeposit}
            >
              Guardar Depósito
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </MetrikPageShell>
  );
}
