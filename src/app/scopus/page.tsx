'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { readInstantClientCache, writeInstantClientCache } from '@/lib/clientFastCache';
import { readInitialUrlParam, syncParamsToUrl } from '@/lib/useUrlSyncedState';
import {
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
  Award,
  BookOpen,
  Building2,
  Calendar,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  Globe,
  Layers,
  Receipt,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Label,
  METRIK_CHART_AXIS_TICK,
  METRIK_CHART_COLORS,
  METRIK_CHART_TOOLTIP_STYLE,
  MetrikActiveFilterBar,
  MetrikChipFilterBar,
  MetrikCrossFilterCard,
  MetrikErrorState,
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
  cn,
  toast,
  type MetrikBadgeTone,
  type MetrikChipFilterItem,
  type MetrikCrossFilterRow,
  type MetrikKpiItem,
} from '@/components/ui/metrik-patterns';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';

const PipelineAfidWorkspace = dynamic(
  () => import('@/components/PipelineAfidWorkspace'),
  { loading: () => <MetrikLoadingState kpiCount={4} rows={5} /> },
);

const SCOPUS_TABS = ['dashboard', 'catalogo', 'autores', 'ods', 'afid'] as const;
type ScopusTab = (typeof SCOPUS_TABS)[number];

type RechartsTooltipValue =
  | number
  | string
  | ReadonlyArray<number | string>
  | undefined;

interface ScopusPublication {
  eid: string;
  doi?: string | null;
  title: string;
  journal_name?: string | null;
  issn?: string | null;
  e_issn?: string | null;
  volume?: string | null;
  page_range?: string | null;
  cover_date?: string | null;
  pub_year?: number | null;
  subtype?: string | null;
  subtype_description?: string | null;
  cited_by_count?: number | null;
  open_access?: boolean | null;
  creator?: string | null;
  authors_summary?: string | null;
  unisimon_author_ids?: string[] | null;
  unisimon_author_names?: string[] | null;
  campuses?: string[] | null;
  countries?: string[] | null;
  is_international_collab?: boolean | null;
  faculty_name?: string | null;
  program_name?: string | null;
  scimago_quartile?: string | null;
  has_apc_support?: boolean | null;
  apc_payment_id?: string | null;
  apc_paid_cop?: number | null;
  has_enago_support?: boolean | null;
  sdg_goals?: number[] | null;
  sdg_source?: string | null;
  auth_keywords?: string | null;
  abstract_text?: string | null;
  synced_at?: string | null;
}

interface SdgDefinition {
  sdg: number;
  code: string;
  shortTitle: string;
  title?: string;
}

interface PartnerCountry {
  country: string;
  count: number;
}

interface ScopusCatalogPayload {
  canSync?: boolean;
  facultyScope?: string | null;
  faculties?: string[];
  sdgDefinitions?: SdgDefinition[];
  topPartnerCountries?: PartnerCountry[];
  publications?: ScopusPublication[];
  summary?: {
    syncedAt?: string | null;
  };
}

interface AuthorRow {
  rank: number;
  name: string;
  auIds: string[];
  faculty: string;
  campuses: string[];
  papers: number;
  q1q2: number;
  q1q2Pct: number;
  citations: number;
  apcCount: number;
  organicCount: number;
}

const QUARTILE_CHART_COLORS: Record<string, string> = {
  Q1: METRIK_CHART_COLORS.teal,
  Q2: METRIK_CHART_COLORS.blue,
  Q3: METRIK_CHART_COLORS.amber,
  Q4: METRIK_CHART_COLORS.tealDark,
  'S/C': METRIK_CHART_COLORS.slate,
};

const QUARTILE_DOT_CLASSES: Record<string, string> = {
  Q1: 'bg-success',
  Q2: 'bg-info',
  Q3: 'bg-warning',
  Q4: 'bg-primary',
  'S/C': 'bg-border-strong',
};

function getQuartileBadgeTone(quartile?: string | null): MetrikBadgeTone {
  switch (quartile) {
    case 'Q1':
      return 'success';
    case 'Q2':
      return 'info';
    case 'Q3':
      return 'warning';
    case 'Q4':
      return 'primary';
    default:
      return 'neutral';
  }
}

function cleanDoiString(raw?: string | null): string {
  if (!raw) return '';
  return String(raw)
    .trim()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '');
}

function shortenFacultyLabel(faculty: string): string {
  return faculty
    .replace('Departamento de Ciencias Sociales y Humanas', 'C. Sociales')
    .replace('Ciencias Básicas y Biomédicas', 'Básicas y Biom.')
    .replace('Ciencias Jurídicas y Sociales', 'Jurídicas y Soc.')
    .replace('Administración y Negocios', 'Adm. y Negocios')
    .replace('Ciencias de la Salud', 'C. de la Salud')
    .replace('Facultad de Ingenierías', 'Ingenierías');
}

function formatCOP(value: number): string {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(Number.isFinite(value) ? value : 0);
}

function toNumericTooltipValue(v: RechartsTooltipValue): number {
  if (Array.isArray(v)) {
    const first = Number(v[0]);
    return Number.isFinite(first) ? first : 0;
  }
  const parsed = Number(v);
  return Number.isFinite(parsed) ? parsed : 0;
}

