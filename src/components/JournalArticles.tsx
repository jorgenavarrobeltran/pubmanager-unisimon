'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import {
  Activity,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  Layers,
  Pencil,
  Users,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Badge,
  Button,
  EmptyState,
  Input,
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
  MetrikResponsiveSheet,
  MetrikSectionCard,
  MetrikSegmentedBar,
  Progress,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Separator,
  SheetFooter,
  Spinner,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  toast,
  type MetrikBadgeTone,
  type MetrikChipFilterItem,
  type MetrikCrossFilterRow,
  type MetrikKpiItem,
  type MetrikSegmentItem,
} from '@/components/ui/metrik-patterns';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';

export interface JournalArticlesProps {
  journalId: string;
}

interface ArticleRecord {
  id: string;
  ojs_id: number;
  title: string;
  section: string | null;
  status: string;
  language: string | null;
  keywords: string | null;
  doi: string | null;
  ojs_url: string | null;
  submission_date: string | null;
  source: string | null;
}

interface EnrichedArticle extends ArticleRecord {
  issueLabel: string | null;
  yearLabel: string | null;
  abstractViews: number;
  pdfViews: number;
}

interface ViewItem {
  article_ojs_id: number;
  title: string | null;
  issue: string | null;
  pub_date: string | null;
  abstract_views: number;
  total_galley_views: number;
  pdf_views: number;
}

interface ReviewSummaryRow {
  recommendation: string | null;
  reviewer_first_name: string | null;
  reviewer_last_name: string | null;
}

interface ReviewStat {
  totalReviews: number;
  uniqueReviewers: number;
  recommendations: Array<{ label: string; count: number; pct: number; tone: MetrikBadgeTone }>;
}

interface ArticleAuthorRecord {
  id?: string;
  first_name: string | null;
  last_name: string | null;
  affiliation: string | null;
  country: string | null;
  email?: string | null;
  orcid?: string | null;
  author_order?: number | null;
}

interface ArticleReviewRecord {
  id?: string;
  reviewer_first_name: string | null;
  reviewer_last_name: string | null;
  reviewer_affiliation: string | null;
  recommendation: string | null;
  date_assigned: string | null;
  date_completed: string | null;
  declined: boolean | null;
}

interface OjsOfficialStats {
  slug: string;
  syncedAt: string;
  totalSubmissionsInOjs: number;
  submissionsInProgress: number;
  rejectionRatePct: number;
  acceptanceRatePct: number;
  submissionsDeclinedDeskReject: number;
  submissionsDeclinedPostReview: number;
}

type ArticleStatusFilter = 'all' | 'Publicado' | 'Rechazado' | 'Revisión' | 'Envío';

type RechartsTooltipValue =
  | number
  | string
  | ReadonlyArray<number | string>
  | undefined;

const STATUS_META: Record<
  Exclude<ArticleStatusFilter, 'all'>,
  { label: string; singular: string; tone: MetrikBadgeTone }
> = {
  Publicado: { label: 'Publicados', singular: 'Publicado', tone: 'success' },
  Rechazado: { label: 'Rechazados', singular: 'Rechazado', tone: 'danger' },
  Revisión: { label: 'En revisión', singular: 'Revisión', tone: 'warning' },
  Envío: { label: 'En envío', singular: 'Envío', tone: 'info' },
};

function getStatusBadgeTone(status: string): MetrikBadgeTone {
  if (status === 'Publicado') return 'success';
  if (status === 'Rechazado') return 'danger';
  if (status === 'Revisión') return 'warning';
  if (status === 'Envío') return 'info';
  return 'neutral';
}

function getRecommendationTone(rec: string): MetrikBadgeTone {
  const lower = rec.toLowerCase();
  if (lower.includes('aceptar')) return 'success';
  if (lower.includes('modificaciones') || lower.includes('revisión') || lower.includes('revision')) {
    return 'warning';
  }
  if (lower.includes('no publicable') || lower.includes('rechazar')) return 'danger';
  return 'info';
}

function toSafeTooltipNumber(val: RechartsTooltipValue): number {
  if (Array.isArray(val)) {
    const first = val[0];
    return typeof first === 'number' ? first : Number(first) || 0;
  }
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  const parsed = Number(val);
  return Number.isFinite(parsed) ? parsed : 0;
}

interface ArticleEditorialEditFormProps {
  article: EnrichedArticle;
  onSaved: () => void;
}

function ArticleEditorialEditForm({ article, onSaved }: ArticleEditorialEditFormProps) {
  const [status, setStatus] = useState<string>(article.status || 'Publicado');
  const [section, setSection] = useState<string>(article.section || '');
  const [source, setSource] = useState<string>(article.source || article.issueLabel || '');
  const [doi, setDoi] = useState<string>(article.doi || '');
  const [ojsUrl, setOjsUrl] = useState<string>(article.ojs_url || '');
  const [saving, setSaving] = useState<boolean>(false);

  const handleSave = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSaving(true);

    try {
      const supabase = createClient();
      const cleanedDoi = doi
        .trim()
        .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '');
      const { error } = await supabase
        .from('journal_articles')
        .update({
          status,
          section: section.trim() || null,
          source: source.trim() || null,
          doi: cleanedDoi || null,
          ojs_url: ojsUrl.trim() || null,
        })
        .eq('id', article.id);

      if (error) {
        toast.error(error.message);
        setSaving(false);
        return;
      }

      toast.success('Metadatos editoriales del artículo actualizados.');
      setSaving(false);
      onSaved();
    } catch {
      toast.error('No se pudieron actualizar los metadatos del artículo.');
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="art-edit-status">Estado editorial</Label>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger id="art-edit-status">
              <SelectValue placeholder="Estado" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Publicado">Publicado</SelectItem>
              <SelectItem value="Revisión">En revisión</SelectItem>
              <SelectItem value="Envío">En envío</SelectItem>
              <SelectItem value="Rechazado">Rechazado</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="art-edit-section">Sección de la revista</Label>
          <Input
            id="art-edit-section"
            value={section}
            onChange={(e) => setSection(e.target.value)}
            placeholder="Ej: Artículos de investigación"
          />
        </div>

        <div className="sm:col-span-2 space-y-1.5 min-w-0">
          <Label htmlFor="art-edit-source">Fascículo / Volumen y Número OJS</Label>
          <Input
            id="art-edit-source"
            value={source}
            onChange={(e) => setSource(e.target.value)}
            placeholder="Ej: Vol. 27 Núm. 51 (2024)"
          />
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="art-edit-doi">Identificador DOI</Label>
          <Input
            id="art-edit-doi"
            value={doi}
            onChange={(e) => setDoi(e.target.value)}
            placeholder="10.17081/..."
            className="font-mono"
          />
        </div>

        <div className="space-y-1.5 min-w-0">
          <Label htmlFor="art-edit-ojs">URL artículo en OJS</Label>
          <Input
            id="art-edit-ojs"
            type="url"
            value={ojsUrl}
            onChange={(e) => setOjsUrl(e.target.value)}
            placeholder="https://revistas.unisimon.edu.co/..."
          />
        </div>
      </div>

      <SheetFooter className="pt-3 border-t border-border">
        <Button
          type="submit"
          variant="primary"
          size="sm"
          leftIcon={<Pencil aria-hidden="true" />}
          loading={saving}
        >
          Guardar gestión editorial
        </Button>
      </SheetFooter>
    </form>
  );
}

