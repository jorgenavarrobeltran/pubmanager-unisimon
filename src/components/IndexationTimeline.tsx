'use client';

import { useEffect, useMemo, useState } from 'react';
import { Award, BookOpen, CornerDownRight, Globe } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import {
  Badge,
  EmptyState,
  MetrikLoadingState,
  MetrikScrollableTabsList,
  MetrikSectionCard,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsTrigger,
  cn,
  type MetrikBadgeTone,
} from '@/components/ui/metrik-patterns';

export type IndexerKind = 'publindex' | 'scopus';

interface IndexationRecord {
  journal_id: string;
  journal_name: string;
  indexer: string;
  category: string;
  year: number;
  subject_category: string | null;
}

export interface IndexationTimelineProps {
  indexer?: IndexerKind;
  onIndexerChange?: (next: IndexerKind) => void;
}

interface CategoryVisual {
  tone: MetrikBadgeTone;
  legend: string;
}

const PUBLINDEX_CATEGORIES: Record<string, CategoryVisual> = {
  A1: { tone: 'primary', legend: 'Más alta (A1)' },
  A2: { tone: 'info', legend: 'Alta (A2)' },
  B: { tone: 'warning', legend: 'Media (B)' },
  C: { tone: 'danger', legend: 'Básica (C)' },
};

const SCOPUS_CATEGORIES: Record<string, CategoryVisual> = {
  Q1: { tone: 'primary', legend: 'Top 25% (Q1)' },
  Q2: { tone: 'success', legend: 'Top 50% (Q2)' },
  Q3: { tone: 'warning', legend: 'Top 75% (Q3)' },
  Q4: { tone: 'danger', legend: 'Top 100% (Q4)' },
};

interface MatrixRowItem {
  key: string;
  journalId: string;
  label: string;
  subLabel?: string;
}

interface IndexationMatrixProps {
  indexer: IndexerKind;
  records: IndexationRecord[];
}

