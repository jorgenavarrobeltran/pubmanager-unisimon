'use client';

import { useMemo, useState } from 'react';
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
  BarChart3,
  BookOpen,
  Calendar,
  Hash,
  Layers,
  TrendingUp,
  Users,
} from 'lucide-react';
import { BOOK_TYPES } from '@/lib/constants';
import { MetrikDataTable, type ColumnDef } from '@/components/ui/metrik-data-table';
import {
  Badge,
  Card,
  EmptyState,
  Label,
  METRIK_CHART_AXIS_TICK,
  METRIK_CHART_COLORS,
  METRIK_CHART_TOOLTIP_STYLE,
  MetrikChipFilterBar,
  type MetrikChipFilterItem,
  MetrikKpiStrip,
  type MetrikKpiItem,
  MetrikSectionCard,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/metrik-patterns';

/* ─── Types ─── */
export interface BookForStats {
  id: string;
  title: string;
  book_type: string | null;
  status: string;
  year_published: number | null;
  format: string | null;
  editorial: string | null;
  tipo_minciencias: string | null;
  subtipo_minciencias: string | null;
  num_authors: number | null;
  num_chapters: number | null;
  isbn_digital: string | null;
  isbn_print: string | null;
}

export interface ChapterForStats {
  id: string;
  book_id: string;
}

export interface AuthorLinkForStats {
  book_id: string;
  person_id: string;
  role: string;
}

export interface BookStatsProps {
  books: BookForStats[];
  chapters: ChapterForStats[];
  authorLinks: AuthorLinkForStats[];
}

interface YearlyStatRow {
  year: string;
  libros: number;
  capítulos: number;
  autores: number;
  completo: number;
  compilatorio: number;
  memorias: number;
  cartilla: number;
  isbn: number;
}

type PeriodPresetValue = '3' | '5' | '10' | '0' | 'custom';

/* ─── Constants with Metri-K CSS Tokens (Zero HEX) ─── */
const TYPE_COLORS: Record<string, string> = {
  libro_completo: METRIK_CHART_COLORS.teal,
  libro_compilatorio: METRIK_CHART_COLORS.blue,
  memorias: METRIK_CHART_COLORS.amber,
  cartilla_manual: METRIK_CHART_COLORS.coral,
};

const FORMAT_COLORS: Record<string, string> = {
  digital: METRIK_CHART_COLORS.blue,
  impreso: METRIK_CHART_COLORS.teal,
  ambos: METRIK_CHART_COLORS.amber,
  sin_datos: METRIK_CHART_COLORS.slate,
};

const FORMAT_LABELS: Record<string, string> = {
  digital: 'Digital',
  impreso: 'Impreso',
  ambos: 'Digital + Impreso',
  sin_datos: 'Sin datos',
};

const TIPO_MINC_LABELS: Record<string, string> = {
  'Nuevo Conocimiento': 'Nuevo Conocimiento',
  'Divulgación Pública de la Ciencia': 'Divulgación',
  Formación: 'Formación',
  Extensión: 'Extensión',
};

const PERIOD_CHIP_ITEMS: MetrikChipFilterItem<PeriodPresetValue>[] = [
  { value: '3', label: 'Últimos 3 años' },
  { value: '5', label: 'Últimos 5 años' },
  { value: '10', label: 'Últimos 10 años' },
  { value: '0', label: 'Todo el histórico' },
];

const NONE_YEAR = '__none__';

export default function BookStats({
  books,
  chapters,
  authorLinks,
}: BookStatsProps) {
  const currentYear = new Date().getFullYear();
  const [periodYears, setPeriodYears] = useState<number>(5);
  const [customFrom, setCustomFrom] = useState<number | null>(null);
  const [customTo, setCustomTo] = useState<number | null>(null);

  const allYears = useMemo(() => {
    const yrs: number[] = [];
    for (const b of books) {
      if (b.status === 'publicado' && b.year_published !== null) {
        yrs.push(b.year_published);
      }
    }
    const min = yrs.length > 0 ? Math.min(...yrs) : 2012;
    const max = yrs.length > 0 ? Math.max(...yrs) : currentYear;
    return Array.from({ length: Math.max(1, max - min + 1) }, (_, i) => min + i);
  }, [books, currentYear]);

  const yearRange = useMemo(() => {
    if (customFrom !== null && customTo !== null) {
      return { from: customFrom, to: customTo };
    }
    if (periodYears === 0) {
      const min = allYears.length > 0 ? allYears[0] : 2012;
      return { from: min, to: currentYear };
    }
    return { from: currentYear - periodYears + 1, to: currentYear };
  }, [periodYears, customFrom, customTo, allYears, currentYear]);

  const stats = useMemo(() => {
    const published: BookForStats[] = [];
    const publishedById = new Map<string, BookForStats>();

    for (const b of books) {
      if (
        b.status === 'publicado' &&
        b.year_published !== null &&
        b.year_published >= yearRange.from &&
        b.year_published <= yearRange.to
      ) {
        published.push(b);
        publishedById.set(b.id, b);
      }
    }

    const yearMap = new Map<
      number,
      {
        books: number;
        chapters: number;
        authors: Set<string>;
        completo: number;
        compilatorio: number;
        memorias: number;
        cartilla: number;
        isbnCount: number;
      }
    >();

    for (let y = yearRange.from; y <= yearRange.to; y++) {
      yearMap.set(y, {
        books: 0,
        chapters: 0,
        authors: new Set<string>(),
        completo: 0,
        compilatorio: 0,
        memorias: 0,
        cartilla: 0,
        isbnCount: 0,
      });
    }

    const typeCountMap = new Map<string, number>();
    const fmtCounts = new Map<string, number>();
    const mincCounts = new Map<string, number>();
    const subtipoCounts = new Map<string, number>();
    let hasAnyIsbn = 0;
    let hasBothIsbn = 0;

    // Single pass over published books (`js-combine-iterations`)
    for (const b of published) {
      const bucket = yearMap.get(b.year_published!);
      if (bucket) {
        bucket.books++;
        if (b.book_type === 'libro_completo') bucket.completo++;
        if (b.book_type === 'libro_compilatorio') bucket.compilatorio++;
        if (b.book_type === 'memorias') bucket.memorias++;
        if (b.book_type === 'cartilla_manual') bucket.cartilla++;
        if (b.isbn_digital || b.isbn_print) bucket.isbnCount++;
      }

      if (b.book_type) {
        typeCountMap.set(b.book_type, (typeCountMap.get(b.book_type) || 0) + 1);
      }
      const fmtKey = b.format || 'sin_datos';
      fmtCounts.set(fmtKey, (fmtCounts.get(fmtKey) || 0) + 1);

      if (b.tipo_minciencias) {
        mincCounts.set(
          b.tipo_minciencias,
          (mincCounts.get(b.tipo_minciencias) || 0) + 1,
        );
      }
      if (b.subtipo_minciencias) {
        subtipoCounts.set(
          b.subtipo_minciencias,
          (subtipoCounts.get(b.subtipo_minciencias) || 0) + 1,
        );
      }
      if (b.isbn_digital || b.isbn_print) hasAnyIsbn++;
      if (b.isbn_digital && b.isbn_print) hasBothIsbn++;
    }

    let filteredChaptersCount = 0;
    for (const ch of chapters) {
      const book = publishedById.get(ch.book_id);
      if (book?.year_published !== null && book?.year_published !== undefined) {
        filteredChaptersCount++;
        const bucket = yearMap.get(book.year_published);
        if (bucket) bucket.chapters++;
      }
    }

    const uniqueAuthorsSet = new Set<string>();
    const roleCounts = new Map<string, number>();
    for (const al of authorLinks) {
      const book = publishedById.get(al.book_id);
      if (book?.year_published !== null && book?.year_published !== undefined) {
        uniqueAuthorsSet.add(al.person_id);
        roleCounts.set(al.role, (roleCounts.get(al.role) || 0) + 1);
        const bucket = yearMap.get(book.year_published);
        if (bucket) bucket.authors.add(al.person_id);
      }
    }

    const yearlyData: YearlyStatRow[] = Array.from(yearMap.entries())
      .sort(([a], [b]) => a - b)
      .map(([year, d]) => ({
        year: year.toString(),
        libros: d.books,
        capítulos: d.chapters,
        autores: d.authors.size,
        completo: d.completo,
        compilatorio: d.compilatorio,
        memorias: d.memorias,
        cartilla: d.cartilla,
        isbn: d.isbnCount,
      }));

    const { cumulativeData } = yearlyData.reduce<{
      cum: number;
      cumulativeData: Array<YearlyStatRow & { acumulado: number }>;
    }>(
      (acc, d) => {
        const nextCum = acc.cum + d.libros;
        return {
          cum: nextCum,
          cumulativeData: [...acc.cumulativeData, { ...d, acumulado: nextCum }],
        };
      },
      { cum: 0, cumulativeData: [] },
    );

    const typeData = BOOK_TYPES.map((t) => ({
      name: t.label,
      value: typeCountMap.get(t.key) || 0,
      key: t.key,
    })).filter((d) => d.value > 0);

    const formatData = Array.from(fmtCounts.entries())
      .map(([key, value]) => ({
        name: FORMAT_LABELS[key] || key,
        value,
        key,
      }))
      .sort((a, b) => b.value - a.value);

    const mincData = Array.from(mincCounts.entries())
      .map(([key, value]) => ({
        name: TIPO_MINC_LABELS[key] || key,
        value,
      }))
      .sort((a, b) => b.value - a.value);

    const subtipoData = Array.from(subtipoCounts.entries())
      .map(([key, value]) => ({
        name: key.length > 20 ? `${key.slice(0, 20)}…` : key,
        fullName: key,
        value,
      }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 10);

    const roleData = Array.from(roleCounts.entries())
      .map(([k, v]) => ({ name: k, value: v }))
      .sort((a, b) => b.value - a.value);

    const totals = yearlyData.reduce(
      (acc, d) => ({
        libros: acc.libros + d.libros,
        capítulos: acc.capítulos + d.capítulos,
        autores: acc.autores + d.autores,
        completo: acc.completo + d.completo,
        compilatorio: acc.compilatorio + d.compilatorio,
        memorias: acc.memorias + d.memorias,
        cartilla: acc.cartilla + d.cartilla,
        isbn: acc.isbn + d.isbn,
      }),
      {
        libros: 0,
        capítulos: 0,
        autores: 0,
        completo: 0,
        compilatorio: 0,
        memorias: 0,
        cartilla: 0,
        isbn: 0,
      },
    );

    const yearsCount = yearlyData.length;
    const avgBooks = yearsCount > 0 ? (totals.libros / yearsCount).toFixed(1) : '0';
    const avgChapters =
      yearsCount > 0 ? (totals.capítulos / yearsCount).toFixed(1) : '0';
    const avgAuthors =
      yearsCount > 0 ? (totals.autores / yearsCount).toFixed(0) : '0';
    const avgIsbn = yearsCount > 0 ? (totals.isbn / yearsCount).toFixed(1) : '0';

    return {
      publishedCount: published.length,
      filteredChaptersCount,
      uniqueAuthors: uniqueAuthorsSet.size,
      yearlyData,
      cumulativeData,
      typeData,
      formatData,
      mincData,
      subtipoData,
      roleData,
      hasAnyIsbn,
      hasBothIsbn,
      totals,
      avgBooks,
      avgChapters,
      avgAuthors,
      avgIsbn,
    };
  }, [books, chapters, authorLinks, yearRange]);

  const activePresetValue: PeriodPresetValue =
    customFrom !== null && customTo !== null
      ? 'custom'
      : (String(periodYears) as PeriodPresetValue);

  const handlePresetChange = (next: PeriodPresetValue) => {
    if (next === 'custom') return;
    setPeriodYears(Number(next));
    setCustomFrom(null);
    setCustomTo(null);
  };

  const kpiItems = useMemo<MetrikKpiItem[]>(() => {
    const yearSpan = Math.max(1, yearRange.to - yearRange.from + 1);
    const chaptersPerBook =
      stats.publishedCount > 0
        ? (stats.filteredChaptersCount / stats.publishedCount).toFixed(1)
        : '0';

    return [
      {
        id: 'stats-published',
        label: 'Libros Publicados',
        value: stats.publishedCount.toLocaleString('es-CO'),
        hint: `Período ${yearRange.from}–${yearRange.to}`,
        icon: <BookOpen />,
      },
      {
        id: 'stats-chapters',
        label: 'Capítulos',
        value: stats.filteredChaptersCount.toLocaleString('es-CO'),
        hint: `Promedio ${chaptersPerBook} por libro`,
        icon: <Layers />,
      },
      {
        id: 'stats-authors',
        label: 'Autores Únicos',
        value: stats.uniqueAuthors.toLocaleString('es-CO'),
        hint: 'Participantes en el período',
        icon: <Users />,
      },
      {
        id: 'stats-avg',
        label: 'Promedio Anual',
        value: stats.avgBooks,
        hint: `${yearSpan} ${yearSpan === 1 ? 'año evaluado' : 'años evaluados'}`,
        icon: <TrendingUp />,
      },
      {
        id: 'stats-isbn',
        label: 'ISBN Registrados',
        value: stats.hasAnyIsbn.toLocaleString('es-CO'),
        hint: `${stats.hasBothIsbn.toLocaleString('es-CO')} con digital e impreso`,
        icon: <Hash />,
      },
    ];
  }, [stats, yearRange]);

  const yearlyColumns = useMemo<ColumnDef<YearlyStatRow>[]>(
    () => [
      {
        id: 'anio',
        header: 'Año',
        accessorFn: (row) => Number(row.year),
        cell: ({ row }) => (
          <span className="font-mono font-semibold tabular-nums text-primary">
            {row.original.year}
          </span>
        ),
      },
      {
        id: 'libros',
        header: 'Libros',
        accessorFn: (row) => row.libros,
        cell: ({ row }) => (
          <span className="font-semibold tabular-nums text-fg">
            {row.original.libros > 0
              ? row.original.libros.toLocaleString('es-CO')
              : '—'}
          </span>
        ),
      },
      {
        id: 'capitulos',
        header: 'Capítulos',
        accessorFn: (row) => row.capítulos,
        cell: ({ row }) => (
          <span className="tabular-nums text-fg-muted">
            {row.original.capítulos > 0
              ? row.original.capítulos.toLocaleString('es-CO')
              : '—'}
          </span>
        ),
      },
      {
        id: 'autores',
        header: 'Autores',
        accessorFn: (row) => row.autores,
        cell: ({ row }) => (
          <span className="tabular-nums text-fg-muted">
            {row.original.autores > 0
              ? row.original.autores.toLocaleString('es-CO')
              : '—'}
          </span>
        ),
      },
      {
        id: 'completo',
        header: 'Completo',
        accessorFn: (row) => row.completo,
        cell: ({ row }) => (
          <span className="tabular-nums text-fg-muted">
            {row.original.completo > 0 ? row.original.completo : '—'}
          </span>
        ),
      },
      {
        id: 'compilatorio',
        header: 'Compilatorio',
        accessorFn: (row) => row.compilatorio,
        cell: ({ row }) => (
          <span className="tabular-nums text-fg-muted">
            {row.original.compilatorio > 0 ? row.original.compilatorio : '—'}
          </span>
        ),
      },
      {
        id: 'memorias',
        header: 'Memorias',
        accessorFn: (row) => row.memorias,
        cell: ({ row }) => (
          <span className="tabular-nums text-fg-muted">
            {row.original.memorias > 0 ? row.original.memorias : '—'}
          </span>
        ),
      },
      {
        id: 'cartilla',
        header: 'Cartilla',
        accessorFn: (row) => row.cartilla,
        cell: ({ row }) => (
          <span className="tabular-nums text-fg-muted">
            {row.original.cartilla > 0 ? row.original.cartilla : '—'}
          </span>
        ),
      },
      {
        id: 'isbn',
        header: 'Con ISBN',
        accessorFn: (row) => row.isbn,
        cell: ({ row }) => (
          <span className="tabular-nums font-medium text-fg">
            {row.original.isbn > 0 ? row.original.isbn : '—'}
          </span>
        ),
      },
    ],
    [],
  );

  const renderLegendLabel = (val: string) => (
    <span className="text-xs text-fg-muted">{val}</span>
  );

  return (
    <div className="w-full max-w-full min-w-0 space-y-4 sm:space-y-6">
      {/* ─── Period filter bar ─── */}
      <Card className="w-full max-w-full min-w-0 rounded-xl p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-medium text-fg-muted">
            <Calendar className="size-4 text-primary shrink-0" aria-hidden="true" />
            <span>Ventana temporal de análisis</span>
          </div>
          <Badge tone="primary" size="sm" dot>
            Corte {yearRange.from}–{yearRange.to}
          </Badge>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 min-w-0">
          <MetrikChipFilterBar
            items={PERIOD_CHIP_ITEMS}
            value={activePresetValue}
            onChange={handlePresetChange}
            ariaLabel="Seleccionar período estadístico"
            className="flex-1"
          />

          <div className="grid grid-cols-2 sm:flex sm:items-end gap-2 shrink-0 min-w-0">
            <div className="space-y-1 min-w-0">
              <Label htmlFor="stats-year-from" className="text-[11px] text-fg-subtle">
                Desde
              </Label>
              <Select
                value={customFrom !== null ? String(customFrom) : NONE_YEAR}
                onValueChange={(val) => {
                  const parsed = val === NONE_YEAR ? null : Number.parseInt(val, 10);
                  setCustomFrom(parsed);
                  if (parsed !== null && (customTo === null || customTo < parsed)) {
                    setCustomTo(currentYear);
                  }
                }}
              >
                <SelectTrigger
                  id="stats-year-from"
                  className="w-full sm:w-28 min-w-0 tabular-nums"
                >
                  <SelectValue placeholder="Desde" />
                </SelectTrigger>
                <SelectContent className="metrik-scope">
                  <SelectItem value={NONE_YEAR}>Desde</SelectItem>
                  {allYears.map((y) => (
                    <SelectItem key={y} value={String(y)}>
                      {y}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1 min-w-0">
              <Label htmlFor="stats-year-to" className="text-[11px] text-fg-subtle">
                Hasta
              </Label>
              <Select
                value={customTo !== null ? String(customTo) : NONE_YEAR}
                onValueChange={(val) => {
                  const parsed = val === NONE_YEAR ? null : Number.parseInt(val, 10);
                  setCustomTo(parsed);
                  if (parsed !== null && (customFrom === null || customFrom > parsed)) {
                    setCustomFrom(parsed);
                  }
                }}
              >
                <SelectTrigger
                  id="stats-year-to"
                  className="w-full sm:w-28 min-w-0 tabular-nums"
                >
                  <SelectValue placeholder="Hasta" />
                </SelectTrigger>
                <SelectContent className="metrik-scope">
                  <SelectItem value={NONE_YEAR}>Hasta</SelectItem>
                  {allYears.map((y) => (
                    <SelectItem key={y} value={String(y)}>
                      {y}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
      </Card>

      {/* ─── KPI Row ─── */}
      <MetrikKpiStrip items={kpiItems} columns={5} />

      {/* ─── Summary Annual Table (MetrikDataTable) ─── */}
      <MetrikSectionCard
        eyebrow="Serie Anual Consolidada"
        title="Resumen de Producción por Año"
        description={`Detalle anual de libros publicados, capítulos, autores y tipologías (${yearRange.from}–${yearRange.to}).`}
      >
        <div className="space-y-3 min-w-0">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 rounded-lg border border-border bg-surface-muted/40 p-3 text-xs tabular-nums">
            <div className="min-w-0">
              <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                Total Libros
              </div>
              <div className="font-display text-base font-bold text-fg">
                {stats.totals.libros.toLocaleString('es-CO')}
              </div>
              <div className="text-[11px] text-fg-muted">
                Prom. {stats.avgBooks} / año
              </div>
            </div>
            <div className="min-w-0">
              <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                Total Capítulos
              </div>
              <div className="font-display text-base font-bold text-fg">
                {stats.totals.capítulos.toLocaleString('es-CO')}
              </div>
              <div className="text-[11px] text-fg-muted">
                Prom. {stats.avgChapters} / año
              </div>
            </div>
            <div className="min-w-0">
              <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                Participaciones Autorales
              </div>
              <div className="font-display text-base font-bold text-fg">
                {stats.totals.autores.toLocaleString('es-CO')}
              </div>
              <div className="text-[11px] text-fg-muted">
                Prom. {stats.avgAuthors} / año
              </div>
            </div>
            <div className="min-w-0">
              <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                Por Tipología
              </div>
              <div className="text-xs font-semibold text-fg">
                Comp.: {stats.totals.completo} · Cap.: {stats.totals.compilatorio}
              </div>
              <div className="text-[11px] text-fg-muted">
                Mem.: {stats.totals.memorias} · Cart.: {stats.totals.cartilla}
              </div>
            </div>
            <div className="min-w-0 col-span-2 sm:col-span-1">
              <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                Total con ISBN
              </div>
              <div className="font-display text-base font-bold text-primary">
                {stats.totals.isbn.toLocaleString('es-CO')}
              </div>
              <div className="text-[11px] text-fg-muted">
                Prom. {stats.avgIsbn} / año
              </div>
            </div>
          </div>

          <MetrikDataTable
            columns={yearlyColumns}
            data={stats.yearlyData}
            pageSize={20}
            stackOnMobile
            hideToolbar
            resetKey={`${yearRange.from}-${yearRange.to}`}
            emptyTitle="Sin registros anuales en este rango"
            emptyDescription="Ajusta el período de consulta para visualizar la producción editorial."
          />
        </div>
      </MetrikSectionCard>

      {/* ─── 8+ Recharts Analytical Panels in Responsive 2-Col Grid ─── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
        {/* Chart 1: Producción de Libros por Año */}
        <MetrikSectionCard
          eyebrow="Evolución Histórica"
          title="Producción de Libros por Año"
          description="Obras publicadas por vigencia y curva acumulada del período."
        >
          <div className="h-60 sm:h-72 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <ComposedChart
                data={stats.cumulativeData}
                margin={{ top: 8, right: 16, bottom: 4, left: 0 }}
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
                  yAxisId="left"
                  tick={METRIK_CHART_AXIS_TICK}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  tick={METRIK_CHART_AXIS_TICK}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip contentStyle={METRIK_CHART_TOOLTIP_STYLE} />
                <Legend
                  iconType="circle"
                  iconSize={8}
                  formatter={renderLegendLabel}
                />
                <Bar
                  yAxisId="left"
                  dataKey="libros"
                  name="Libros"
                  fill={METRIK_CHART_COLORS.teal}
                  radius={[4, 4, 0, 0]}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="acumulado"
                  name="Acumulado"
                  stroke={METRIK_CHART_COLORS.blue}
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </MetrikSectionCard>

        {/* Chart 2: Tipo de Libro */}
        <MetrikSectionCard
          eyebrow="Composición Editorial"
          title="Distribución por Tipo de Libro"
          description="Participación por modalidad bibliográfica en el período."
        >
          {stats.typeData.length === 0 ? (
            <EmptyState
              icon={<BarChart3 aria-hidden="true" />}
              title="Sin obras publicadas en el período"
              description="Selecciona un rango de años con publicaciones activas."
            />
          ) : (
            <div className="h-60 sm:h-72 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <PieChart>
                  <Pie
                    data={stats.typeData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={88}
                    paddingAngle={3}
                    strokeWidth={0}
                  >
                    {stats.typeData.map((entry, idx) => (
                      <Cell
                        key={entry.key}
                        fill={
                          TYPE_COLORS[entry.key] ||
                          METRIK_CHART_COLORS.categorical[
                            idx % METRIK_CHART_COLORS.categorical.length
                          ]
                        }
                      />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={METRIK_CHART_TOOLTIP_STYLE} />
                  <Legend
                    iconType="circle"
                    iconSize={8}
                    formatter={renderLegendLabel}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </MetrikSectionCard>

        {/* Chart 3: Capítulos por Año */}
        <MetrikSectionCard
          eyebrow="Producción Capitular"
          title="Capítulos de Libro por Año"
          description="Volumen anual de capítulos arbitrados vinculados al catálogo."
        >
          <div className="h-60 sm:h-72 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <AreaChart
                data={stats.yearlyData}
                margin={{ top: 8, right: 16, bottom: 4, left: 0 }}
              >
                <defs>
                  <linearGradient id="metrikGradChapters" x1="0" y1="0" x2="0" y2="1">
                    <stop
                      offset="5%"
                      stopColor={METRIK_CHART_COLORS.teal}
                      stopOpacity={0.28}
                    />
                    <stop
                      offset="95%"
                      stopColor={METRIK_CHART_COLORS.teal}
                      stopOpacity={0}
                    />
                  </linearGradient>
                </defs>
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
                <Tooltip contentStyle={METRIK_CHART_TOOLTIP_STYLE} />
                <Area
                  type="monotone"
                  dataKey="capítulos"
                  name="Capítulos"
                  stroke={METRIK_CHART_COLORS.teal}
                  fill="url(#metrikGradChapters)"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </MetrikSectionCard>

        {/* Chart 4: Autores Participantes por Año */}
        <MetrikSectionCard
          eyebrow="Comunidad Autoral"
          title="Autores Participantes por Año"
          description="Investigadores y coautores únicos con obras publicadas por año."
        >
          <div className="h-60 sm:h-72 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <AreaChart
                data={stats.yearlyData}
                margin={{ top: 8, right: 16, bottom: 4, left: 0 }}
              >
                <defs>
                  <linearGradient id="metrikGradAuthors" x1="0" y1="0" x2="0" y2="1">
                    <stop
                      offset="5%"
                      stopColor={METRIK_CHART_COLORS.blue}
                      stopOpacity={0.28}
                    />
                    <stop
                      offset="95%"
                      stopColor={METRIK_CHART_COLORS.blue}
                      stopOpacity={0}
                    />
                  </linearGradient>
                </defs>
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
                <Tooltip contentStyle={METRIK_CHART_TOOLTIP_STYLE} />
                <Area
                  type="monotone"
                  dataKey="autores"
                  name="Autores"
                  stroke={METRIK_CHART_COLORS.blue}
                  fill="url(#metrikGradAuthors)"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </MetrikSectionCard>

        {/* Chart 5: Tipos de Libro por Año */}
        <MetrikSectionCard
          eyebrow="Mix Anual"
          title="Tipos de Libro por Año"
          description="Composición anual entre libros completos, compilatorios, memorias y cartillas."
        >
          <div className="h-60 sm:h-72 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart
                data={stats.yearlyData}
                margin={{ top: 8, right: 16, bottom: 4, left: 0 }}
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
                <Tooltip contentStyle={METRIK_CHART_TOOLTIP_STYLE} />
                <Legend
                  iconType="circle"
                  iconSize={8}
                  formatter={renderLegendLabel}
                />
                <Bar
                  dataKey="completo"
                  name="Completo"
                  stackId="a"
                  fill={METRIK_CHART_COLORS.teal}
                />
                <Bar
                  dataKey="compilatorio"
                  name="Compilatorio"
                  stackId="a"
                  fill={METRIK_CHART_COLORS.blue}
                />
                <Bar
                  dataKey="memorias"
                  name="Memorias"
                  stackId="a"
                  fill={METRIK_CHART_COLORS.amber}
                />
                <Bar
                  dataKey="cartilla"
                  name="Cartilla"
                  stackId="a"
                  fill={METRIK_CHART_COLORS.coral}
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </MetrikSectionCard>

        {/* Chart 6: Formato de Publicación */}
        <MetrikSectionCard
          eyebrow="Soporte Editorial"
          title="Formato de Publicación"
          description="Proporción entre ediciones digitales, impresas y mixtas."
        >
          {stats.formatData.length === 0 ? (
            <EmptyState
              icon={<BarChart3 aria-hidden="true" />}
              title="Sin formatos registrados"
              description="No existen obras publicadas en el rango seleccionado."
            />
          ) : (
            <div className="h-60 sm:h-72 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <PieChart>
                  <Pie
                    data={stats.formatData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={86}
                    paddingAngle={3}
                    strokeWidth={0}
                  >
                    {stats.formatData.map((entry, idx) => (
                      <Cell
                        key={entry.key}
                        fill={
                          FORMAT_COLORS[entry.key] ||
                          METRIK_CHART_COLORS.categorical[
                            idx % METRIK_CHART_COLORS.categorical.length
                          ]
                        }
                      />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={METRIK_CHART_TOOLTIP_STYLE} />
                  <Legend
                    iconType="circle"
                    iconSize={8}
                    formatter={renderLegendLabel}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </MetrikSectionCard>

        {/* Chart 7: Tipo Minciencias */}
        <MetrikSectionCard
          eyebrow="Modelo de Medición"
          title="Clasificación Tipo Minciencias"
          description="Obras agrupadas por macro-categoría de reconocimiento."
        >
          {stats.mincData.length === 0 ? (
            <EmptyState
              icon={<BarChart3 aria-hidden="true" />}
              title="Sin clasificación Minciencias en el período"
              description="Las obras de este rango aún no registran tipología Minciencias."
            />
          ) : (
            <div className="h-60 sm:h-72 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <BarChart
                  data={stats.mincData}
                  layout="vertical"
                  margin={{ top: 6, right: 16, bottom: 6, left: 4 }}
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
                    dataKey="name"
                    tick={METRIK_CHART_AXIS_TICK}
                    width={104}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip contentStyle={METRIK_CHART_TOOLTIP_STYLE} />
                  <Bar
                    dataKey="value"
                    name="Libros"
                    fill={METRIK_CHART_COLORS.teal}
                    radius={[0, 4, 4, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </MetrikSectionCard>

        {/* Chart 8: Subtipo Minciencias */}
        <MetrikSectionCard
          eyebrow="Subtipologías"
          title="Top 10 Subtipos Minciencias"
          description="Desglose específico por subtipo certificado del catálogo."
        >
          {stats.subtipoData.length === 0 ? (
            <EmptyState
              icon={<BarChart3 aria-hidden="true" />}
              title="Sin subtipos registrados"
              description="No hay subclasificaciones Minciencias en este rango de años."
            />
          ) : (
            <div className="h-60 sm:h-72 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <BarChart
                  data={stats.subtipoData}
                  layout="vertical"
                  margin={{ top: 6, right: 16, bottom: 6, left: 4 }}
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
                    dataKey="name"
                    tick={METRIK_CHART_AXIS_TICK}
                    width={112}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip contentStyle={METRIK_CHART_TOOLTIP_STYLE} />
                  <Bar
                    dataKey="value"
                    name="Libros"
                    fill={METRIK_CHART_COLORS.blue}
                    radius={[0, 4, 4, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </MetrikSectionCard>

        {/* Additional Chart: Roles de Autoría when present */}
        {stats.roleData.length > 0 ? (
          <MetrikSectionCard
            eyebrow="Créditos Editoriales"
            title="Distribución de Roles de Autoría"
            description="Participación por rol editorial (autor, compilador, coordinador, editor)."
            className="lg:col-span-2"
          >
            <div className="h-60 sm:h-72 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <PieChart>
                  <Pie
                    data={stats.roleData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={48}
                    outerRadius={84}
                    paddingAngle={3}
                    strokeWidth={0}
                  >
                    {stats.roleData.map((entry, idx) => (
                      <Cell
                        key={entry.name}
                        fill={
                          METRIK_CHART_COLORS.categorical[
                            idx % METRIK_CHART_COLORS.categorical.length
                          ]
                        }
                      />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={METRIK_CHART_TOOLTIP_STYLE} />
                  <Legend
                    iconType="circle"
                    iconSize={8}
                    formatter={renderLegendLabel}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </MetrikSectionCard>
        ) : null}
      </div>
    </div>
  );
}