export default function JournalArticles({ journalId }: JournalArticlesProps) {
  const { canEditJournal } = useAuth();
  const canEdit = canEditJournal(journalId);

  const [articles, setArticles] = useState<ArticleRecord[]>([]);
  const [views, setViews] = useState<ViewItem[]>([]);
  const [reviewStat, setReviewStat] = useState<ReviewStat | null>(null);
  const [ojsOfficialStats, setOjsOfficialStats] = useState<OjsOfficialStats | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Interactive cross-filters
  const [statusFilter, setStatusFilter] = useState<ArticleStatusFilter>('all');
  const [yearFilter, setYearFilter] = useState<string | null>(null);
  const [issueFilter, setIssueFilter] = useState<string | null>(null);
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');

  // Detail & management Sheet state
  const [selectedArticleId, setSelectedArticleId] = useState<string | null>(null);
  const [loadingDetailId, setLoadingDetailId] = useState<string | null>(null);
  const [articleAuthors, setArticleAuthors] = useState<Record<string, ArticleAuthorRecord[]>>({});
  const [articleReviews, setArticleReviews] = useState<Record<string, ArticleReviewRecord[]>>({});

  const loadData = useCallback(async () => {
    try {
      setLoadError(null);
      const supabase = createClient();

      const [artsRes, viewsRes, reviewsRes, ojsStatsRes] = await Promise.all([
        supabase
          .from('journal_articles')
          .select(
            'id, ojs_id, title, section, status, language, keywords, doi, ojs_url, submission_date, source',
          )
          .eq('journal_id', journalId)
          .order('submission_date', { ascending: false }),
        supabase
          .from('article_views')
          .select(
            'article_ojs_id, title, issue, pub_date, abstract_views, total_galley_views, pdf_views',
          )
          .eq('journal_id', journalId)
          .order('abstract_views', { ascending: false }),
        supabase
          .from('article_reviews')
          .select('recommendation, reviewer_first_name, reviewer_last_name')
          .eq('journal_id', journalId),
        fetch(
          `/api/live-sync?action=ojs-editorial-stats&journalId=${encodeURIComponent(journalId)}`,
          { cache: 'no-store' },
        )
          .then((r) => (r.ok ? (r.json() as Promise<OjsOfficialStats>) : null))
          .catch(() => null),
      ]);

      if (artsRes.error) {
        setLoadError(artsRes.error.message);
        setLoading(false);
        return;
      }

      setArticles((artsRes.data ?? []) as ArticleRecord[]);
      setViews((viewsRes.data ?? []) as ViewItem[]);
      setOjsOfficialStats(ojsStatsRes);

      const rawReviews = (reviewsRes.data ?? []) as ReviewSummaryRow[];
      if (rawReviews.length > 0) {
        const reviewerSet = new Set<string>();
        const recCounts = new Map<string, number>();

        for (const r of rawReviews) {
          const fullName = `${r.reviewer_first_name ?? ''} ${r.reviewer_last_name ?? ''}`.trim();
          if (fullName) reviewerSet.add(fullName);
          if (r.recommendation) {
            recCounts.set(r.recommendation, (recCounts.get(r.recommendation) ?? 0) + 1);
          }
        }

        const totalRecs = Array.from(recCounts.values()).reduce((s, n) => s + n, 0);
        const recommendations = Array.from(recCounts.entries())
          .sort((a, b) => b[1] - a[1])
          .map(([label, count]) => ({
            label,
            count,
            pct: totalRecs > 0 ? Math.round((count / totalRecs) * 100) : 0,
            tone: getRecommendationTone(label),
          }));

        setReviewStat({
          totalReviews: rawReviews.length,
          uniqueReviewers: reviewerSet.size,
          recommendations,
        });
      } else {
        setReviewStat(null);
      }

      setLoading(false);
    } catch {
      setLoadError('No fue posible consultar el catálogo de artículos OJS de esta revista.');
      setLoading(false);
    }
  }, [journalId]);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (!cancelled) {
        void loadData();
      }
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [loadData]);

  // Single-pass index of OJS article_views
  const viewAggregation = useMemo(() => {
    const byOjsId = new Map<number, ViewItem>();
    const issueCountFromViews = new Map<string, number>();
    const issueYearFromViews = new Map<string, string>();
    let totalAbstracts = 0;
    let totalPdfs = 0;

    for (const v of views) {
      if (typeof v.article_ojs_id === 'number' && !byOjsId.has(v.article_ojs_id)) {
        byOjsId.set(v.article_ojs_id, v);
      }
      totalAbstracts += v.abstract_views || 0;
      totalPdfs += v.pdf_views || 0;

      if (v.issue) {
        issueCountFromViews.set(v.issue, (issueCountFromViews.get(v.issue) ?? 0) + 1);
        if (!issueYearFromViews.has(v.issue)) {
          const match = v.issue.match(/\((\d{4})\)/);
          if (match?.[1]) {
            issueYearFromViews.set(v.issue, match[1]);
          }
        }
      }
    }

    return {
      byOjsId,
      issueCountFromViews,
      issueYearFromViews,
      hasViews: views.length > 0,
      totalAbstracts,
      totalPdfs,
      top5: views.slice(0, 5),
    };
  }, [views]);

  // Enrich articles with fascículo/issue & views in a single pass
  const enrichedArticles = useMemo<EnrichedArticle[]>(() => {
    return articles.map((a) => {
      const view = viewAggregation.byOjsId.get(a.ojs_id);
      const issueLabel = view?.issue || a.source || null;
      const subYear = a.submission_date ? a.submission_date.substring(0, 4) : null;
      const pubYear = view?.pub_date ? view.pub_date.substring(0, 4) : null;
      return {
        ...a,
        issueLabel,
        yearLabel: subYear && /^\d{4}$/.test(subYear) ? subYear : pubYear,
        abstractViews: view?.abstract_views ?? 0,
        pdfViews: view?.pdf_views ?? 0,
      };
    });
  }, [articles, viewAggregation.byOjsId]);

  // Global counts, yearly metrics & fascículo metrics in one pass
  const portfolioStats = useMemo(() => {
    const statusMap: Record<string, number> = {};
    const yearMap = new Map<string, { pub: number; rej: number; other: number; total: number }>();
    const issueMapFromArticles = new Map<string, number>();

    for (const a of enrichedArticles) {
      statusMap[a.status] = (statusMap[a.status] ?? 0) + 1;

      if (a.yearLabel && /^\d{4}$/.test(a.yearLabel)) {
        const cur = yearMap.get(a.yearLabel) ?? { pub: 0, rej: 0, other: 0, total: 0 };
        cur.total += 1;
        if (a.status === 'Publicado') cur.pub += 1;
        else if (a.status === 'Rechazado') cur.rej += 1;
        else cur.other += 1;
        yearMap.set(a.yearLabel, cur);
      }

      if (a.issueLabel) {
        issueMapFromArticles.set(
          a.issueLabel,
          (issueMapFromArticles.get(a.issueLabel) ?? 0) + 1,
        );
      }
    }

    const yearStats = Array.from(yearMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([year, d]) => ({
        year,
        ...d,
        rejRate: d.total > 0 ? Math.round((d.rej / d.total) * 100) : 0,
      }));

    const yearRejLookup = new Map(yearStats.map((y) => [y.year, y.rejRate]));

    // Prefer views issue counts when available, enriched with any source fascículos in articles
    const combinedIssueCounts = new Map<string, number>(viewAggregation.issueCountFromViews);
    for (const [iss, cnt] of issueMapFromArticles.entries()) {
      if (!combinedIssueCounts.has(iss)) {
        combinedIssueCounts.set(iss, cnt);
      }
    }

    const issueStats = Array.from(combinedIssueCounts.entries())
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([issue, count]) => {
        const matchedYear =
          viewAggregation.issueYearFromViews.get(issue) ??
          issue.match(/\((\d{4})\)/)?.[1] ??
          null;
        const rejRate = matchedYear ? (yearRejLookup.get(matchedYear) ?? null) : null;
        return { issue, count, year: matchedYear, rejRate };
      });

    let totalPub = 0;
    let totalRej = 0;
    let totalYearlySubmissions = 0;
    for (const y of yearStats) {
      totalPub += y.pub;
      totalRej += y.rej;
      totalYearlySubmissions += y.total;
    }

    const avgPubPerYear = yearStats.length > 0 ? totalPub / yearStats.length : 0;
    const globalRejRate =
      totalYearlySubmissions > 0
        ? Math.round((totalRej / totalYearlySubmissions) * 100)
        : 0;
    const avgPerIssue =
      issueStats.length > 0
        ? issueStats.reduce((s, d) => s + d.count, 0) / issueStats.length
        : 0;

    return {
      statusMap,
      yearStats,
      issueStats,
      avgPubPerYear,
      globalRejRate,
      avgPerIssue,
    };
  }, [
    enrichedArticles,
    viewAggregation.issueCountFromViews,
    viewAggregation.issueYearFromViews,
  ]);

  // Filtered dataset for MetrikDataTable
  const filteredArticles = useMemo(() => {
    return enrichedArticles.filter((a) => {
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (yearFilter && a.yearLabel !== yearFilter) return false;
      if (issueFilter && a.issueLabel !== issueFilter) return false;
      const sub = a.submission_date?.substring(0, 10) || '';
      if (dateFrom && sub < dateFrom) return false;
      if (dateTo && sub > dateTo) return false;
      return true;
    });
  }, [enrichedArticles, statusFilter, yearFilter, issueFilter, dateFrom, dateTo]);

  const selectedArticle = useMemo(
    () => enrichedArticles.find((a) => a.id === selectedArticleId) ?? null,
    [enrichedArticles, selectedArticleId],
  );

  const openArticleSheet = useCallback(
    async (article: EnrichedArticle) => {
      setSelectedArticleId(article.id);
      const needsAuthors = !articleAuthors[article.id];
      const needsReviews = !articleReviews[article.id];
      if (!needsAuthors && !needsReviews) return;

      setLoadingDetailId(article.id);
      try {
        const supabase = createClient();
        const [auRes, rvRes] = await Promise.all([
          needsAuthors
            ? supabase
                .from('article_authors')
                .select('*')
                .eq('article_id', article.id)
                .order('author_order')
            : Promise.resolve({ data: null }),
          needsReviews
            ? supabase
                .from('article_reviews')
                .select('*')
                .eq('article_ojs_id', article.ojs_id)
                .eq('journal_id', journalId)
                .order('date_assigned')
            : Promise.resolve({ data: null }),
        ]);

        if (needsAuthors) {
          setArticleAuthors((prev) => ({
            ...prev,
            [article.id]: (auRes.data ?? []) as ArticleAuthorRecord[],
          }));
        }
        if (needsReviews) {
          setArticleReviews((prev) => ({
            ...prev,
            [article.id]: (rvRes.data ?? []) as ArticleReviewRecord[],
          }));
        }
      } finally {
        setLoadingDetailId((cur) => (cur === article.id ? null : cur));
      }
    },
    [articleAuthors, articleReviews, journalId],
  );

  const hasActiveFilters = Boolean(
    statusFilter !== 'all' || yearFilter || issueFilter || dateFrom || dateTo,
  );

  const clearAllFilters = useCallback(() => {
    setStatusFilter('all');
    setYearFilter(null);
    setIssueFilter(null);
    setDateFrom('');
    setDateTo('');
  }, []);

  // KPI Strip items (interactive cross-filtering)
  const kpiItems = useMemo<MetrikKpiItem[]>(() => {
    const pubCount = portfolioStats.statusMap.Publicado ?? 0;
    const rejCount = portfolioStats.statusMap.Rechazado ?? 0;
    const inFlowCount =
      (portfolioStats.statusMap['Revisión'] ?? 0) +
      (portfolioStats.statusMap['Envío'] ?? 0);

    const items: MetrikKpiItem[] = [
      {
        id: 'total-articles',
        label: 'TOTAL ARTÍCULOS',
        value: enrichedArticles.length.toLocaleString('es-CO'),
        hint:
          filteredArticles.length !== enrichedArticles.length
            ? `${filteredArticles.length.toLocaleString('es-CO')} visibles con filtro`
            : `${portfolioStats.issueStats.length} fascículos registrados`,
        icon: <FileText />,
        active: statusFilter === 'all' && !yearFilter && !issueFilter,
        onClick: clearAllFilters,
      },
      {
        id: 'published',
        label: 'PUBLICADOS',
        value: pubCount.toLocaleString('es-CO'),
        hint: `Promedio ${portfolioStats.avgPubPerYear.toFixed(1)} art/año`,
        badge: { text: 'OJS', tone: 'success' },
        icon: <CheckCircle2 />,
        active: statusFilter === 'Publicado',
        onClick: () =>
          setStatusFilter((prev) => (prev === 'Publicado' ? 'all' : 'Publicado')),
      },
      {
        id: 'rejected',
        label: 'RECHAZADOS',
        value: rejCount.toLocaleString('es-CO'),
        hint: `Rechazo histórico: ${portfolioStats.globalRejRate}%`,
        badge:
          portfolioStats.globalRejRate > 0
            ? { text: `${portfolioStats.globalRejRate}%`, tone: 'danger' }
            : undefined,
        icon: <XCircle />,
        active: statusFilter === 'Rechazado',
        onClick: () =>
          setStatusFilter((prev) => (prev === 'Rechazado' ? 'all' : 'Rechazado')),
      },
    ];

    if (inFlowCount > 0) {
      items.push({
        id: 'in-review',
        label: 'EN PROCESO EDITORIAL',
        value: inFlowCount.toLocaleString('es-CO'),
        hint: `${portfolioStats.statusMap['Revisión'] ?? 0} revisión · ${portfolioStats.statusMap['Envío'] ?? 0} envío`,
        badge: { text: 'Activo', tone: 'warning' },
        icon: <Clock />,
        active: statusFilter === 'Revisión',
        onClick: () =>
          setStatusFilter((prev) => (prev === 'Revisión' ? 'all' : 'Revisión')),
      });
    }

    if (reviewStat) {
      items.push({
        id: 'reviewers',
        label: 'BANCO DE PARES',
        value: reviewStat.uniqueReviewers.toLocaleString('es-CO'),
        hint: `${reviewStat.totalReviews.toLocaleString('es-CO')} evaluaciones registradas`,
        icon: <Users />,
      });
    }

    if (viewAggregation.hasViews) {
      items.push({
        id: 'views',
        label: 'LECTURAS EN OJS',
        value: viewAggregation.totalAbstracts.toLocaleString('es-CO'),
        hint: `${viewAggregation.totalPdfs.toLocaleString('es-CO')} descargas PDF`,
        icon: <Eye />,
      });
    }

    return items.slice(0, 6);
  }, [
    clearAllFilters,
    enrichedArticles.length,
    filteredArticles.length,
    issueFilter,
    portfolioStats,
    reviewStat,
    statusFilter,
    viewAggregation.hasViews,
    viewAggregation.totalAbstracts,
    viewAggregation.totalPdfs,
    yearFilter,
  ]);

  // Status segmented bar
  const statusSegments = useMemo<MetrikSegmentItem[]>(() => {
    return [
      {
        id: 'pub',
        label: 'Publicados',
        value: portfolioStats.statusMap.Publicado ?? 0,
        tone: 'success',
        detail: `${(portfolioStats.statusMap.Publicado ?? 0).toLocaleString('es-CO')}`,
      },
      {
        id: 'rev',
        label: 'En revisión',
        value: portfolioStats.statusMap['Revisión'] ?? 0,
        tone: 'warning',
        detail: `${(portfolioStats.statusMap['Revisión'] ?? 0).toLocaleString('es-CO')}`,
      },
      {
        id: 'env',
        label: 'En envío',
        value: portfolioStats.statusMap['Envío'] ?? 0,
        tone: 'info',
        detail: `${(portfolioStats.statusMap['Envío'] ?? 0).toLocaleString('es-CO')}`,
      },
      {
        id: 'rej',
        label: 'Rechazados',
        value: portfolioStats.statusMap.Rechazado ?? 0,
        tone: 'danger',
        detail: `${(portfolioStats.statusMap.Rechazado ?? 0).toLocaleString('es-CO')}`,
      },
    ];
  }, [portfolioStats.statusMap]);

  // Chip filters
  const statusChips = useMemo<MetrikChipFilterItem<ArticleStatusFilter>[]>(() => {
    const chips: MetrikChipFilterItem<ArticleStatusFilter>[] = [
      { value: 'all', label: 'Todos', count: enrichedArticles.length },
    ];
    const keys: Array<Exclude<ArticleStatusFilter, 'all'>> = [
      'Publicado',
      'Rechazado',
      'Revisión',
      'Envío',
    ];
    for (const k of keys) {
      const c = portfolioStats.statusMap[k] ?? 0;
      if (c > 0 || statusFilter === k) {
        chips.push({ value: k, label: STATUS_META[k].label, count: c });
      }
    }
    return chips;
  }, [enrichedArticles.length, portfolioStats.statusMap, statusFilter]);

  // CrossFilterCard rows: Yearly production & rejection
  const yearCrossRows = useMemo<MetrikCrossFilterRow[]>(() => {
    const recent = [...portfolioStats.yearStats].reverse().slice(0, 8);
    const maxTotal = Math.max(...recent.map((r) => r.total), 1);
    return recent.map((d) => {
      const pubPct = (d.pub / maxTotal) * 100;
      const rejPct = (d.rej / maxTotal) * 100;
      return {
        id: d.year,
        label: `Vigencia ${d.year}`,
        primaryMetric: `${d.pub} pub / ${d.total} env`,
        secondaryLeft: `${d.rej} rechazados`,
        secondaryRight: `Rechazo: ${d.rejRate}%`,
        sharePct: pubPct,
        tone: 'primary',
        secondarySharePct: rejPct,
        secondaryTone: 'danger',
      };
    });
  }, [portfolioStats.yearStats]);

  // CrossFilterCard rows: Fascículos / Números OJS
  const issueCrossRows = useMemo<MetrikCrossFilterRow[]>(() => {
    const topIssues = portfolioStats.issueStats.slice(0, 8);
    const maxIssue = Math.max(...topIssues.map((d) => d.count), 1);
    return topIssues.map((d) => ({
      id: d.issue,
      label: d.issue,
      primaryMetric: `${d.count} art.`,
      secondaryLeft: d.year ? `Año ${d.year}` : 'Fascículo OJS',
      secondaryRight: d.rejRate !== null ? `Rechazo anual: ${d.rejRate}%` : undefined,
      sharePct: (d.count / maxIssue) * 100,
      tone: 'info',
    }));
  }, [portfolioStats.issueStats]);

  const articleColumns = useMemo<ColumnDef<EnrichedArticle>[]>(
    () => [
      {
        id: 'titulo',
        header: 'Artículo',
        accessorKey: 'title',
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div className="min-w-0 max-w-xl space-y-1">
              <button
                type="button"
                onClick={() => void openArticleSheet(item)}
                className="text-left font-medium text-fg hover:text-primary transition-colors duration-fast line-clamp-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
              >
                {item.title}
              </button>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-fg-muted">
                <span className="font-mono text-[11px] text-fg-subtle tabular-nums">
                  OJS #{item.ojs_id}
                </span>
                {item.keywords ? (
                  <span className="truncate max-w-xs">{item.keywords}</span>
                ) : null}
              </div>
            </div>
          );
        },
      },
      {
        id: 'fasciculo',
        header: 'Sección y fascículo',
        accessorFn: (row) => row.issueLabel || row.section || '',
        cell: ({ row }) => {
          const item = row.original;
          return (
            <div className="min-w-0 space-y-0.5">
              <div className="text-xs font-medium text-fg truncate max-w-[220px]">
                {item.issueLabel || 'Sin fascículo asignado'}
              </div>
              <div className="text-[11px] text-fg-muted truncate max-w-[220px]">
                {item.section || 'Sección general'}
              </div>
            </div>
          );
        },
      },
      {
        id: 'estado',
        header: 'Estado',
        accessorKey: 'status',
        cell: ({ row }) => (
          <Badge tone={getStatusBadgeTone(row.original.status)} size="sm" dot>
            {row.original.status}
          </Badge>
        ),
      },
      {
        id: 'doi',
        header: 'DOI',
        accessorFn: (row) => row.doi || '',
        cell: ({ row }) => {
          const doi = row.original.doi;
          if (!doi) {
            return <span className="text-xs text-fg-subtle">—</span>;
          }
          const href = doi.startsWith('http') ? doi : `https://doi.org/${doi}`;
          return (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-mono text-xs text-info hover:underline break-all max-w-[180px]"
            >
              <span className="truncate">{doi}</span>
              <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
            </a>
          );
        },
      },
      {
        id: 'lecturas',
        header: 'Lecturas OJS',
        accessorFn: (row) => row.abstractViews,
        cell: ({ row }) => {
          const item = row.original;
          if (item.abstractViews === 0 && item.pdfViews === 0) {
            return <span className="font-mono text-xs text-fg-subtle tabular-nums">—</span>;
          }
          return (
            <div className="sm:text-right font-mono text-xs tabular-nums">
              <div className="font-semibold text-fg">
                {item.abstractViews.toLocaleString('es-CO')}
              </div>
              <div className="text-[11px] text-fg-muted">
                {item.pdfViews.toLocaleString('es-CO')} PDF
              </div>
            </div>
          );
        },
      },
      {
        id: 'fecha',
        header: 'Fecha envío',
        accessorFn: (row) => row.submission_date || '',
        cell: ({ row }) => (
          <span className="font-mono text-xs text-fg-muted tabular-nums sm:whitespace-nowrap">
            {row.original.submission_date?.substring(0, 10) || '—'}
          </span>
        ),
      },
      {
        id: 'acciones',
        header: 'Ficha',
        enableSorting: false,
        cell: ({ row }) => (
          <div data-stack-full="true" className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void openArticleSheet(row.original)}
            >
              {canEdit ? 'Gestionar' : 'Ver ficha'}
            </Button>
          </div>
        ),
      },
    ],
    [canEdit, openArticleSheet],
  );

  const searchArticleFn = useCallback((row: EnrichedArticle, q: string) => {
    return (
      row.title.toLowerCase().includes(q) ||
      (row.keywords ?? '').toLowerCase().includes(q) ||
      (row.doi ?? '').toLowerCase().includes(q) ||
      (row.section ?? '').toLowerCase().includes(q) ||
      (row.issueLabel ?? '').toLowerCase().includes(q) ||
      String(row.ojs_id).includes(q)
    );
  }, []);

  if (loading) {
    return <MetrikLoadingState kpiCount={5} rows={6} />;
  }

  if (loadError) {
    return (
      <MetrikErrorState
        title="Error al cargar artículos OJS"
        message={loadError}
        onRetry={() => void loadData()}
      />
    );
  }

  if (articles.length === 0 && !ojsOfficialStats) {
    return (
      <EmptyState
        icon={<FileText aria-hidden="true" />}
        title="Sin artículos importados en esta revista"
        description="Ejecuta la sincronización editorial OJS o importa el historial de envíos para visualizar artículos, fascículos y evaluaciones de pares."
      />
    );
  }

  const currentAuthors = selectedArticle ? (articleAuthors[selectedArticle.id] ?? []) : [];
  const currentReviews = selectedArticle ? (articleReviews[selectedArticle.id] ?? []) : [];
  const isDetailLoading = Boolean(selectedArticle && loadingDetailId === selectedArticle.id);

  const tableResetKey = `${statusFilter}::${yearFilter ?? ''}::${issueFilter ?? ''}::${dateFrom}::${dateTo}`;

  return (
    <div className="w-full min-w-0 space-y-4 sm:space-y-6">
      {/* 1. OJS Live REST API Official Stats */}
      {ojsOfficialStats ? (
        <MetrikSectionCard
          eyebrow="CONEXIÓN EN VIVO · OJS REST API V1"
          title={`Flujo editorial oficial (${ojsOfficialStats.slug})`}
          description={`Última sincronización: ${new Date(ojsOfficialStats.syncedAt).toLocaleString('es-CO')}`}
          actions={
            <Badge tone="success" size="sm" dot>
              OJS conectado
            </Badge>
          }
        >
          <MetrikKpiStrip
            columns={4}
            items={[
              {
                id: 'ojs-total',
                label: 'HISTÓRICO OJS',
                value: ojsOfficialStats.totalSubmissionsInOjs.toLocaleString('es-CO'),
                hint: 'Envíos totales en plataforma',
                icon: <Layers />,
              },
              {
                id: 'ojs-progress',
                label: 'EN CURSO AHORA',
                value: ojsOfficialStats.submissionsInProgress.toLocaleString('es-CO'),
                hint: 'Manuscritos activos en flujo',
                badge: { text: 'En vivo', tone: 'info' },
                icon: <Activity />,
              },
              {
                id: 'ojs-rejection',
                label: 'TASA DE RECHAZO',
                value: `${ojsOfficialStats.rejectionRatePct}%`,
                hint: `${ojsOfficialStats.submissionsDeclinedDeskReject} desk · ${ojsOfficialStats.submissionsDeclinedPostReview} pares`,
                badge: { text: 'Selectividad', tone: 'danger' },
                icon: <XCircle />,
              },
              {
                id: 'ojs-acceptance',
                label: 'TASA DE ACEPTACIÓN',
                value: `${ojsOfficialStats.acceptanceRatePct}%`,
                hint: 'Artículos aprobados tras evaluación',
                badge: { text: 'Aceptación', tone: 'success' },
                icon: <CheckCircle2 />,
              },
            ]}
          />
        </MetrikSectionCard>
      ) : null}

      {/* 2. Interactive KPI Strip + Proportional Segmented Bar */}
      <div className="space-y-3 min-w-0">
        <MetrikKpiStrip items={kpiItems} />
        <MetrikSectionCard
          eyebrow="BALANCE DE FLUJO EDITORIAL"
          title="Distribución proporcional por estado del manuscrito"
        >
          <MetrikSegmentedBar
            segments={statusSegments}
            ariaLabel="Distribución de artículos por estado editorial"
          />
        </MetrikSectionCard>
      </div>

      {/* 3. Analytical Cross-Filter Cards & Evolution Chart */}
      {(yearCrossRows.length > 0 || issueCrossRows.length > 0) ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
          {yearCrossRows.length > 0 ? (
            <MetrikCrossFilterCard
              eyebrow="FILTRO CRUZADO POR VIGENCIA"
              title="Publicados y tasa de rechazo anual"
              icon={<Calendar />}
              rows={yearCrossRows}
              selectedId={yearFilter}
              onSelect={(yr) =>
                setYearFilter((prev) => (prev === yr ? null : yr))
              }
              footer={
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-fg-muted border-t border-border pt-2 tabular-nums">
                  <span>
                    Promedio:{' '}
                    <strong className="font-semibold text-fg">
                      {portfolioStats.avgPubPerYear.toFixed(1)} art/año
                    </strong>
                  </span>
                  <span>
                    Rechazo global:{' '}
                    <strong className="font-semibold text-danger">
                      {portfolioStats.globalRejRate}%
                    </strong>
                  </span>
                </div>
              }
            />
          ) : null}

          {issueCrossRows.length > 0 ? (
            <MetrikCrossFilterCard
              eyebrow="FILTRO CRUZADO POR FASCÍCULO"
              title="Artículos por número publicado en OJS"
              icon={<BookOpen />}
              rows={issueCrossRows}
              selectedId={issueFilter}
              onSelect={(iss) =>
                setIssueFilter((prev) => (prev === iss ? null : iss))
              }
              footer={
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-fg-muted border-t border-border pt-2 tabular-nums">
                  <span>
                    Fascículos detectados:{' '}
                    <strong className="font-semibold text-fg">
                      {portfolioStats.issueStats.length}
                    </strong>
                  </span>
                  <span>
                    Promedio:{' '}
                    <strong className="font-semibold text-info">
                      {portfolioStats.avgPerIssue.toFixed(1)} art/número
                    </strong>
                  </span>
                </div>
              }
            />
          ) : null}
        </div>
      ) : null}

      {/* 4. Historical Submissions BarChart (Recharts with Metri-K tokens) */}
      {portfolioStats.yearStats.length > 1 ? (
        <MetrikSectionCard
          eyebrow="EVOLUCIÓN HISTÓRICA OJS"
          title="Envíos recibidos, artículos publicados y rechazados por año"
          description="Comparativo multianual de manuscritos sometidos frente a los publicados y rechazados."
        >
          <div className="h-60 sm:h-72 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={portfolioStats.yearStats}
                margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke={METRIK_CHART_COLORS.border}
                />
                <XAxis
                  dataKey="year"
                  tick={METRIK_CHART_AXIS_TICK}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={METRIK_CHART_AXIS_TICK}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={METRIK_CHART_TOOLTIP_STYLE}
                  formatter={(value: RechartsTooltipValue) =>
                    toSafeTooltipNumber(value).toLocaleString('es-CO')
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
                  dataKey="pub"
                  name="Publicados"
                  stackId="editorial"
                  fill={METRIK_CHART_COLORS.teal}
                />
                <Bar
                  dataKey="other"
                  name="En proceso"
                  stackId="editorial"
                  fill={METRIK_CHART_COLORS.blue}
                />
                <Bar
                  dataKey="rej"
                  name="Rechazados"
                  stackId="editorial"
                  fill={METRIK_CHART_COLORS.coral}
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </MetrikSectionCard>
      ) : null}

      {/* 5. Peer Recommendations & Top 5 Viewed Articles */}
      {((reviewStat && reviewStat.recommendations.length > 0) ||
        viewAggregation.top5.length > 0) ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
          {reviewStat && reviewStat.recommendations.length > 0 ? (
            <MetrikSectionCard
              eyebrow="EVALUACIÓN POR PARES"
              title="Dictámenes emitidos por revisores"
              description={`${reviewStat.totalReviews.toLocaleString('es-CO')} conceptos emitidos por ${reviewStat.uniqueReviewers.toLocaleString('es-CO')} evaluadores únicos.`}
            >
              <div className="space-y-3">
                {reviewStat.recommendations.map((rec) => (
                  <div key={rec.label} className="space-y-1.5 min-w-0">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-fg truncate">{rec.label}</span>
                      <div className="flex items-center gap-2 shrink-0 tabular-nums">
                        <Badge tone={rec.tone} size="sm">
                          {rec.pct}%
                        </Badge>
                        <span className="font-mono text-fg-muted">
                          {rec.count.toLocaleString('es-CO')}
                        </span>
                      </div>
                    </div>
                    <Progress
                      value={rec.pct}
                      tone={
                        rec.tone === 'success'
                          ? 'success'
                          : rec.tone === 'warning'
                            ? 'warning'
                            : rec.tone === 'danger'
                              ? 'danger'
                              : 'primary'
                      }
                    />
                  </div>
                ))}
              </div>
            </MetrikSectionCard>
          ) : null}

          {viewAggregation.top5.length > 0 ? (
            <MetrikSectionCard
              eyebrow="IMPACTO DE LECTURA"
              title="Top 5 artículos más consultados en OJS"
              description="Clasificación histórica por vistas de resumen y descargas de galeradas PDF."
            >
              <div className="divide-y divide-border">
                {viewAggregation.top5.map((v, idx) => {
                  const matchedArticle = enrichedArticles.find(
                    (a) => a.ojs_id === v.article_ojs_id,
                  );
                  const innerRow = (
                    <div className="flex items-start justify-between gap-3 py-2.5 min-w-0">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <Badge
                          tone={idx === 0 ? 'primary' : idx < 3 ? 'info' : 'neutral'}
                          size="sm"
                        >
                          #{idx + 1}
                        </Badge>
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-medium text-fg line-clamp-2">
                            {v.title || `Artículo OJS #${v.article_ojs_id}`}
                          </div>
                          {v.issue ? (
                            <div className="text-[11px] text-fg-muted truncate mt-0.5">
                              {v.issue}
                            </div>
                          ) : null}
                        </div>
                      </div>
                      <div className="text-right font-mono text-xs shrink-0 tabular-nums">
                        <div className="font-semibold text-primary inline-flex items-center gap-1">
                          <Eye className="size-3.5" aria-hidden="true" />
                          {(v.abstract_views || 0).toLocaleString('es-CO')}
                        </div>
                        <div className="text-[11px] text-fg-muted">
                          {(v.pdf_views || 0).toLocaleString('es-CO')} PDF
                        </div>
                      </div>
                    </div>
                  );

                  if (matchedArticle) {
                    return (
                      <button
                        key={`${v.article_ojs_id}-${idx}`}
                        type="button"
                        onClick={() => void openArticleSheet(matchedArticle)}
                        className="w-full text-left hover:bg-surface-muted/60 rounded-md px-1.5 transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {innerRow}
                      </button>
                    );
                  }

                  return <div key={`${v.article_ojs_id}-${idx}`}>{innerRow}</div>;
                })}
              </div>
            </MetrikSectionCard>
          ) : null}
        </div>
      ) : null}

      {/* 6. Operational DataTable of Articles & Issues */}
      <MetrikSectionCard
        eyebrow="CATÁLOGO EDITORIAL DE LA REVISTA"
        title="Listado operativo de artículos y fascículos OJS"
        description={`Mostrando ${filteredArticles.length.toLocaleString('es-CO')} de ${enrichedArticles.length.toLocaleString('es-CO')} manuscritos registrados.`}
      >
        <div className="space-y-4 min-w-0">
          <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-3 min-w-0">
            <MetrikChipFilterBar
              items={statusChips}
              value={statusFilter}
              onChange={setStatusFilter}
              ariaLabel="Filtrar artículos por estado editorial"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 shrink-0 min-w-0">
              <div className="space-y-1 min-w-0">
                <Label htmlFor="ja-date-from" className="text-xs text-fg-muted">
                  Envío desde
                </Label>
                <Input
                  id="ja-date-from"
                  type="date"
                  size="sm"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="font-mono tabular-nums"
                />
              </div>
              <div className="space-y-1 min-w-0">
                <Label htmlFor="ja-date-to" className="text-xs text-fg-muted">
                  Envío hasta
                </Label>
                <Input
                  id="ja-date-to"
                  type="date"
                  size="sm"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="font-mono tabular-nums"
                />
              </div>
            </div>
          </div>

          <MetrikActiveFilterBar
            visible={hasActiveFilters}
            onReset={clearAllFilters}
            summary={
              <span className="flex flex-wrap items-center gap-1.5">
                <span>Filtros activos:</span>
                {statusFilter !== 'all' ? (
                  <Badge tone={getStatusBadgeTone(statusFilter)} size="sm">
                    Estado: {statusFilter}
                  </Badge>
                ) : null}
                {yearFilter ? (
                  <Badge tone="primary" size="sm">
                    Año: {yearFilter}
                  </Badge>
                ) : null}
                {issueFilter ? (
                  <Badge tone="info" size="sm">
                    Fascículo: {issueFilter}
                  </Badge>
                ) : null}
                {dateFrom ? (
                  <Badge tone="neutral" size="sm">
                    Desde: {dateFrom}
                  </Badge>
                ) : null}
                {dateTo ? (
                  <Badge tone="neutral" size="sm">
                    Hasta: {dateTo}
                  </Badge>
                ) : null}
              </span>
            }
          />

          <MetrikDataTable
            columns={articleColumns}
            data={filteredArticles}
            resetKey={tableResetKey}
            searchFn={searchArticleFn}
            searchPlaceholder="Buscar por título, palabra clave, DOI, fascículo o #OJS..."
            searchAriaLabel="Buscar artículos en la revista"
            pageSize={20}
            stackOnMobile
            emptyTitle="No hay artículos que coincidan con el filtro"
            emptyDescription="Modifica la búsqueda o restablece los filtros de estado, vigencia o fascículo."
            onClearFilters={hasActiveFilters ? clearAllFilters : undefined}
          />
        </div>
      </MetrikSectionCard>

      {/* 7. Detail & Editorial Management Sheet (replaces legacy colSpan sub-rows) */}
      <MetrikResponsiveSheet
        open={Boolean(selectedArticle)}
        onOpenChange={(open) => {
          if (!open) setSelectedArticleId(null);
        }}
        eyebrow={
          selectedArticle ? `MANUSCRITO OJS #${selectedArticle.ojs_id}` : 'FICHA OJS'
        }
        title={selectedArticle?.title ?? 'Detalle del artículo'}
        description={
          selectedArticle
            ? `${selectedArticle.issueLabel || 'Sin fascículo asignado'} · ${selectedArticle.section || 'Sección general'}`
            : undefined
        }
        desktopClassName="sm:max-w-2xl"
      >
        {selectedArticle ? (
          <div className="space-y-5 min-w-0">
            {/* Quick badges & external actions */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={getStatusBadgeTone(selectedArticle.status)} dot>
                  {selectedArticle.status}
                </Badge>
                {selectedArticle.language ? (
                  <Badge tone="neutral" size="sm">
                    Idioma: {selectedArticle.language.toUpperCase()}
                  </Badge>
                ) : null}
                {selectedArticle.submission_date ? (
                  <Badge tone="neutral" size="sm">
                    Envío: {selectedArticle.submission_date.substring(0, 10)}
                  </Badge>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {selectedArticle.doi ? (
                  <Button asChild variant="outline" size="sm" rightIcon={<ExternalLink aria-hidden="true" />}>
                    <a
                      href={
                        selectedArticle.doi.startsWith('http')
                          ? selectedArticle.doi
                          : `https://doi.org/${selectedArticle.doi}`
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Abrir DOI
                    </a>
                  </Button>
                ) : null}
                {selectedArticle.ojs_url ? (
                  <Button asChild variant="outline" size="sm" rightIcon={<ExternalLink aria-hidden="true" />}>
                    <a
                      href={selectedArticle.ojs_url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Ver en OJS
                    </a>
                  </Button>
                ) : null}
              </div>
            </div>

            {/* Readership stats if present */}
            {(selectedArticle.abstractViews > 0 || selectedArticle.pdfViews > 0) ? (
              <MetrikKpiStrip
                columns={2}
                items={[
                  {
                    id: 'sheet-abs-views',
                    label: 'VISTAS DE RESUMEN',
                    value: selectedArticle.abstractViews.toLocaleString('es-CO'),
                    icon: <Eye />,
                  },
                  {
                    id: 'sheet-pdf-views',
                    label: 'DESCARGAS PDF',
                    value: selectedArticle.pdfViews.toLocaleString('es-CO'),
                    icon: <FileText />,
                  },
                ]}
              />
            ) : null}

            {/* Keywords */}
            {selectedArticle.keywords ? (
              <div className="space-y-1.5">
                <div className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                  Palabras clave
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {selectedArticle.keywords
                    .split(/[;,]/)
                    .map((kw) => kw.trim())
                    .filter(Boolean)
                    .map((kw, idx) => (
                      <Badge key={`${kw}-${idx}`} tone="neutral" size="sm">
                        {kw}
                      </Badge>
                    ))}
                </div>
              </div>
            ) : null}

            <Separator />

            <Tabs defaultValue="peers" className="w-full min-w-0 space-y-4">
              <TabsList variant="underline" className="w-full justify-start gap-4">
                <TabsTrigger value="peers">
                  Autores y evaluación ({currentAuthors.length + currentReviews.length})
                </TabsTrigger>
                {canEdit ? (
                  <TabsTrigger value="manage">
                    Gestión de fascículo / OJS
                  </TabsTrigger>
                ) : null}
              </TabsList>

              <TabsContent value="peers" className="space-y-4">
                {isDetailLoading ? (
                  <div className="flex items-center gap-2 py-6 text-sm text-fg-muted">
                    <Spinner size="sm" />
                    <span>Cargando autores y dictámenes de pares...</span>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 min-w-0">
                    {/* Authors */}
                    <div className="space-y-2.5 min-w-0">
                      <div className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                        Autores registrados ({currentAuthors.length})
                      </div>
                      {currentAuthors.length === 0 ? (
                        <p className="text-xs text-fg-muted">
                          No hay metadatos de autoría importados para este envío.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {currentAuthors.map((au, idx) => (
                            <div
                              key={au.id ?? idx}
                              className="rounded-lg border border-border bg-bg/60 p-3 space-y-1 min-w-0"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <Badge tone="primary" size="sm">
                                  {idx + 1}
                                </Badge>
                                <span className="text-sm font-semibold text-fg truncate">
                                  {`${au.first_name ?? ''} ${au.last_name ?? ''}`.trim() ||
                                    'Autor sin nombre'}
                                </span>
                              </div>
                              {au.affiliation ? (
                                <div className="text-xs text-fg-muted break-words">
                                  {au.affiliation}
                                </div>
                              ) : null}
                              {au.country ? (
                                <div className="inline-flex items-center gap-1 text-[11px] text-fg-subtle font-mono">
                                  <Globe className="size-3" aria-hidden="true" />
                                  <span>{au.country}</span>
                                </div>
                              ) : null}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Reviews */}
                    <div className="space-y-2.5 min-w-0">
                      <div className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                        Evaluación por pares ({currentReviews.length})
                      </div>
                      {currentReviews.length === 0 ? (
                        <p className="text-xs text-fg-muted">
                          Sin rondas de evaluación registradas en OJS.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {currentReviews.map((rv, idx) => (
                            <div
                              key={rv.id ?? idx}
                              className="rounded-lg border border-border bg-surface p-3 space-y-1.5 min-w-0"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-sm font-semibold text-fg inline-flex items-center gap-1.5">
                                  <Award
                                    className="size-3.5 text-primary shrink-0"
                                    aria-hidden="true"
                                  />
                                  <span>
                                    {`${rv.reviewer_first_name ?? ''} ${rv.reviewer_last_name ?? ''}`.trim() ||
                                      `Par evaluador #${idx + 1}`}
                                  </span>
                                </span>
                                {rv.recommendation ? (
                                  <Badge
                                    tone={getRecommendationTone(rv.recommendation)}
                                    size="sm"
                                  >
                                    {rv.recommendation}
                                  </Badge>
                                ) : null}
                              </div>
                              <div className="text-xs text-fg-muted break-words">
                                {rv.reviewer_affiliation ? `${rv.reviewer_affiliation} · ` : ''}
                                {rv.date_completed
                                  ? `Completada: ${rv.date_completed.substring(0, 10)}`
                                  : rv.declined
                                    ? 'Declinó invitación'
                                    : 'En evaluación'}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </TabsContent>

              {canEdit ? (
                <TabsContent value="manage">
                  <ArticleEditorialEditForm
                    key={selectedArticle.id}
                    article={selectedArticle}
                    onSaved={() => void loadData()}
                  />
                </TabsContent>
              ) : null}
            </Tabs>
          </div>
        ) : null}
      </MetrikResponsiveSheet>
    </div>
  );
}