function IndexationMatrix({ indexer, records }: IndexationMatrixProps) {
  const palette = indexer === 'publindex' ? PUBLINDEX_CATEGORIES : SCOPUS_CATEGORIES;

  const { years, rows, cellMap } = useMemo(() => {
    const yearSet = new Set<number>();
    const rowMap = new Map<string, MatrixRowItem>();
    const lookup = new Map<string, string>();

    for (const d of records) {
      yearSet.add(d.year);

      if (indexer === 'scopus') {
        const sub = d.subject_category || 'General';
        const rKey = `${d.journal_id}|${sub}`;
        if (!rowMap.has(rKey)) {
          rowMap.set(rKey, {
            key: rKey,
            journalId: d.journal_id,
            label: d.journal_name,
            subLabel: sub,
          });
        }
        lookup.set(`${rKey}::${d.year}`, d.category);
      } else {
        const rKey = d.journal_id;
        if (!rowMap.has(rKey)) {
          rowMap.set(rKey, {
            key: rKey,
            journalId: d.journal_id,
            label: d.journal_name,
          });
        }
        lookup.set(`${rKey}::${d.year}`, d.category);
      }
    }

    const sortedYears = Array.from(yearSet).sort((a, b) => a - b);
    const sortedRows = Array.from(rowMap.values()).sort(
      (a, b) =>
        a.label.localeCompare(b.label) ||
        (a.subLabel || '').localeCompare(b.subLabel || ''),
    );

    return { years: sortedYears, rows: sortedRows, cellMap: lookup };
  }, [indexer, records]);

  if (records.length === 0) {
    return (
      <EmptyState
        icon={<BookOpen aria-hidden="true" />}
        title={`Sin registros históricos en ${indexer === 'publindex' ? 'Publindex' : 'Scopus'}`}
        description="Aún no se han registrado categorías históricas para este sistema de indexación."
      />
    );
  }

  return (
    <div className="space-y-4 min-w-0">
      <Table stackable containerClassName="rounded-xl border border-border bg-surface">
        <TableHeader>
          <TableRow>
            <TableHead
              className={cn(
                'sm:sticky sm:left-0 sm:z-10 sm:bg-surface font-mono text-[11px] uppercase tracking-wider text-fg-subtle',
                indexer === 'scopus' ? 'sm:min-w-[230px]' : 'sm:min-w-[190px]',
              )}
            >
              {indexer === 'scopus' ? 'Revista / Subject Category' : 'Revista'}
            </TableHead>
            {years.map((y) => (
              <TableHead
                key={y}
                className="text-center font-mono text-xs tabular-nums text-fg-muted sm:min-w-[56px]"
              >
                {y}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>

        <TableBody>
          {rows.map((row, idx) => {
            const isFirstInGroup =
              indexer === 'scopus' &&
              (idx === 0 || rows[idx - 1].journalId !== row.journalId);

            return (
              <TableRow
                key={row.key}
                className={cn(
                  isFirstInGroup && idx > 0 && 'sm:border-t-2 sm:border-t-border-strong/60',
                )}
              >
                <TableCell
                  label={indexer === 'scopus' ? 'Revista / Categoría' : 'Revista'}
                  className="sm:sticky sm:left-0 sm:z-10 sm:bg-surface font-medium text-fg"
                >
                  {indexer === 'scopus' ? (
                    <div className="min-w-0 space-y-0.5 text-right sm:text-left">
                      <div
                        className={cn(
                          'text-xs font-semibold text-fg',
                          !isFirstInGroup && 'sm:text-fg-muted sm:font-medium',
                        )}
                      >
                        {row.label}
                      </div>
                      <div className="inline-flex items-center gap-1 text-[11px] text-fg-muted">
                        <CornerDownRight
                          className="size-3 shrink-0 text-fg-subtle"
                          aria-hidden="true"
                        />
                        <span>{row.subLabel}</span>
                      </div>
                    </div>
                  ) : (
                    <span className="text-xs sm:text-sm font-semibold text-fg">
                      {row.label}
                    </span>
                  )}
                </TableCell>

                {years.map((y) => {
                  const cat = cellMap.get(`${row.key}::${y}`) ?? null;
                  const meta = cat ? palette[cat] : undefined;

                  return (
                    <TableCell
                      key={y}
                      label={String(y)}
                      className="sm:text-center tabular-nums"
                    >
                      {cat ? (
                        <Badge
                          tone={meta?.tone ?? 'neutral'}
                          size="sm"
                          title={`${row.label}${row.subLabel ? ` — ${row.subLabel}` : ''}: ${cat} (${y})`}
                          className="font-mono font-bold tabular-nums"
                        >
                          {cat}
                        </Badge>
                      ) : (
                        <span
                          aria-label={`Sin registro en ${y}`}
                          className="font-mono text-xs text-fg-subtle"
                        >
                          —
                        </span>
                      )}
                    </TableCell>
                  );
                })}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 pt-2 border-t border-border text-xs text-fg-muted">
        {Object.entries(palette).map(([cat, info]) => (
          <div key={cat} className="inline-flex items-center gap-1.5">
            <Badge tone={info.tone} size="sm" className="font-mono font-bold">
              {cat}
            </Badge>
            <span>{info.legend}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

interface RawIndexationRow {
  journal_id: string;
  category: string;
  year: number | string;
  subject_category: string | null;
  indexer: string;
  journals?: { name?: string } | Array<{ name?: string }> | null;
}

export default function IndexationTimeline({
  indexer,
  onIndexerChange,
}: IndexationTimelineProps) {
  const [internalIndexer, setInternalIndexer] = useState<IndexerKind>(
    indexer ?? 'publindex',
  );
  const [allData, setAllData] = useState<IndexationRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const activeIndexer: IndexerKind =
    onIndexerChange && indexer ? indexer : internalIndexer;

  const handleTabChange = (val: string) => {
    const next: IndexerKind = val === 'scopus' ? 'scopus' : 'publindex';
    setInternalIndexer(next);
    onIndexerChange?.(next);
  };

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const supabase = createClient();
          const { data: raw } = await supabase
            .from('journal_indexations')
            .select(
              'journal_id, category, year, subject_category, indexer, journals!inner(name)',
            )
            .order('year', { ascending: true });

          if (!active) return;

          const rowsRaw = (raw || []) as unknown as RawIndexationRow[];
          const mapped: IndexationRecord[] = rowsRaw.map((r) => {
            const jRel = Array.isArray(r.journals) ? r.journals[0] : r.journals;
            return {
              journal_id: r.journal_id,
              journal_name: jRel?.name || 'Revista',
              indexer: r.indexer,
              category: r.category,
              year: Number(r.year),
              subject_category: r.subject_category ?? null,
            };
          });
          setAllData(mapped);
        } finally {
          if (active) setLoading(false);
        }
      })();
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, []);

  const { publindexRecords, scopusRecords } = useMemo(() => {
    const pub: IndexationRecord[] = [];
    const sco: IndexationRecord[] = [];
    for (const r of allData) {
      if (r.indexer === 'publindex') pub.push(r);
      else if (r.indexer === 'scopus') sco.push(r);
    }
    return { publindexRecords: pub, scopusRecords: sco };
  }, [allData]);

  if (loading) {
    return <MetrikLoadingState kpiCount={2} rows={5} />;
  }

  return (
    <MetrikSectionCard
      eyebrow="TRAZABILIDAD HISTÓRICA"
      title={
        activeIndexer === 'publindex'
          ? 'Histórico Publindex (Minciencias) — Todas las Revistas'
          : 'Histórico Scopus / SCImago SJR — Cuartiles por Subject Category'
      }
      description="Evolución multianual de clasificación nacional e internacional verificada por corte oficial."
    >
      <Tabs value={activeIndexer} onValueChange={handleTabChange} className="space-y-4">
        <MetrikScrollableTabsList>
          <TabsTrigger value="publindex">
            <Award className="size-4 mr-1.5" aria-hidden="true" />
            <span>Publindex Minciencias</span>
            <span className="ml-1.5 font-mono text-[11px] tabular-nums text-fg-subtle">
              ({publindexRecords.length})
            </span>
          </TabsTrigger>
          <TabsTrigger value="scopus">
            <Globe className="size-4 mr-1.5" aria-hidden="true" />
            <span>Scopus / SCImago SJR</span>
            <span className="ml-1.5 font-mono text-[11px] tabular-nums text-fg-subtle">
              ({scopusRecords.length})
            </span>
          </TabsTrigger>
        </MetrikScrollableTabsList>

        <TabsContent value="publindex">
          <IndexationMatrix indexer="publindex" records={publindexRecords} />
        </TabsContent>

        <TabsContent value="scopus">
          <IndexationMatrix indexer="scopus" records={scopusRecords} />
        </TabsContent>
      </Tabs>
    </MetrikSectionCard>
  );
}