export default function ScopusInstitutionalCatalogPage() {
  const [data, setData] = useState<ScopusCatalogPayload | null>(() =>
    readInstantClientCache<ScopusCatalogPayload>('scopus-catalog'),
  );
  const [loading, setLoading] = useState<boolean>(
    () => !readInstantClientCache<ScopusCatalogPayload>('scopus-catalog'),
  );
  const [refreshing, setRefreshing] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [afidPendingCount, setAfidPendingCount] = useState<number | null>(null);

  // URL-synced filters (?tab=...&year=...&fac=...&q=...&apc=...&scope=...&docType=...&sdg=...)
  const [activeTab, setActiveTab] = useState<ScopusTab>(() =>
    readInitialUrlParam('tab', 'dashboard', SCOPUS_TABS),
  );
  const [yearFilter, setYearFilter] = useState<string>(() =>
    readInitialUrlParam('year', 'ALL'),
  );
  const [facultyFilter, setFacultyFilter] = useState<string>(() =>
    readInitialUrlParam('fac', 'ALL'),
  );
  const [quartileFilter, setQuartileFilter] = useState<string>(() =>
    readInitialUrlParam('q', 'ALL'),
  );
  const [apcFilter, setApcFilter] = useState<string>(() =>
    readInitialUrlParam('apc', 'ALL'),
  );
  const [scopeFilter, setScopeFilter] = useState<string>(() =>
    readInitialUrlParam('scope', 'ALL'),
  );
  const [docTypeFilter, setDocTypeFilter] = useState<string>(() =>
    readInitialUrlParam('docType', 'ALL'),
  );
  const [sdgFilter, setSdgFilter] = useState<string>(() =>
    readInitialUrlParam('sdg', 'ALL'),
  );
  const [entityFilter, setEntityFilter] = useState<string>(() =>
    readInitialUrlParam('author', ''),
  );

  // Detail Sheet state
  const [selectedPub, setSelectedPub] = useState<ScopusPublication | null>(null);
  const [detailFull, setDetailFull] = useState<ScopusPublication | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  useEffect(() => {
    syncParamsToUrl(
      {
        tab: activeTab,
        year: yearFilter,
        fac: facultyFilter,
        q: quartileFilter,
        apc: apcFilter,
        scope: scopeFilter,
        docType: docTypeFilter,
        sdg: sdgFilter,
        author: entityFilter,
      },
      {
        tab: 'dashboard',
        year: 'ALL',
        fac: 'ALL',
        q: 'ALL',
        apc: 'ALL',
        scope: 'ALL',
        docType: 'ALL',
        sdg: 'ALL',
        author: '',
      },
    );
  }, [
    activeTab,
    yearFilter,
    facultyFilter,
    quartileFilter,
    apcFilter,
    scopeFilter,
    docTypeFilter,
    sdgFilter,
    entityFilter,
  ]);

  const loadCatalog = useCallback(async (forceRefresh = false) => {
    try {
      const [catalogRes] = await Promise.all([
        fetch(`/api/scopus-catalog${forceRefresh ? '?refresh=1' : ''}`, {
          cache: 'no-store',
        }),
        fetch(`/api/pipeline-afid${forceRefresh ? '?refresh=1' : ''}`, {
          cache: 'no-store',
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((j: { afidRecoveries?: Array<{ recovery_status?: string }> } | null) => {
            if (j && Array.isArray(j.afidRecoveries)) {
              const pending = j.afidRecoveries.filter(
                (item) =>
                  item.recovery_status !== 'RECUPERADO_VERIFICADO' &&
                  item.recovery_status !== 'DESCARTADO_EXTERNO',
              ).length;
              setAfidPendingCount(pending);
            }
          })
          .catch(() => null),
      ]);

      if (!catalogRes.ok) {
        const errBody = await catalogRes.json().catch(() => null);
        throw new Error(
          errBody?.error || 'No fue posible consultar el catálogo institucional Scopus.',
        );
      }

      const json = (await catalogRes.json()) as ScopusCatalogPayload;
      writeInstantClientCache('scopus-catalog', json);
      setData(json);
      setLoadError(null);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Error de conexión al consultar el catálogo Scopus.';
      setLoadError(msg);
      if (forceRefresh) {
        toast.error(msg);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadCatalog(false);
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadCatalog]);

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      await loadCatalog(true);
      toast.success('Catálogo Scopus actualizado desde el servidor.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleSyncCurrentYear = async () => {
    setSyncing(true);
    try {
      const res = await fetch('/api/scopus-catalog', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ year: 2026 }),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => null);
        throw new Error(errJson?.error || 'Error al sincronizar vigencia 2026 con Elsevier.');
      }
      const syncResult = (await res.json()) as { syncedCount?: number; year?: number };
      await loadCatalog(true);
      toast.success(
        `Sincronización Elsevier ${syncResult.year ?? 2026} completada (${syncResult.syncedCount ?? 0} registros procesados).`,
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'No fue posible sincronizar Elsevier API.',
      );
    } finally {
      setSyncing(false);
    }
  };

  const openDetail = useCallback(async (pub: ScopusPublication) => {
    setSelectedPub(pub);
    setDetailFull(null);
    setDetailLoading(true);
    try {
      const res = await fetch(
        `/api/scopus-catalog?eid=${encodeURIComponent(pub.eid)}`,
        { cache: 'no-store' },
      ).catch(() => null);
      if (res && res.ok) {
        const j = (await res.json()) as { publication?: ScopusPublication | null };
        if (j.publication) {
          setDetailFull(j.publication);
        }
      }
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const publications = useMemo<ScopusPublication[]>(
    () => data?.publications ?? [],
    [data],
  );
  const sdgDefinitions = useMemo<SdgDefinition[]>(
    () => data?.sdgDefinitions ?? [],
    [data],
  );

  // Single-pass over full universe for year chip counts and annual evolution (2017..2026)
  const { yearCounts, annualChartData } = useMemo(() => {
    const counts: Record<string, number> = {
      '2026': 0,
      '2025': 0,
      '2024': 0,
      '2023': 0,
      '2022': 0,
      '2021': 0,
      '2020': 0,
      LE_2019: 0,
    };

    const annualMap = new Map<
      number,
      {
        year: string;
        Organicos: number;
        ConAPC: number;
        Q1Q2: number;
        Citaciones: number;
        Total: number;
      }
    >();
    for (let y = 2017; y <= 2026; y++) {
      annualMap.set(y, {
        year: String(y),
        Organicos: 0,
        ConAPC: 0,
        Q1Q2: 0,
        Citaciones: 0,
        Total: 0,
      });
    }

    for (const p of publications) {
      const rawYr = Number(p.pub_year || 0);
      if (rawYr >= 2026) {
        counts['2026'] += 1;
      } else if (rawYr >= 2020 && rawYr <= 2025) {
        counts[String(rawYr)] += 1;
      } else if (rawYr > 0 && rawYr <= 2019) {
        counts.LE_2019 += 1;
      }

      const chartYr = rawYr >= 2026 ? 2026 : rawYr;
      const bucket = annualMap.get(chartYr);
      if (bucket) {
        bucket.Total += 1;
        if (p.has_apc_support) {
          bucket.ConAPC += 1;
        } else {
          bucket.Organicos += 1;
        }
        if (p.scimago_quartile === 'Q1' || p.scimago_quartile === 'Q2') {
          bucket.Q1Q2 += 1;
        }
        bucket.Citaciones += Number(p.cited_by_count || 0);
      }
    }

    return {
      yearCounts: counts,
      annualChartData: Array.from(annualMap.values()),
    };
  }, [publications]);

  // Filtered universe driving KPIs, cross-filter cards, charts, authors, SDGs & catalog
  const filteredPubs = useMemo(() => {
    const entityNeedle = entityFilter.trim().toLowerCase();

    return publications.filter((p) => {
      const yr = Number(p.pub_year || 0);
      if (yearFilter !== 'ALL') {
        if (yearFilter === '2026' && yr < 2026) return false;
        if (
          yearFilter !== '2026' &&
          yearFilter !== 'LE_2019' &&
          String(yr) !== yearFilter
        ) {
          return false;
        }
        if (yearFilter === 'LE_2019' && yr > 2019) return false;
      }

      if (facultyFilter !== 'ALL') {
        if (facultyFilter === 'UNASSIGNED') {
          if (p.faculty_name) return false;
        } else if (p.faculty_name !== facultyFilter) {
          return false;
        }
      }

      if (quartileFilter !== 'ALL') {
        if (quartileFilter === 'Q1_Q2') {
          if (p.scimago_quartile !== 'Q1' && p.scimago_quartile !== 'Q2') {
            return false;
          }
        } else if ((p.scimago_quartile || 'S/C') !== quartileFilter) {
          return false;
        }
      }

      if (
        (apcFilter === 'APC' || apcFilter === 'WITH_APC') &&
        !p.has_apc_support
      ) {
        return false;
      }
      if (
        (apcFilter === 'ORGANIC' || apcFilter === 'ORGANIC_NO_APC') &&
        p.has_apc_support
      ) {
        return false;
      }

      if (
        scopeFilter === 'BARRANQUILLA' &&
        !(p.campuses ?? []).includes('Barranquilla')
      ) {
        return false;
      }
      if (scopeFilter === 'CUCUTA' && !(p.campuses ?? []).includes('Cúcuta')) {
        return false;
      }
      if (scopeFilter === 'INTL' && !p.is_international_collab) return false;
      if (scopeFilter === 'OA' && !p.open_access) return false;

      if (
        docTypeFilter === 'AR_RE' &&
        p.subtype !== 'ar' &&
        p.subtype !== 're'
      ) {
        return false;
      }
      if (
        docTypeFilter === 'OTHER' &&
        (p.subtype === 'ar' || p.subtype === 're')
      ) {
        return false;
      }

      if (sdgFilter !== 'ALL') {
        const goalNum = Number(sdgFilter);
        if (!Array.isArray(p.sdg_goals) || !p.sdg_goals.includes(goalNum)) {
          return false;
        }
      }

      if (entityNeedle) {
        const haystack = [
          p.title ?? '',
          p.authors_summary ?? '',
          (p.unisimon_author_names ?? []).join(' '),
          (p.unisimon_author_ids ?? []).join(' '),
          p.journal_name ?? '',
          (p.countries ?? []).join(' '),
          p.doi ?? '',
          p.eid ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(entityNeedle)) return false;
      }

      return true;
    });
  }, [
    publications,
    yearFilter,
    facultyFilter,
    quartileFilter,
    apcFilter,
    scopeFilter,
    docTypeFilter,
    sdgFilter,
    entityFilter,
  ]);

  // Combined single-pass aggregations on filteredPubs (Vercel js-combine-iterations)
  const {
    metrics,
    facultyChartData,
    unassignedFacultyStats,
    filteredAuthors,
    topJournals,
    partnerCountries,
    sdgGrid,
  } = useMemo(() => {
    const total = filteredPubs.length;
    let arRe = 0;
    let q1 = 0;
    let q2 = 0;
    let q3 = 0;
    let q4 = 0;
    let withApc = 0;
    let citations = 0;
    let intl = 0;
    let oa = 0;
    let cucuta = 0;
    let unassignedTotal = 0;
    let unassignedQ1Q2 = 0;

    const facMap = new Map<
      string,
      {
        name: string;
        shortName: string;
        Total: number;
        Q1Q2: number;
        ConAPC: number;
      }
    >();
    for (const f of data?.faculties ?? []) {
      facMap.set(f, {
        name: f,
        shortName: shortenFacultyLabel(f),
        Total: 0,
        Q1Q2: 0,
        ConAPC: 0,
      });
    }

    const authorMap = new Map<
      string,
      {
        name: string;
        auIdsSet: Set<string>;
        faculty: string;
        campusesSet: Set<string>;
        papers: number;
        q1q2: number;
        citations: number;
        apcCount: number;
      }
    >();

    const journalMap = new Map<
      string,
      { journal: string; quartile: string; count: number; citations: number }
    >();

    const countryMap = new Map<string, number>();

    const sdgAccMap = new Map<
      number,
      { count: number; q1q2: number; citations: number }
    >();
    for (const def of sdgDefinitions) {
      sdgAccMap.set(def.sdg, { count: 0, q1q2: 0, citations: 0 });
    }

    for (const p of filteredPubs) {
      const isArRe = p.subtype === 'ar' || p.subtype === 're';
      if (isArRe) arRe += 1;

      const q = p.scimago_quartile || 'S/C';
      const isQ1Q2 = q === 'Q1' || q === 'Q2';
      if (q === 'Q1') q1 += 1;
      else if (q === 'Q2') q2 += 1;
      else if (q === 'Q3') q3 += 1;
      else if (q === 'Q4') q4 += 1;

      const hasApc = Boolean(p.has_apc_support);
      if (hasApc) withApc += 1;

      const citeCount = Number(p.cited_by_count || 0);
      citations += citeCount;

      if (p.is_international_collab) intl += 1;
      if (p.open_access) oa += 1;

      const pubCampuses = p.campuses ?? [];
      if (pubCampuses.includes('Cúcuta')) cucuta += 1;

      if (p.faculty_name && facMap.has(p.faculty_name)) {
        const fc = facMap.get(p.faculty_name)!;
        fc.Total += 1;
        if (isQ1Q2) fc.Q1Q2 += 1;
        if (hasApc) fc.ConAPC += 1;
      } else {
        unassignedTotal += 1;
        if (isQ1Q2) unassignedQ1Q2 += 1;
      }

      const uNames = Array.isArray(p.unisimon_author_names)
        ? p.unisimon_author_names
        : [];
      const uIds = Array.isArray(p.unisimon_author_ids)
        ? p.unisimon_author_ids
        : [];

      uNames.forEach((rawNm, idx) => {
        const nm = String(rawNm).trim();
        if (!nm || nm.length < 4) return;
        let entry = authorMap.get(nm);
        if (!entry) {
          entry = {
            name: nm,
            auIdsSet: new Set<string>(),
            faculty: p.faculty_name || 'Multidisciplinar',
            campusesSet: new Set<string>(),
            papers: 0,
            q1q2: 0,
            citations: 0,
            apcCount: 0,
          };
          authorMap.set(nm, entry);
        }
        if (entry.faculty === 'Multidisciplinar' && p.faculty_name) {
          entry.faculty = p.faculty_name;
        }
        const pairedId = uIds[idx];
        if (pairedId) entry.auIdsSet.add(String(pairedId));
        for (const cp of pubCampuses) {
          if (cp) entry.campusesSet.add(cp);
        }
        entry.papers += 1;
        if (isQ1Q2) entry.q1q2 += 1;
        entry.citations += citeCount;
        if (hasApc) entry.apcCount += 1;
      });

      const jName = String(p.journal_name || '').trim();
      if (jName) {
        let jItem = journalMap.get(jName);
        if (!jItem) {
          jItem = { journal: jName, quartile: q, count: 0, citations: 0 };
          journalMap.set(jName, jItem);
        }
        jItem.count += 1;
        jItem.citations += citeCount;
      }

      for (const c of p.countries ?? []) {
        const trimmedCountry = String(c || '').trim();
        if (trimmedCountry && !/^colombia$/i.test(trimmedCountry)) {
          countryMap.set(
            trimmedCountry,
            (countryMap.get(trimmedCountry) ?? 0) + 1,
          );
        }
      }

      if (Array.isArray(p.sdg_goals)) {
        for (const goal of p.sdg_goals) {
          const sdgEntry = sdgAccMap.get(goal);
          if (sdgEntry) {
            sdgEntry.count += 1;
            if (isQ1Q2) sdgEntry.q1q2 += 1;
            sdgEntry.citations += citeCount;
          }
        }
      }
    }

    const sc = Math.max(0, total - q1 - q2 - q3 - q4);
    const organic = Math.max(0, total - withApc);
    const q1q2 = q1 + q2;

    const computedMetrics = {
      total,
      arRe,
      otherTypes: Math.max(0, total - arRe),
      q1,
      q2,
      q3,
      q4,
      sc,
      q1q2,
      q1q2Pct: total > 0 ? Math.round((q1q2 / total) * 1000) / 10 : 0,
      withApc,
      organic,
      organicPct: total > 0 ? Math.round((organic / total) * 1000) / 10 : 0,
      citations,
      avgCitations: total > 0 ? Math.round((citations / total) * 10) / 10 : 0,
      intl,
      intlPct: total > 0 ? Math.round((intl / total) * 1000) / 10 : 0,
      oa,
      oaPct: total > 0 ? Math.round((oa / total) * 1000) / 10 : 0,
      cucuta,
    };

    const sortedFaculties = Array.from(facMap.values()).sort(
      (a, b) => b.Total - a.Total,
    );

    const sortedAuthors: AuthorRow[] = Array.from(authorMap.values())
      .sort((a, b) => b.papers - a.papers || b.citations - a.citations)
      .map((au, index) => ({
        rank: index + 1,
        name: au.name,
        auIds: Array.from(au.auIdsSet),
        faculty: au.faculty,
        campuses:
          au.campusesSet.size > 0
            ? Array.from(au.campusesSet)
            : ['Barranquilla'],
        papers: au.papers,
        q1q2: au.q1q2,
        q1q2Pct: Math.round((au.q1q2 / Math.max(1, au.papers)) * 100),
        citations: au.citations,
        apcCount: au.apcCount,
        organicCount: Math.max(0, au.papers - au.apcCount),
      }));

    const sortedJournals = Array.from(journalMap.values())
      .sort((a, b) => b.count - a.count || b.citations - a.citations)
      .slice(0, 6);

    const dynamicCountries: PartnerCountry[] =
      countryMap.size > 0
        ? Array.from(countryMap.entries())
            .sort((a, b) => b[1] - a[1])
            .slice(0, 6)
            .map(([country, count]) => ({ country, count }))
        : (data?.topPartnerCountries ?? []).slice(0, 6);

    const computedSdgGrid = sdgDefinitions.map((def) => {
      const acc = sdgAccMap.get(def.sdg) ?? {
        count: 0,
        q1q2: 0,
        citations: 0,
      };
      return {
        ...def,
        count: acc.count,
        q1q2: acc.q1q2,
        citations: acc.citations,
      };
    });

    return {
      metrics: computedMetrics,
      facultyChartData: sortedFaculties,
      unassignedFacultyStats: {
        total: unassignedTotal,
        q1q2: unassignedQ1Q2,
      },
      filteredAuthors: sortedAuthors,
      topJournals: sortedJournals,
      partnerCountries: dynamicCountries,
      sdgGrid: computedSdgGrid,
    };
  }, [filteredPubs, data, sdgDefinitions]);

  const quartilePieData = useMemo(
    () =>
      [
        {
          key: 'Q1',
          name: 'Q1 (Élite)',
          value: metrics.q1,
          color: QUARTILE_CHART_COLORS.Q1,
        },
        {
          key: 'Q2',
          name: 'Q2 (Alto)',
          value: metrics.q2,
          color: QUARTILE_CHART_COLORS.Q2,
        },
        {
          key: 'Q3',
          name: 'Q3 (Medio)',
          value: metrics.q3,
          color: QUARTILE_CHART_COLORS.Q3,
        },
        {
          key: 'Q4',
          name: 'Q4 (Base)',
          value: metrics.q4,
          color: QUARTILE_CHART_COLORS.Q4,
        },
        {
          key: 'S/C',
          name: 'Ponencias / S.C.',
          value: metrics.sc,
          color: QUARTILE_CHART_COLORS['S/C'],
        },
      ].filter((item) => item.value > 0),
    [metrics],
  );

  const yearChipItems = useMemo<MetrikChipFilterItem<string>[]>(
    () => [
      {
        value: 'ALL',
        label: 'Histórico Completo',
        count: publications.length.toLocaleString('es-CO'),
      },
      {
        value: '2026',
        label: '2026 · Vigente',
        count: yearCounts['2026'].toLocaleString('es-CO'),
      },
      {
        value: '2025',
        label: '2025',
        count: yearCounts['2025'].toLocaleString('es-CO'),
      },
      {
        value: '2024',
        label: '2024',
        count: yearCounts['2024'].toLocaleString('es-CO'),
      },
      {
        value: '2023',
        label: '2023',
        count: yearCounts['2023'].toLocaleString('es-CO'),
      },
      {
        value: '2022',
        label: '2022',
        count: yearCounts['2022'].toLocaleString('es-CO'),
      },
      {
        value: '2021',
        label: '2021',
        count: yearCounts['2021'].toLocaleString('es-CO'),
      },
      {
        value: '2020',
        label: '2020',
        count: yearCounts['2020'].toLocaleString('es-CO'),
      },
      {
        value: 'LE_2019',
        label: '≤ 2019',
        count: yearCounts.LE_2019.toLocaleString('es-CO'),
      },
    ],
    [publications.length, yearCounts],
  );

  const apcSharePct = useMemo(
    () =>
      metrics.total > 0
        ? Number(Math.max(0, 100 - metrics.organicPct).toFixed(1))
        : 0,
    [metrics.total, metrics.organicPct],
  );

  const kpiItems = useMemo<MetrikKpiItem[]>(
    () => [
      {
        id: 'universo-scopus',
        label: 'Universo en Scopus',
        value: metrics.total.toLocaleString('es-CO'),
        hint: `${metrics.arRe.toLocaleString('es-CO')} artículos/rev. · ${metrics.otherTypes.toLocaleString('es-CO')} ponencias/cap.`,
        icon: <Globe aria-hidden="true" />,
        active:
          activeTab === 'catalogo' &&
          quartileFilter === 'ALL' &&
          apcFilter === 'ALL' &&
          scopeFilter === 'ALL',
        onClick: () => {
          setActiveTab('catalogo');
        },
      },
      {
        id: 'alto-impacto-q1q2',
        label: 'Alto Impacto (Q1 + Q2)',
        value: metrics.q1q2.toLocaleString('es-CO'),
        badge: {
          text: `${metrics.q1q2Pct}%`,
          tone: 'success',
        },
        hint: `${metrics.q1.toLocaleString('es-CO')} en Q1 · ${metrics.q2.toLocaleString('es-CO')} en Q2 (SCImago)`,
        icon: <Award aria-hidden="true" />,
        active: quartileFilter === 'Q1_Q2',
        onClick: () => {
          setQuartileFilter((cur) => (cur === 'Q1_Q2' ? 'ALL' : 'Q1_Q2'));
          setActiveTab('catalogo');
        },
      },
      {
        id: 'organicos-vs-apc',
        label: 'Sin Costo APC vs. Apoyo APC',
        value: metrics.organic.toLocaleString('es-CO'),
        badge: {
          text: `${metrics.organicPct}%`,
          tone: 'primary',
        },
        hint: `orgánicos · ${metrics.withApc.toLocaleString('es-CO')} pagados con bolsa APC`,
        icon: <Receipt aria-hidden="true" />,
        active: apcFilter === 'APC' || apcFilter === 'WITH_APC',
        onClick: () => {
          setApcFilter((cur) =>
            cur === 'APC' || cur === 'WITH_APC' ? 'ALL' : 'APC',
          );
          setActiveTab('catalogo');
        },
      },
      {
        id: 'citaciones-scopus',
        label: 'Citaciones en Scopus',
        value: metrics.citations.toLocaleString('es-CO'),
        hint: `Prom. ${metrics.avgCitations} citas/doc · ${metrics.oaPct}% Open Access`,
        icon: <TrendingUp aria-hidden="true" />,
        active: scopeFilter === 'OA',
        onClick: () => {
          setScopeFilter((cur) => (cur === 'OA' ? 'ALL' : 'OA'));
          setActiveTab('catalogo');
        },
      },
      {
        id: 'coautoria-internacional',
        label: 'Coautoría Internacional',
        value: `${metrics.intlPct}%`,
        badge: {
          text: `${metrics.intl.toLocaleString('es-CO')} intl.`,
          tone: 'info',
        },
        hint: `${metrics.cucuta.toLocaleString('es-CO')} Sede Cúcuta`,
        icon: <Users aria-hidden="true" />,
        active: scopeFilter === 'INTL',
        onClick: () => {
          setScopeFilter((cur) => (cur === 'INTL' ? 'ALL' : 'INTL'));
          setActiveTab('catalogo');
        },
      },
    ],
    [
      metrics,
      activeTab,
      quartileFilter,
      apcFilter,
      scopeFilter,
    ],
  );

  // Cross-filter rows for Academic Units, Top Allied Journals & International Partner Countries
  const facultyCrossRows = useMemo<MetrikCrossFilterRow[]>(() => {
    const maxTotal = Math.max(
      1,
      ...facultyChartData.map((f) => f.Total),
      unassignedFacultyStats.total,
    );
    const rows: MetrikCrossFilterRow[] = facultyChartData.map((f) => {
      const q1q2Ratio =
        f.Total > 0 ? Math.round((f.Q1Q2 / f.Total) * 100) : 0;
      const totalBarPct = (f.Total / maxTotal) * 100;
      const q1q2BarPct = (f.Q1Q2 / maxTotal) * 100;
      return {
        id: f.name,
        label: f.name,
        primaryMetric: `${f.Total.toLocaleString('es-CO')} docs`,
        secondaryLeft: `${f.Q1Q2.toLocaleString('es-CO')} en Q1+Q2 (${q1q2Ratio}%)`,
        secondaryRight: `${f.ConAPC.toLocaleString('es-CO')} APC`,
        sharePct: q1q2BarPct,
        tone: 'primary',
        secondarySharePct: Math.max(0, totalBarPct - q1q2BarPct),
        secondaryTone: 'info',
      };
    });

    if (unassignedFacultyStats.total > 0) {
      const uTotal = unassignedFacultyStats.total;
      const uQ1Q2 = unassignedFacultyStats.q1q2;
      const totalBarPct = (uTotal / maxTotal) * 100;
      const q1q2BarPct = (uQ1Q2 / maxTotal) * 100;
      rows.push({
        id: 'UNASSIGNED',
        label: 'Coautoría externa / Por clasificar',
        primaryMetric: `${uTotal.toLocaleString('es-CO')} docs`,
        secondaryLeft: `${uQ1Q2.toLocaleString('es-CO')} en Q1+Q2`,
        secondaryRight: 'Filiación AF-ID',
        sharePct: q1q2BarPct,
        tone: 'neutral',
        secondarySharePct: Math.max(0, totalBarPct - q1q2BarPct),
        secondaryTone: 'neutral',
      });
    }

    return rows;
  }, [facultyChartData, unassignedFacultyStats]);

  const journalCrossRows = useMemo<MetrikCrossFilterRow[]>(() => {
    const maxCount = Math.max(1, ...topJournals.map((j) => j.count));
    return topJournals.map((j) => ({
      id: j.journal,
      label: j.journal,
      primaryMetric: `${j.count.toLocaleString('es-CO')} docs`,
      secondaryLeft: `${j.citations.toLocaleString('es-CO')} citas acumuladas`,
      secondaryRight: (
        <Badge tone={getQuartileBadgeTone(j.quartile)} size="sm">
          {j.quartile}
        </Badge>
      ),
      sharePct: (j.count / maxCount) * 100,
      tone: j.quartile === 'Q1' ? 'success' : j.quartile === 'Q2' ? 'info' : 'primary',
    }));
  }, [topJournals]);

  const countryCrossRows = useMemo<MetrikCrossFilterRow[]>(() => {
    const maxCount = Math.max(1, ...partnerCountries.map((c) => c.count));
    return partnerCountries.map((c) => {
      const intlShare =
        metrics.intl > 0
          ? Math.round((c.count / metrics.intl) * 1000) / 10
          : 0;
      return {
        id: c.country,
        label: c.country,
        primaryMetric: `${c.count.toLocaleString('es-CO')} coautorías`,
        secondaryLeft: 'Red científica internacional',
        secondaryRight: metrics.intl > 0 ? `${intlShare}% de intl.` : undefined,
        sharePct: (c.count / maxCount) * 100,
        tone: 'info',
      };
    });
  }, [partnerCountries, metrics.intl]);

  const hasActiveFilters =
    yearFilter !== 'ALL' ||
    facultyFilter !== 'ALL' ||
    quartileFilter !== 'ALL' ||
    apcFilter !== 'ALL' ||
    scopeFilter !== 'ALL' ||
    docTypeFilter !== 'ALL' ||
    sdgFilter !== 'ALL' ||
    entityFilter.trim() !== '';

  const resetAllFilters = useCallback(() => {
    setYearFilter('ALL');
    setFacultyFilter('ALL');
    setQuartileFilter('ALL');
    setApcFilter('ALL');
    setScopeFilter('ALL');
    setDocTypeFilter('ALL');
    setSdgFilter('ALL');
    setEntityFilter('');
  }, []);

  const activeFilterSummary = useMemo(() => {
    const parts: string[] = [];
    if (yearFilter !== 'ALL') {
      parts.push(`Vigencia: ${yearFilter === 'LE_2019' ? '≤ 2019' : yearFilter}`);
    }
    if (facultyFilter !== 'ALL') {
      parts.push(
        `Facultad: ${facultyFilter === 'UNASSIGNED' ? 'Por clasificar' : shortenFacultyLabel(facultyFilter)}`,
      );
    }
    if (quartileFilter !== 'ALL') {
      parts.push(
        `Cuartil: ${quartileFilter === 'Q1_Q2' ? 'Q1 + Q2' : quartileFilter}`,
      );
    }
    if (apcFilter !== 'ALL') {
      parts.push(
        apcFilter === 'APC' || apcFilter === 'WITH_APC'
          ? 'Vía: Fondo APC'
          : 'Vía: Orgánicos sin APC',
      );
    }
    if (scopeFilter !== 'ALL') {
      const scopeLabels: Record<string, string> = {
        BARRANQUILLA: 'Sede Barranquilla',
        CUCUTA: 'Sede Cúcuta',
        INTL: 'Coautoría Internacional',
        OA: 'Open Access',
      };
      parts.push(`Alcance: ${scopeLabels[scopeFilter] ?? scopeFilter}`);
    }
    if (docTypeFilter !== 'ALL') {
      parts.push(
        docTypeFilter === 'AR_RE'
          ? 'Tipo: Artículos y Revisiones'
          : 'Tipo: Ponencias y Capítulos',
      );
    }
    if (sdgFilter !== 'ALL') {
      parts.push(`Agenda 2030: ODS ${sdgFilter}`);
    }
    if (entityFilter.trim() !== '') {
      parts.push(`Foco: "${entityFilter.trim()}"`);
    }
    return `Mostrando ${filteredPubs.length.toLocaleString('es-CO')} de ${publications.length.toLocaleString('es-CO')} publicaciones · ${parts.join(' · ')}`;
  }, [
    yearFilter,
    facultyFilter,
    quartileFilter,
    apcFilter,
    scopeFilter,
    docTypeFilter,
    sdgFilter,
    entityFilter,
    filteredPubs.length,
    publications.length,
  ]);

  const handleExportExcel = async () => {
    if (filteredPubs.length === 0) {
      toast.error('No hay publicaciones en la vista actual para exportar.');
      return;
    }
    setExporting(true);
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();
      const rows = filteredPubs.map((p, idx) => ({
        N: idx + 1,
        Anio: p.pub_year ?? '',
        Fecha_Portada: p.cover_date ?? '',
        Tipo_Documento: p.subtype_description ?? 'Article',
        Titulo: p.title,
        Autores_Unisimon:
          (p.unisimon_author_names ?? []).join('; ') || p.creator || '',
        Todos_los_Autores: p.authors_summary ?? '',
        Facultad_Oficial: p.faculty_name ?? 'Coautoría / Por clasificar',
        Programa_Academico: p.program_name ?? '',
        Sedes_AFID: (p.campuses ?? []).join(' + '),
        Revista_Fuente: p.journal_name ?? '',
        ISSN: p.issn || p.e_issn || '',
        Cuartil_SCImago: p.scimago_quartile || 'S/C',
        Citaciones_Scopus: Number(p.cited_by_count || 0),
        Acceso_Abierto: p.open_access ? 'SÍ' : 'NO',
        Coautoria_Internacional: p.is_international_collab ? 'SÍ' : 'NO',
        Paises_Filiacion: (p.countries ?? []).join(', '),
        Financiado_APC_Unisimon: p.has_apc_support
          ? 'SÍ (APC)'
          : 'NO (Orgánico / Convenio)',
        Valor_APC_COP: Number(p.apc_paid_cop || 0),
        ODS_Agenda_2030: (p.sdg_goals ?? [])
          .map((g) => `ODS ${g}`)
          .join(', '),
        Fuente_ODS: p.sdg_source ?? '',
        EID_Scopus: p.eid,
        DOI: p.doi ?? '',
        URL_Scopus: `https://www.scopus.com/record/display.uri?eid=${encodeURIComponent(p.eid)}&origin=resultslist`,
      }));
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(rows),
        'Scopus Unisimón',
      );
      XLSX.writeFile(
        wb,
        `Produccion_Scopus_Unisimon_${filteredPubs.length}_pubs.xlsx`,
      );
      toast.success(
        `Archivo Excel generado con ${filteredPubs.length.toLocaleString('es-CO')} publicaciones.`,
      );
    } catch {
      toast.error('No se pudo generar el archivo Excel.');
    } finally {
      setExporting(false);
    }
  };

  // Catalog DataTable Columns (strict Metri-K contract: plain string headers, numeric accessorFn, mobile safe)
  const catalogColumns = useMemo<ColumnDef<ScopusPublication>[]>(
    () => [
      {
        id: 'anio_sede',
        header: 'Año y Sede',
        accessorFn: (row) => Number(row.pub_year || 0),
        cell: ({ row }) => {
          const p = row.original;
          const yr = Number(p.pub_year || 0);
          const isEarlyAccess = yr > 2026;
          return (
            <div className="space-y-1 sm:whitespace-nowrap">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-sm font-bold tabular-nums text-fg">
                  {isEarlyAccess ? '2026' : yr || '—'}
                </span>
                {isEarlyAccess ? (
                  <Badge tone="warning" size="sm">
                    {`Early ${yr}`}
                  </Badge>
                ) : null}
              </div>
              <div className="text-xs text-fg-muted">
                {p.subtype_description || 'Article'}
              </div>
              <div className="text-[11px] font-medium text-info">
                {(p.campuses ?? []).join(' · ') || 'Barranquilla'}
              </div>
            </div>
          );
        },
      },
      {
        id: 'publicacion',
        header: 'Publicación y Fuente',
        accessorFn: (row) => row.title,
        cell: ({ row }) => {
          const p = row.original;
          return (
            <div className="space-y-1.5 min-w-0 max-w-xl">
              <button
                type="button"
                onClick={() => void openDetail(p)}
                className="text-left font-sans text-sm font-semibold text-fg leading-snug hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm transition-colors duration-fast"
              >
                {p.title}
              </button>

              <div className="flex flex-wrap items-center gap-1.5">
                {p.journal_name ? (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-info max-w-xs truncate">
                    <BookOpen
                      className="size-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="truncate">{p.journal_name}</span>
                  </span>
                ) : null}
                {p.open_access ? (
                  <Badge tone="warning" size="sm">
                    OA
                  </Badge>
                ) : null}
                {p.is_international_collab ? (
                  <Badge tone="info" size="sm">
                    Intl
                  </Badge>
                ) : null}
                {Array.isArray(p.sdg_goals) && p.sdg_goals.length > 0
                  ? p.sdg_goals.slice(0, 3).map((g) => (
                      <Badge
                        key={g}
                        tone="neutral"
                        size="sm"
                        className="font-mono tabular-nums"
                      >
                        {`ODS ${g}`}
                      </Badge>
                    ))
                  : null}
              </div>
            </div>
          );
        },
      },
      {
        id: 'autores_facultad',
        header: 'Autores Unisimón y Facultad',
        accessorFn: (row) =>
          (row.unisimon_author_names ?? []).join('; ') ||
          row.creator ||
          'Filiación Unisimón',
        cell: ({ row }) => {
          const p = row.original;
          const names = p.unisimon_author_names ?? [];
          const displayAuthors =
            names.slice(0, 2).join('; ') ||
            p.creator ||
            'Filiación Unisimón';
          const extraCount = names.length > 2 ? names.length - 2 : 0;

          return (
            <div className="space-y-1 min-w-0 max-w-xs">
              <div className="text-xs sm:text-sm font-medium text-fg leading-snug">
                {displayAuthors}
                {extraCount > 0 ? (
                  <span className="font-mono text-xs text-fg-subtle ml-1 tabular-nums">
                    {`(+${extraCount})`}
                  </span>
                ) : null}
              </div>
              <div
                className={cn(
                  'text-xs',
                  p.faculty_name ? 'text-primary font-medium' : 'text-fg-subtle',
                )}
              >
                {p.faculty_name || 'Coautoría externa / multidisciplinar'}
              </div>
            </div>
          );
        },
      },
      {
        id: 'cuartil',
        header: 'Cuartil',
        accessorFn: (row) => row.scimago_quartile || 'S/C',
        cell: ({ row }) => {
          const q = row.original.scimago_quartile || 'S/C';
          return (
            <Badge
              tone={getQuartileBadgeTone(q)}
              size="sm"
              className="font-mono"
            >
              {q}
            </Badge>
          );
        },
      },
      {
        id: 'citas',
        header: 'Citas',
        accessorFn: (row) => Number(row.cited_by_count || 0),
        cell: ({ row }) => {
          const count = Number(row.original.cited_by_count || 0);
          return (
            <div
              className={cn(
                'sm:text-right font-mono text-sm font-semibold tabular-nums',
                count > 0 ? 'text-fg' : 'text-fg-subtle',
              )}
            >
              {count.toLocaleString('es-CO')}
            </div>
          );
        },
      },
      {
        id: 'via_editorial',
        header: 'Vía Editorial',
        accessorFn: (row) => (row.has_apc_support ? 1 : 0),
        cell: ({ row }) => {
          const hasApc = Boolean(row.original.has_apc_support);
          return hasApc ? (
            <Badge tone="info" size="sm">
              Fondo APC
            </Badge>
          ) : (
            <Badge tone="primary" size="sm">
              Orgánico
            </Badge>
          );
        },
      },
      {
        id: 'detalle',
        header: 'Detalle',
        enableSorting: false,
        cell: ({ row }) => {
          const p = row.original;
          const cleanDoi = cleanDoiString(p.doi);
          return (
            <div
              data-stack-full="true"
              className="w-full flex flex-wrap items-center sm:justify-end gap-1.5"
            >
              <Button
                type="button"
                variant="ghost"
                size="sm"
                leftIcon={<Eye aria-hidden="true" />}
                onClick={() => void openDetail(p)}
              >
                Ficha
              </Button>
              {cleanDoi ? (
                <Button asChild variant="outline" size="sm">
                  <a
                    href={`https://doi.org/${cleanDoi}`}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Abrir DOI de ${p.title}`}
                  >
                    <span className="font-mono text-xs">DOI</span>
                    <ExternalLink
                      className="size-3 shrink-0"
                      aria-hidden="true"
                    />
                  </a>
                </Button>
              ) : null}
            </div>
          );
        },
      },
    ],
    [openDetail],
  );

  // Authors DataTable Columns
  const authorColumns = useMemo<ColumnDef<AuthorRow>[]>(
    () => [
      {
        id: 'posicion',
        header: 'Posición',
        accessorFn: (row) => row.rank,
        cell: ({ row }) => (
          <span
            className={cn(
              'font-mono text-xs font-bold tabular-nums',
              row.original.rank <= 3 ? 'text-primary' : 'text-fg-subtle',
            )}
          >
            {row.original.rank}
          </span>
        ),
      },
      {
        id: 'investigador',
        header: 'Investigador Unisimón',
        accessorFn: (row) => row.name,
        cell: ({ row }) => {
          const au = row.original;
          return (
            <div className="space-y-0.5 min-w-0">
              <button
                type="button"
                onClick={() => {
                  setEntityFilter(au.name);
                  setActiveTab('catalogo');
                }}
                className="text-left font-sans text-sm font-semibold text-fg hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm transition-colors duration-fast"
              >
                {au.name}
              </button>
              {au.auIds.length > 0 ? (
                <div className="font-mono text-[11px] text-fg-subtle tabular-nums">
                  {`AU-ID ${au.auIds.slice(0, 2).join(', ')}`}
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'facultad_sede',
        header: 'Facultad y Sede',
        accessorFn: (row) => row.faculty,
        cell: ({ row }) => {
          const au = row.original;
          return (
            <div className="space-y-1 min-w-0">
              <div className="text-xs sm:text-sm text-fg">{au.faculty}</div>
              <div className="flex flex-wrap gap-1">
                {au.campuses.map((cp) => (
                  <Badge key={cp} tone="neutral" size="sm">
                    {cp}
                  </Badge>
                ))}
              </div>
            </div>
          );
        },
      },
      {
        id: 'documentos',
        header: 'Docs Scopus',
        accessorFn: (row) => row.papers,
        cell: ({ row }) => (
          <div className="sm:text-right font-display text-sm font-bold tabular-nums text-fg">
            {row.original.papers.toLocaleString('es-CO')}
          </div>
        ),
      },
      {
        id: 'alto_impacto',
        header: 'Alto Impacto Q1+Q2',
        accessorFn: (row) => row.q1q2,
        cell: ({ row }) => {
          const au = row.original;
          return (
            <div className="flex items-center sm:justify-end gap-1.5 tabular-nums">
              <span className="font-mono text-xs font-semibold text-fg">
                {au.q1q2.toLocaleString('es-CO')}
              </span>
              <Badge
                tone={au.q1q2Pct >= 50 ? 'success' : 'neutral'}
                size="sm"
                className="tabular-nums"
              >
                {`${au.q1q2Pct}%`}
              </Badge>
            </div>
          );
        },
      },
      {
        id: 'via_apc',
        header: 'Apoyo APC vs. Orgánico',
        accessorFn: (row) => row.apcCount,
        cell: ({ row }) => {
          const au = row.original;
          return (
            <div className="text-xs text-fg-muted tabular-nums sm:whitespace-nowrap">
              <span className="font-semibold text-info">
                {`${au.apcCount} APC`}
              </span>
              {' · '}
              <span className="text-fg">{`${au.organicCount} orgánicos`}</span>
            </div>
          );
        },
      },
      {
        id: 'citaciones',
        header: 'Citaciones',
        accessorFn: (row) => row.citations,
        cell: ({ row }) => (
          <div className="sm:text-right font-mono text-sm font-semibold tabular-nums text-fg">
            {row.original.citations.toLocaleString('es-CO')}
          </div>
        ),
      },
      {
        id: 'explorar',
        header: 'Catálogo',
        enableSorting: false,
        cell: ({ row }) => {
          const au = row.original;
          return (
            <div
              data-stack-full="true"
              className="w-full flex flex-wrap items-center sm:justify-end"
            >
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setEntityFilter(au.name);
                  setActiveTab('catalogo');
                }}
              >
                Ver artículos
              </Button>
            </div>
          );
        },
      },
    ],
    [],
  );

  const catalogSearchFn = useCallback((pub: ScopusPublication, q: string) => {
    const haystack = [
      pub.title ?? '',
      pub.authors_summary ?? '',
      (pub.unisimon_author_names ?? []).join(' '),
      (pub.unisimon_author_ids ?? []).join(' '),
      pub.journal_name ?? '',
      pub.doi ?? '',
      pub.eid ?? '',
      pub.issn ?? '',
      pub.e_issn ?? '',
      pub.faculty_name ?? '',
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  }, []);

  const authorSearchFn = useCallback((au: AuthorRow, q: string) => {
    const haystack = [
      au.name,
      au.auIds.join(' '),
      au.faculty,
      au.campuses.join(' '),
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  }, []);

  const filterResetKey = `${yearFilter}|${facultyFilter}|${quartileFilter}|${apcFilter}|${scopeFilter}|${docTypeFilter}|${sdgFilter}|${entityFilter}`;

  const maxSdgCount = useMemo(
    () => Math.max(1, ...sdgGrid.map((s) => s.count)),
    [sdgGrid],
  );

  if (loading && !data) {
    return (
      <MetrikPageShell>
        <MetrikLoadingState kpiCount={5} rows={6} />
      </MetrikPageShell>
    );
  }

  if (!loading && !data && loadError) {
    return (
      <MetrikPageShell>
        <MetrikErrorState
          message={loadError}
          onRetry={() => void loadCatalog(true)}
        />
      </MetrikPageShell>
    );
  }

  const selectedCleanDoi = cleanDoiString(selectedPub?.doi);
  const selectedScopusUrl = selectedPub
    ? `https://www.scopus.com/record/display.uri?eid=${encodeURIComponent(selectedPub.eid)}&origin=resultslist`
    : '';
  const selectedAuthorIds =
    detailFull?.unisimon_author_ids ?? selectedPub?.unisimon_author_ids ?? [];
  const selectedUnisimonNames =
    detailFull?.unisimon_author_names ??
    selectedPub?.unisimon_author_names ??
    [];

  return (
    <MetrikPageShell>
      {/* 1. Cabecera Ejecutiva Institucional */}
      <MetrikPageHeader
        eyebrow="PRODUCCIÓN CIENTÍFICA · ELSEVIER SCOPUS"
        badgeText="AF-ID 60106970 / 60112687"
        badgeTone="primary"
        title="Producción Institucional Indexada en Scopus"
        description="Catálogo verificable de publicaciones, impacto por cuartil SCImago, colaboración internacional, ODS y auditoría de afiliación AF-ID."
        actions={
          <>
            <MetrikShareViewButton
              title="Producción Institucional Scopus — Unisimón"
              summaryText={`Corte Scopus Unisimón: ${metrics.total.toLocaleString('es-CO')} publicaciones (${metrics.q1q2Pct}% en Q1+Q2, ${metrics.citations.toLocaleString('es-CO')} citaciones).`}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={refreshing}
              leftIcon={<RefreshCw aria-hidden="true" />}
              onClick={() => void handleManualRefresh()}
            >
              Actualizar
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={exporting}
              leftIcon={<FileSpreadsheet aria-hidden="true" />}
              onClick={() => void handleExportExcel()}
            >
              Exportar Excel
            </Button>
            {data?.canSync ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                loading={syncing}
                leftIcon={<RefreshCw aria-hidden="true" />}
                onClick={() => void handleSyncCurrentYear()}
              >
                Sincronizar 2026
              </Button>
            ) : null}
          </>
        }
      />

      {/* 2. Vigencia Rápida + Cinta de Filtros + 5 KPIs + Barra Proporcional Orgánica vs APC */}
      {activeTab !== 'afid' ? (
        <div className="space-y-3 sm:space-y-4 min-w-0">
          <div className="w-full max-w-full min-w-0 rounded-xl border border-border bg-surface px-3.5 py-3 sm:px-4 shadow-xs flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="flex items-center gap-2 text-fg-subtle shrink-0">
              <Calendar className="size-4 shrink-0" aria-hidden="true" />
              <span className="font-mono text-[11px] uppercase tracking-widest">
                Vigencia
              </span>
            </div>
            <MetrikChipFilterBar
              ariaLabel="Filtrar producción Scopus por año"
              value={yearFilter}
              onChange={setYearFilter}
              items={yearChipItems}
            />
          </div>

          <MetrikActiveFilterBar
            visible={hasActiveFilters}
            summary={activeFilterSummary}
            onReset={resetAllFilters}
          />

          <MetrikKpiStrip columns={5} items={kpiItems} />

          <Card className="w-full max-w-full min-w-0 rounded-xl bg-surface px-4 py-3.5 shadow-xs space-y-2.5">
            <MetrikSegmentedBar
              showLegend={false}
              ariaLabel="Conciliación proporcional entre producción orgánica y financiada por Fondo APC"
              segments={[
                {
                  id: 'org',
                  label: 'Producción Orgánica / Diamante / Read & Publish',
                  value: metrics.organic,
                  tone: 'primary',
                  detail: `${metrics.organic.toLocaleString('es-CO')} (${metrics.organicPct}%)`,
                },
                {
                  id: 'apc',
                  label: 'Financiados por Fondo APC Unisimón',
                  value: metrics.withApc,
                  tone: 'info',
                  detail: `${metrics.withApc.toLocaleString('es-CO')} (${apcSharePct}%)`,
                },
              ]}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs tabular-nums">
              <button
                type="button"
                aria-pressed={
                  apcFilter === 'ORGANIC' || apcFilter === 'ORGANIC_NO_APC'
                }
                onClick={() => {
                  setApcFilter((cur) =>
                    cur === 'ORGANIC' || cur === 'ORGANIC_NO_APC'
                      ? 'ALL'
                      : 'ORGANIC',
                  );
                  setActiveTab('catalogo');
                }}
                className={cn(
                  'flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  apcFilter === 'ORGANIC' || apcFilter === 'ORGANIC_NO_APC'
                    ? 'border-primary bg-primary-soft/35'
                    : 'border-border bg-bg/60 hover:bg-surface-muted/70',
                )}
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <span
                    aria-hidden="true"
                    className="size-2.5 rounded-full bg-primary shrink-0"
                  />
                  <span className="font-medium text-fg truncate">
                    Producción Orgánica / Diamante / Read &amp; Publish
                  </span>
                </span>
                <span className="font-mono text-[11px] font-semibold text-fg shrink-0">
                  {`${metrics.organic.toLocaleString('es-CO')} (${metrics.organicPct}%)`}
                </span>
              </button>

              <button
                type="button"
                aria-pressed={apcFilter === 'APC' || apcFilter === 'WITH_APC'}
                onClick={() => {
                  setApcFilter((cur) =>
                    cur === 'APC' || cur === 'WITH_APC' ? 'ALL' : 'APC',
                  );
                  setActiveTab('catalogo');
                }}
                className={cn(
                  'flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  apcFilter === 'APC' || apcFilter === 'WITH_APC'
                    ? 'border-primary bg-primary-soft/35'
                    : 'border-border bg-bg/60 hover:bg-surface-muted/70',
                )}
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <span
                    aria-hidden="true"
                    className="size-2.5 rounded-full bg-info shrink-0"
                  />
                  <span className="font-medium text-fg truncate">
                    Financiados por Fondo APC Unisimón
                  </span>
                </span>
                <span className="font-mono text-[11px] font-semibold text-fg shrink-0">
                  {`${metrics.withApc.toLocaleString('es-CO')} (${apcSharePct}%)`}
                </span>
              </button>
            </div>
          </Card>
        </div>
      ) : null}

      {/* 3. Navegación de 5 Pestañas con Swipe Móvil */}
      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as ScopusTab)}
        className="space-y-4 sm:space-y-6"
      >
        <MetrikScrollableTabsList>
          <TabsTrigger value="dashboard" className="gap-1.5 sm:gap-2 shrink-0">
            <TrendingUp className="size-4 shrink-0" aria-hidden="true" />
            <span>Analítica y Evolución</span>
          </TabsTrigger>

          <TabsTrigger value="catalogo" className="gap-1.5 sm:gap-2 shrink-0">
            <BookOpen className="size-4 shrink-0" aria-hidden="true" />
            <span>Catálogo Nominal</span>
            <Badge size="sm" tone="neutral" className="tabular-nums">
              {filteredPubs.length.toLocaleString('es-CO')}
            </Badge>
          </TabsTrigger>

          <TabsTrigger value="autores" className="gap-1.5 sm:gap-2 shrink-0">
            <Users className="size-4 shrink-0" aria-hidden="true" />
            <span>Top Investigadores y Sedes</span>
            <Badge size="sm" tone="neutral" className="tabular-nums">
              {filteredAuthors.length.toLocaleString('es-CO')}
            </Badge>
          </TabsTrigger>

          <TabsTrigger value="ods" className="gap-1.5 sm:gap-2 shrink-0">
            <Sparkles className="size-4 shrink-0" aria-hidden="true" />
            <span>Mapa 17 ODS</span>
          </TabsTrigger>

          <TabsTrigger value="afid" className="gap-1.5 sm:gap-2 shrink-0">
            <ShieldAlert className="size-4 shrink-0" aria-hidden="true" />
            <span>Recuperación y Auditoría AF-ID</span>
            {afidPendingCount !== null ? (
              <Badge
                size="sm"
                tone={afidPendingCount > 0 ? 'danger' : 'info'}
                className="tabular-nums"
              >
                {afidPendingCount > 0
                  ? afidPendingCount.toLocaleString('es-CO')
                  : 'Al día'}
              </Badge>
            ) : (
              <Badge size="sm" tone="info">
                AF-ID
              </Badge>
            )}
          </TabsTrigger>
        </MetrikScrollableTabsList>

        {/* ==================================================================== */}
        {/* PESTAÑA 1: ANALÍTICA Y EVOLUCIÓN                                     */}
        {/* ==================================================================== */}
        <TabsContent value="dashboard" className="mt-0 space-y-4 sm:space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6 min-w-0">
            {/* Gráfico 1: Evolución Anual 2017-2026 */}
            <MetrikSectionCard
              eyebrow="TRAYECTORIA MULTIANUAL 2017–2026"
              title="Evolución Anual de Producción vs. Impacto y Citaciones"
              description="Publicaciones sin costo APC frente a financiadas con bolsa APC y curva anual de alto impacto Q1+Q2."
            >
              <div className="h-64 sm:h-72 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={annualChartData}
                    margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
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
                      tick={METRIK_CHART_AXIS_TICK}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={METRIK_CHART_TOOLTIP_STYLE}
                      formatter={(value: RechartsTooltipValue) =>
                        toNumericTooltipValue(value).toLocaleString('es-CO')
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
                      dataKey="Organicos"
                      name="Sin costo APC (Orgánicos)"
                      stackId="a"
                      fill={METRIK_CHART_COLORS.teal}
                    />
                    <Bar
                      dataKey="ConAPC"
                      name="Financiados con APC"
                      stackId="a"
                      fill={METRIK_CHART_COLORS.blue}
                      radius={[4, 4, 0, 0]}
                    />
                    <Line
                      type="monotone"
                      dataKey="Q1Q2"
                      name="Alto Impacto Q1+Q2"
                      stroke={METRIK_CHART_COLORS.coral}
                      strokeWidth={2.5}
                      dot={{ r: 3.5 }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </MetrikSectionCard>

            {/* Gráfico 2: Distribución por Cuartil SCImago */}
            <MetrikSectionCard
              eyebrow="CALIDAD EDITORIAL SCIMAGO"
              title={`Distribución por Cuartil SCImago (${yearFilter === 'ALL' ? 'Histórico' : yearFilter === 'LE_2019' ? '≤ 2019' : yearFilter})`}
              description="Selecciona cualquier cuartil para filtrar sus artículos en el catálogo nominal."
            >
              <div className="grid grid-cols-1 md:grid-cols-2 items-center gap-4 min-w-0">
                <div className="h-56 sm:h-64 w-full min-w-0">
                  {quartilePieData.length === 0 ? (
                    <EmptyState
                      icon={<Award className="size-6" aria-hidden="true" />}
                      title="Sin datos en esta selección"
                      description="Ajusta los filtros activos para visualizar cuartiles."
                    />
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={quartilePieData}
                          dataKey="value"
                          nameKey="name"
                          innerRadius={52}
                          outerRadius={84}
                          paddingAngle={3}
                        >
                          {quartilePieData.map((entry) => (
                            <Cell key={entry.key} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip
                          contentStyle={METRIK_CHART_TOOLTIP_STYLE}
                          formatter={(value: RechartsTooltipValue) =>
                            `${toNumericTooltipValue(value).toLocaleString('es-CO')} publicaciones`
                          }
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  )}
                </div>

                <div className="space-y-2 min-w-0">
                  {[
                    {
                      q: 'Q1',
                      label: 'Cuartil Q1 (Élite)',
                      count: metrics.q1,
                    },
                    {
                      q: 'Q2',
                      label: 'Cuartil Q2 (Alto)',
                      count: metrics.q2,
                    },
                    {
                      q: 'Q3',
                      label: 'Cuartil Q3 (Medio)',
                      count: metrics.q3,
                    },
                    {
                      q: 'Q4',
                      label: 'Cuartil Q4 (Base)',
                      count: metrics.q4,
                    },
                    {
                      q: 'S/C',
                      label: 'Ponencias / S.C.',
                      count: metrics.sc,
                    },
                  ].map((item) => {
                    const active = quartileFilter === item.q;
                    const share =
                      metrics.total > 0
                        ? Math.round((item.count / metrics.total) * 1000) / 10
                        : 0;
                    return (
                      <button
                        key={item.q}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          setQuartileFilter((cur) =>
                            cur === item.q ? 'ALL' : item.q,
                          );
                          setActiveTab('catalogo');
                        }}
                        className={cn(
                          'w-full flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs tabular-nums transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          active
                            ? 'border-primary bg-primary-soft/35'
                            : 'border-border bg-bg/60 hover:bg-surface-muted/70',
                        )}
                      >
                        <span className="inline-flex items-center gap-2 min-w-0">
                          <span
                            aria-hidden="true"
                            className={cn(
                              'size-2.5 rounded-full shrink-0',
                              QUARTILE_DOT_CLASSES[item.q] ?? 'bg-border-strong',
                            )}
                          />
                          <span className="font-medium text-fg truncate">
                            {item.label}
                          </span>
                        </span>

                        <span className="inline-flex items-center gap-1.5 shrink-0">
                          <Badge tone={getQuartileBadgeTone(item.q)} size="sm">
                            {`${share}%`}
                          </Badge>
                          <span className="font-mono font-semibold text-fg sm:min-w-8 text-right">
                            {item.count.toLocaleString('es-CO')}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </MetrikSectionCard>
          </div>

          {/* Gráfico 3 + Filtro Cruzado por Unidades Académicas Oficiales */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6 min-w-0">
            <MetrikSectionCard
              eyebrow="ESTRUCTURA ACADÉMICA OFICIAL"
              title="Producción por las 6 Unidades Académicas Oficiales"
              description="Comparativo entre volumen total indexado en Scopus y producción Q1+Q2 por facultad."
            >
              <div className="h-64 sm:h-72 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={facultyChartData}
                    layout="vertical"
                    margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke={METRIK_CHART_COLORS.border}
                      horizontal={false}
                    />
                    <XAxis
                      type="number"
                      tick={METRIK_CHART_AXIS_TICK}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="shortName"
                      width={112}
                      tick={METRIK_CHART_AXIS_TICK}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={METRIK_CHART_TOOLTIP_STYLE}
                      formatter={(value: RechartsTooltipValue) =>
                        toNumericTooltipValue(value).toLocaleString('es-CO')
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
                      dataKey="Total"
                      name="Total Scopus"
                      fill={METRIK_CHART_COLORS.blue}
                      radius={[0, 4, 4, 0]}
                    />
                    <Bar
                      dataKey="Q1Q2"
                      name="Alto Impacto Q1+Q2"
                      fill={METRIK_CHART_COLORS.teal}
                      radius={[0, 4, 4, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </MetrikSectionCard>

            <MetrikCrossFilterCard
              eyebrow="FILTRO CRUZADO · UNIDADES ACADÉMICAS"
              title="Desglose Interactivo por Facultad"
              icon={<Building2 aria-hidden="true" />}
              rows={facultyCrossRows}
              selectedId={facultyFilter !== 'ALL' ? facultyFilter : null}
              onSelect={(id) => {
                setFacultyFilter((cur) => (cur === id ? 'ALL' : id));
                setActiveTab('catalogo');
              }}
            />
          </div>

          {/* Top Revistas Aliadas & Países de Coautoría Internacional */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6 min-w-0">
            <MetrikCrossFilterCard
              eyebrow="FUENTES EDITORIALES"
              title="Top Revistas Aliadas donde Publica Unisimón"
              icon={<BookOpen aria-hidden="true" />}
              rows={journalCrossRows}
              selectedId={entityFilter || null}
              onSelect={(journalName) => {
                setEntityFilter((cur) =>
                  cur === journalName ? '' : journalName,
                );
                setActiveTab('catalogo');
              }}
            />

            <MetrikCrossFilterCard
              eyebrow="REDES DE COOPERACIÓN CIENTÍFICA"
              title="Países de Coautoría Internacional"
              icon={<Globe aria-hidden="true" />}
              rows={countryCrossRows}
              selectedId={entityFilter || null}
              onSelect={(countryName) => {
                setEntityFilter((cur) =>
                  cur === countryName ? '' : countryName,
                );
                setScopeFilter('INTL');
                setActiveTab('catalogo');
              }}
            />
          </div>
        </TabsContent>

        {/* ==================================================================== */}
        {/* PESTAÑA 2: CATÁLOGO NOMINAL COMPLETO                                 */}
        {/* ==================================================================== */}
        <TabsContent value="catalogo" className="mt-0 space-y-4">
          <Card className="w-full max-w-full min-w-0 rounded-xl bg-surface p-3.5 sm:p-4 shadow-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2.5">
              <div className="space-y-1 min-w-0">
                <Label
                  htmlFor="scopus-filter-facultad"
                  className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle"
                >
                  Facultad Oficial
                </Label>
                <Select value={facultyFilter} onValueChange={setFacultyFilter}>
                  <SelectTrigger id="scopus-filter-facultad">
                    <SelectValue placeholder="Todas las facultades" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">Todas (6 unidades)</SelectItem>
                    {(data?.faculties ?? []).map((f) => (
                      <SelectItem key={f} value={f}>
                        {shortenFacultyLabel(f)}
                      </SelectItem>
                    ))}
                    <SelectItem value="UNASSIGNED">
                      Coautoría / Por clasificar
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1 min-w-0">
                <Label
                  htmlFor="scopus-filter-cuartil"
                  className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle"
                >
                  Cuartil SCImago
                </Label>
                <Select
                  value={quartileFilter}
                  onValueChange={setQuartileFilter}
                >
                  <SelectTrigger id="scopus-filter-cuartil">
                    <SelectValue placeholder="Todos los cuartiles" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">Todos los cuartiles</SelectItem>
                    <SelectItem value="Q1_Q2">Alto Impacto (Q1 + Q2)</SelectItem>
                    <SelectItem value="Q1">Solo Q1</SelectItem>
                    <SelectItem value="Q2">Solo Q2</SelectItem>
                    <SelectItem value="Q3">Solo Q3</SelectItem>
                    <SelectItem value="Q4">Solo Q4</SelectItem>
                    <SelectItem value="S/C">Ponencias / Sin cuartil</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1 min-w-0">
                <Label
                  htmlFor="scopus-filter-apc"
                  className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle"
                >
                  Apoyo APC
                </Label>
                <Select
                  value={
                    apcFilter === 'WITH_APC'
                      ? 'APC'
                      : apcFilter === 'ORGANIC_NO_APC'
                        ? 'ORGANIC'
                        : apcFilter
                  }
                  onValueChange={setApcFilter}
                >
                  <SelectTrigger id="scopus-filter-apc">
                    <SelectValue placeholder="Todas las vías" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">Todas las vías</SelectItem>
                    <SelectItem value="ORGANIC">
                      Sin costo APC (Orgánicos)
                    </SelectItem>
                    <SelectItem value="APC">
                      Financiados con Bolsa APC
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1 min-w-0">
                <Label
                  htmlFor="scopus-filter-scope"
                  className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle"
                >
                  Alcance / Sede
                </Label>
                <Select value={scopeFilter} onValueChange={setScopeFilter}>
                  <SelectTrigger id="scopus-filter-scope">
                    <SelectValue placeholder="Todas las sedes" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">Todas las sedes y ámbitos</SelectItem>
                    <SelectItem value="BARRANQUILLA">
                      Sede Barranquilla
                    </SelectItem>
                    <SelectItem value="CUCUTA">Sede Cúcuta</SelectItem>
                    <SelectItem value="INTL">
                      Coautoría Internacional
                    </SelectItem>
                    <SelectItem value="OA">Solo Acceso Abierto (OA)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1 min-w-0">
                <Label
                  htmlFor="scopus-filter-doctype"
                  className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle"
                >
                  Tipo Documental
                </Label>
                <Select value={docTypeFilter} onValueChange={setDocTypeFilter}>
                  <SelectTrigger id="scopus-filter-doctype">
                    <SelectValue placeholder="Todos los documentos" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">Todos los documentos</SelectItem>
                    <SelectItem value="AR_RE">
                      Artículos y Revisiones
                    </SelectItem>
                    <SelectItem value="OTHER">Ponencias y Capítulos</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1 min-w-0">
                <Label
                  htmlFor="scopus-filter-sdg"
                  className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle"
                >
                  Agenda 2030 (ODS)
                </Label>
                <Select value={sdgFilter} onValueChange={setSdgFilter}>
                  <SelectTrigger id="scopus-filter-sdg">
                    <SelectValue placeholder="Todos los ODS" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">Todos los 17 ODS</SelectItem>
                    {sdgDefinitions.map((sdg) => (
                      <SelectItem key={sdg.sdg} value={String(sdg.sdg)}>
                        {`${sdg.code} — ${sdg.shortTitle}`}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </Card>

          <MetrikSectionCard
            eyebrow="REGISTRO VERIFICABLE ELSEVIER"
            title="Catálogo Nominal de Publicaciones Indexadas"
            description={`${filteredPubs.length.toLocaleString('es-CO')} publicaciones encontradas · ${metrics.citations.toLocaleString('es-CO')} citaciones acumuladas.`}
          >
            <MetrikDataTable
              columns={catalogColumns}
              data={filteredPubs}
              resetKey={filterResetKey}
              searchFn={catalogSearchFn}
              searchPlaceholder="Buscar por título, autor Unisimón, revista, DOI o EID..."
              searchAriaLabel="Buscar publicación en el catálogo Scopus"
              pageSize={25}
              stackOnMobile
              onClearFilters={resetAllFilters}
            />
          </MetrikSectionCard>
        </TabsContent>

        {/* ==================================================================== */}
        {/* PESTAÑA 3: TOP INVESTIGADORES Y SEDES                                */}
        {/* ==================================================================== */}
        <TabsContent value="autores" className="mt-0">
          <MetrikSectionCard
            eyebrow="INVESTIGADORES Y SEDES AF-ID"
            title="Investigadores Unisimón por Producción Indexada en Scopus"
            description="Selecciona cualquier investigador para filtrar automáticamente todas sus publicaciones en el catálogo nominal."
          >
            <MetrikDataTable
              columns={authorColumns}
              data={filteredAuthors}
              resetKey={filterResetKey}
              searchFn={authorSearchFn}
              searchPlaceholder="Buscar investigador por nombre, AU-ID, facultad o sede..."
              searchAriaLabel="Buscar investigador Unisimón"
              pageSize={25}
              stackOnMobile
              onClearFilters={resetAllFilters}
            />
          </MetrikSectionCard>
        </TabsContent>

        {/* ==================================================================== */}
        {/* PESTAÑA 4: MAPA 17 ODS                                               */}
        {/* ==================================================================== */}
        <TabsContent value="ods" className="mt-0">
          <MetrikSectionCard
            eyebrow="AGENDA ONU 2030 · AURORA / ELSEVIER SDG"
            title={`Huella en los 17 Objetivos de Desarrollo Sostenible (${metrics.total.toLocaleString('es-CO')} publicaciones)`}
            description="Etiquetado multi-ODS oficial vía clasificador Scopus/Aurora por DOI y resúmenes de Elsevier. Selecciona un objetivo para explorar sus artículos."
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
              {sdgGrid.map((s) => {
                const isSelected = sdgFilter === String(s.sdg);
                const progressPct =
                  maxSdgCount > 0
                    ? Math.round((s.count / maxSdgCount) * 100)
                    : 0;
                return (
                  <Card
                    key={s.sdg}
                    className={cn(
                      'rounded-xl bg-surface transition-colors duration-fast overflow-hidden',
                      isSelected
                        ? 'border-primary bg-primary-soft/30'
                        : 'hover:bg-surface-muted/60',
                    )}
                  >
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => {
                        setSdgFilter((cur) =>
                          cur === String(s.sdg) ? 'ALL' : String(s.sdg),
                        );
                        setActiveTab('catalogo');
                      }}
                      className="w-full h-full p-4 text-left flex flex-col justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <Badge
                            tone={
                              isSelected
                                ? 'solid'
                                : s.count > 0
                                  ? 'primary'
                                  : 'neutral'
                            }
                            size="sm"
                            className="font-mono"
                          >
                            {s.code}
                          </Badge>
                          <span className="font-display text-2xl font-bold tabular-nums text-fg">
                            {s.count.toLocaleString('es-CO')}
                          </span>
                        </div>

                        <div className="font-sans text-sm font-semibold text-fg leading-snug line-clamp-2">
                          {s.shortTitle}
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <Progress value={progressPct} tone="primary" />
                        <div className="flex items-center justify-between gap-2 text-xs text-fg-muted tabular-nums">
                          <span>
                            {`${s.q1q2.toLocaleString('es-CO')} en Q1+Q2`}
                          </span>
                          <span>
                            {`${s.citations.toLocaleString('es-CO')} citas`}
                          </span>
                        </div>
                      </div>
                    </button>
                  </Card>
                );
              })}
            </div>
          </MetrikSectionCard>
        </TabsContent>

        {/* ==================================================================== */}
        {/* PESTAÑA 5: RECUPERACIÓN Y AUDITORÍA AF-ID                            */}
        {/* ==================================================================== */}
        <TabsContent value="afid" className="mt-0">
          <PipelineAfidWorkspace
            initialSubTab="afid"
            onDataMutated={() => void loadCatalog(true)}
          />
        </TabsContent>
      </Tabs>

      {/* 4. Ficha Detallada de Publicación (Bottom Sheet en móvil / Side Drawer en PC) */}
      <MetrikResponsiveSheet
        open={Boolean(selectedPub)}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedPub(null);
            setDetailFull(null);
          }
        }}
        eyebrow={selectedPub ? `SCOPUS EID · ${selectedPub.eid}` : undefined}
        title={selectedPub?.title || 'Detalle de publicación'}
        description={
          selectedPub
            ? `${selectedPub.journal_name || 'Fuente indexada en Scopus'} · ${selectedPub.cover_date || selectedPub.pub_year || ''}`
            : undefined
        }
        desktopClassName="sm:max-w-2xl"
        footer={
          selectedPub ? (
            <div className="w-full flex flex-wrap items-center justify-end gap-2">
              <MetrikNativeShareButton
                title={selectedPub.title}
                text={`Publicación Unisimón en Scopus (${selectedPub.scimago_quartile || 'S/C'}, ${Number(selectedPub.cited_by_count || 0).toLocaleString('es-CO')} citas) — ${selectedPub.journal_name || 'Elsevier Scopus'}${selectedCleanDoi ? ` · DOI: ${selectedCleanDoi}` : ''}`}
                url={
                  selectedCleanDoi
                    ? `https://doi.org/${selectedCleanDoi}`
                    : selectedScopusUrl
                }
                label="Compartir artículo"
              />

              {selectedPub.has_apc_support ? (
                <Button asChild variant="secondary" size="sm">
                  <Link
                    href={`/articulos?q=${encodeURIComponent(selectedPub.doi || selectedPub.eid || selectedPub.title)}`}
                  >
                    <span>Trazabilidad 360° APC</span>
                    <Layers className="size-3.5 shrink-0" aria-hidden="true" />
                  </Link>
                </Button>
              ) : null}

              {selectedCleanDoi ? (
                <Button asChild variant="outline" size="sm">
                  <a
                    href={`https://doi.org/${selectedCleanDoi}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <span>Abrir vía DOI</span>
                    <ExternalLink
                      className="size-3.5 shrink-0"
                      aria-hidden="true"
                    />
                  </a>
                </Button>
              ) : null}

              <Button asChild variant="primary" size="sm">
                <a
                  href={selectedScopusUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  <span>Abrir en Scopus</span>
                  <ExternalLink
                    className="size-3.5 shrink-0"
                    aria-hidden="true"
                  />
                </a>
              </Button>
            </div>
          ) : undefined
        }
      >
        {selectedPub ? (
          <div className="space-y-4 text-sm">
            {/* Cinta de indicadores editoriales */}
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge
                tone={getQuartileBadgeTone(selectedPub.scimago_quartile)}
                size="sm"
              >
                {`SCImago ${selectedPub.scimago_quartile || 'S/C'}`}
              </Badge>
              <Badge tone="neutral" size="sm">
                {`${selectedPub.subtype_description || 'Article'} · ${selectedPub.cover_date || selectedPub.pub_year || ''}`}
              </Badge>
              {selectedPub.open_access ? (
                <Badge tone="warning" size="sm">
                  Open Access
                </Badge>
              ) : null}
              {selectedPub.is_international_collab ? (
                <Badge tone="info" size="sm">
                  Coautoría Internacional
                </Badge>
              ) : null}
              {selectedPub.has_apc_support ? (
                <Badge tone="info" size="sm">
                  Fondo APC Unisimón
                </Badge>
              ) : (
                <Badge tone="primary" size="sm">
                  Orgánico / Convenio
                </Badge>
              )}
            </div>

            {/* Métricas clave de la publicación */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <div className="rounded-lg border border-border bg-surface-muted/40 p-3 min-w-0">
                <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                  Citaciones Scopus
                </div>
                <div className="font-display text-lg font-bold tabular-nums text-fg mt-0.5">
                  {Number(selectedPub.cited_by_count || 0).toLocaleString(
                    'es-CO',
                  )}
                </div>
              </div>

              <div className="rounded-lg border border-border bg-surface-muted/40 p-3 min-w-0">
                <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                  ISSN / Volumen
                </div>
                <div className="font-mono text-xs font-semibold text-fg mt-1 truncate">
                  {selectedPub.issn || selectedPub.e_issn || 'Sin ISSN'}
                  {selectedPub.volume ? ` · Vol. ${selectedPub.volume}` : ''}
                </div>
              </div>

              <div className="col-span-2 sm:col-span-1 rounded-lg border border-border bg-surface-muted/40 p-3 min-w-0">
                <div className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                  Vía de Financiación
                </div>
                <div className="font-sans text-xs font-semibold tabular-nums text-fg mt-1">
                  {selectedPub.has_apc_support
                    ? `Bolsa APC (${formatCOP(Number(selectedPub.apc_paid_cop || 0))})`
                    : 'Sin desembolso APC'}
                </div>
              </div>
            </div>

            {/* Filiación Institucional Unisimón y Coautoría */}
            <div className="rounded-xl border border-border bg-surface p-3.5 space-y-2.5 text-xs sm:text-sm">
              <div>
                <span className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle block">
                  Autores con Filiación Unisimón y Sedes AF-ID
                </span>
                <div className="font-medium text-fg mt-0.5">
                  {selectedUnisimonNames.length > 0
                    ? selectedUnisimonNames.join('; ')
                    : 'Verificados por perfil AF-ID institucional'}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                  {(selectedPub.campuses ?? ['Barranquilla']).map((cp) => (
                    <Badge key={cp} tone="primary" size="sm">
                      {`Sede ${cp}`}
                    </Badge>
                  ))}
                  {selectedAuthorIds.map((auId) => (
                    <Badge
                      key={auId}
                      tone="neutral"
                      size="sm"
                      className="font-mono tabular-nums"
                    >
                      {`AU-ID ${auId}`}
                    </Badge>
                  ))}
                </div>
              </div>

              <div className="border-t border-border pt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <span className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle block">
                    Facultad / Programa
                  </span>
                  <span className="text-fg font-medium">
                    {selectedPub.faculty_name || 'Multidisciplinar'}
                    {selectedPub.program_name
                      ? ` · ${selectedPub.program_name}`
                      : ''}
                  </span>
                </div>

                <div>
                  <span className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle block">
                    Países de Coautoría
                  </span>
                  <span className="text-fg">
                    {(selectedPub.countries ?? []).join(', ') || 'Colombia'}
                  </span>
                </div>
              </div>

              <div className="border-t border-border pt-2.5">
                <span className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle block">
                  Todos los Coautores Indexados
                </span>
                <span className="text-fg-muted leading-relaxed">
                  {selectedPub.authors_summary ||
                    selectedPub.creator ||
                    'No disponible'}
                </span>
              </div>

              {selectedCleanDoi ? (
                <div className="border-t border-border pt-2.5">
                  <span className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle block">
                    Identificador DOI
                  </span>
                  <span className="font-mono text-xs text-info break-all">
                    {selectedCleanDoi}
                  </span>
                </div>
              ) : null}
            </div>

            {/* Objetivos de Desarrollo Sostenible */}
            {Array.isArray(selectedPub.sdg_goals) &&
            selectedPub.sdg_goals.length > 0 ? (
              <div className="rounded-xl border border-border bg-surface p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle">
                    Agenda ONU 2030 (ODS)
                  </span>
                  {selectedPub.sdg_source ? (
                    <span className="font-mono text-[10px] text-fg-subtle">
                      {selectedPub.sdg_source}
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {selectedPub.sdg_goals.map((g) => {
                    const def = sdgDefinitions.find((d) => d.sdg === g);
                    return (
                      <Badge key={g} tone="primary" size="sm">
                        {def ? `${def.code} · ${def.shortTitle}` : `ODS ${g}`}
                      </Badge>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {/* Palabras clave y Resumen Completo desde Elsevier */}
            {detailLoading ? (
              <div className="space-y-2 rounded-xl border border-border bg-surface p-3.5">
                <Skeleton className="h-3 w-36" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-11/12" />
                <Skeleton className="h-4 w-4/5" />
              </div>
            ) : null}

            {!detailLoading && detailFull?.auth_keywords ? (
              <div className="rounded-xl border border-border bg-surface p-3.5 space-y-1.5">
                <span className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle block">
                  Palabras Clave de Autor (Scopus)
                </span>
                <p className="text-xs text-fg-muted leading-relaxed">
                  {detailFull.auth_keywords}
                </p>
              </div>
            ) : null}

            {!detailLoading && detailFull?.abstract_text ? (
              <div className="rounded-xl border border-border bg-surface p-3.5 space-y-1.5">
                <span className="font-mono text-[10px] uppercase tracking-widest text-fg-subtle block">
                  Resumen Indexado en Scopus
                </span>
                <p className="text-xs sm:text-sm text-fg leading-relaxed whitespace-pre-line">
                  {detailFull.abstract_text}
                </p>
              </div>
            ) : null}
          </div>
        ) : null}
      </MetrikResponsiveSheet>
    </MetrikPageShell>
  );
}
