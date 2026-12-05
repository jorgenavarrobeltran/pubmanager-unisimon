'use client';

import { useDeferredValue, useMemo, useState, type ReactNode } from 'react';
import {
  ArrowRight,
  BookMarked,
  BookOpen,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  FileText,
  Globe2,
  GraduationCap,
  Inbox,
  Layers,
  Megaphone,
  Newspaper,
  PenTool,
  RotateCcw,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import {
  OFFICIAL_MINCIENCIAS_PRODUCTS,
  type MincienciasProductCode,
  type MincienciasProductDef,
} from '@/lib/certificateTemplateMap';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  EmptyState,
  MetrikActiveFilterBar,
  MetrikChipFilterBar,
  MetrikKpiStrip,
  MetrikSearchInput,
  MetrikSectionCard,
  cn,
  type MetrikBadgeTone,
  type MetrikChipFilterItem,
  type MetrikKpiItem,
} from '@/components/ui/metrik-patterns';

export interface MincienciasGuideTabProps {
  onStartProduct?: (code: string, origin: 'interno' | 'externo') => void;
}

type ProductBlock = MincienciasProductDef['block'];
type BlockFilter = 'todos' | ProductBlock;

const BLOCK_SUMMARY = (() => {
  let nuevoConocimiento = 0;
  let divulgacion = 0;
  let formacion = 0;

  for (const prod of OFFICIAL_MINCIENCIAS_PRODUCTS) {
    if (prod.block === 'Nuevo Conocimiento') {
      nuevoConocimiento += 1;
    } else if (prod.block === 'Divulgación Pública') {
      divulgacion += 1;
    } else if (prod.block === 'Formación del Recurso Humano') {
      formacion += 1;
    }
  }

  return {
    total: OFFICIAL_MINCIENCIAS_PRODUCTS.length,
    nuevoConocimiento,
    divulgacion,
    formacion,
  };
})();

const CHIP_FILTER_ITEMS: MetrikChipFilterItem<BlockFilter>[] = [
  {
    value: 'todos',
    label: 'Todos los bloques',
    count: BLOCK_SUMMARY.total,
  },
  {
    value: 'Nuevo Conocimiento',
    label: 'Nuevo Conocimiento',
    count: BLOCK_SUMMARY.nuevoConocimiento,
  },
  {
    value: 'Divulgación Pública',
    label: 'Divulgación Pública',
    count: BLOCK_SUMMARY.divulgacion,
  },
  {
    value: 'Formación del Recurso Humano',
    label: 'Formación del Recurso Humano',
    count: BLOCK_SUMMARY.formacion,
  },
];

function getProductVectorIcon(code: MincienciasProductCode): ReactNode {
  switch (code) {
    case 'LIB':
      return <BookOpen className="size-4" aria-hidden="true" />;
    case 'CAP_LIB':
      return <Layers className="size-4" aria-hidden="true" />;
    case 'ERL':
      return <Newspaper className="size-4" aria-hidden="true" />;
    case 'NO_ESP':
      return <FileText className="size-4" aria-hidden="true" />;
    case 'LIB_DIV':
      return <BookMarked className="size-4" aria-hidden="true" />;
    case 'LIB_FOR':
      return <GraduationCap className="size-4" aria-hidden="true" />;
    case 'MAN_GUI':
      return <Wrench className="size-4" aria-hidden="true" />;
    case 'BOL':
      return <Megaphone className="size-4" aria-hidden="true" />;
  }
}

function getBlockBadgeTone(block: ProductBlock): MetrikBadgeTone {
  switch (block) {
    case 'Nuevo Conocimiento':
      return 'primary';
    case 'Divulgación Pública':
      return 'info';
    case 'Formación del Recurso Humano':
      return 'warning';
  }
}

export default function MincienciasGuideTab({
  onStartProduct,
}: MincienciasGuideTabProps) {
  const [search, setSearch] = useState('');
  const [blockFilter, setBlockFilter] = useState<BlockFilter>('todos');
  const [collapsedCodes, setCollapsedCodes] = useState<Record<string, boolean>>({});

  const deferredSearch = useDeferredValue(search);
  const normalizedQuery = deferredSearch.trim().toLowerCase();

  const filtered = useMemo(() => {
    return OFFICIAL_MINCIENCIAS_PRODUCTS.filter((prod) => {
      const matchBlock = blockFilter === 'todos' || prod.block === blockFilter;
      if (!matchBlock) return false;
      if (!normalizedQuery) return true;

      return (
        prod.title.toLowerCase().includes(normalizedQuery) ||
        prod.shortTitle.toLowerCase().includes(normalizedQuery) ||
        prod.code.toLowerCase().includes(normalizedQuery) ||
        prod.definition.toLowerCase().includes(normalizedQuery) ||
        prod.signerLabel.toLowerCase().includes(normalizedQuery) ||
        prod.internalChecklist.some((item) =>
          item.label.toLowerCase().includes(normalizedQuery),
        ) ||
        prod.externalChecklist.some((item) =>
          item.label.toLowerCase().includes(normalizedQuery),
        )
      );
    });
  }, [blockFilter, normalizedQuery]);

  const handleSearchChange = (next: string) => {
    setSearch(next);
    if (next.trim().length > 0) {
      setCollapsedCodes({});
    }
  };

  const handleBlockToggle = (target: BlockFilter) => {
    setBlockFilter((prev) =>
      target !== 'todos' && prev === target ? 'todos' : target,
    );
  };

  const handleResetFilters = () => {
    setSearch('');
    setBlockFilter('todos');
  };

  const allFilteredCollapsed =
    filtered.length > 0 &&
    filtered.every((prod) => Boolean(collapsedCodes[prod.code]));

  const handleToggleAllCards = () => {
    if (allFilteredCollapsed) {
      setCollapsedCodes({});
      return;
    }
    const next: Record<string, boolean> = { ...collapsedCodes };
    for (const prod of filtered) {
      next[prod.code] = true;
    }
    setCollapsedCodes(next);
  };

  const kpiItems: MetrikKpiItem[] = [
    {
      id: 'todos',
      label: 'Catálogo Oficial',
      value: BLOCK_SUMMARY.total,
      hint: 'Tipologías Minciencias 2024',
      icon: <BookOpen aria-hidden="true" />,
      active: blockFilter === 'todos',
      onClick: () => setBlockFilter('todos'),
    },
    {
      id: 'Nuevo Conocimiento',
      label: 'Nuevo Conocimiento',
      value: BLOCK_SUMMARY.nuevoConocimiento,
      hint: 'Aval + Créditos (LIB y CAP_LIB)',
      badge: { text: '2 Cert.', tone: 'info' },
      active: blockFilter === 'Nuevo Conocimiento',
      onClick: () => handleBlockToggle('Nuevo Conocimiento'),
    },
    {
      id: 'Divulgación Pública',
      label: 'Divulgación Pública',
      value: BLOCK_SUMMARY.divulgacion,
      hint: 'ERL, Cartillas, Guías y Boletines',
      badge: { text: '1 Cert.', tone: 'success' },
      active: blockFilter === 'Divulgación Pública',
      onClick: () => handleBlockToggle('Divulgación Pública'),
    },
    {
      id: 'Formación del Recurso Humano',
      label: 'Formación RR.HH.',
      value: BLOCK_SUMMARY.formacion,
      hint: 'Adopción curricular (LIB_FOR)',
      badge: { text: '1 Cert.', tone: 'warning' },
      active: blockFilter === 'Formación del Recurso Humano',
      onClick: () => handleBlockToggle('Formación del Recurso Humano'),
    },
  ];

  const isFiltered = blockFilter !== 'todos' || normalizedQuery.length > 0;

  return (
    <div className="w-full max-w-full min-w-0 space-y-4 sm:space-y-5">
      <MetrikKpiStrip items={kpiItems} columns={4} />

      <MetrikSectionCard
        eyebrow="REFERENCIA NORMATIVA · MODELO DE MEDICIÓN MINCIENCIAS 2024"
        title={
          <span className="inline-flex items-center gap-2">
            <BookOpen className="size-4 text-primary shrink-0" aria-hidden="true" />
            <span>Guía Normativa de Certificación — 8 Productos Oficiales Minciencias 2024</span>
          </span>
        }
        description="Comparativo oficial de requisitos de auditoría y soportes documentales para publicaciones Internas (Ediciones Unisimón) vs. Externas (Editorial Externa)."
        actions={
          filtered.length > 0 ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              leftIcon={
                allFilteredCollapsed ? (
                  <ChevronsUpDown className="size-3.5" aria-hidden="true" />
                ) : (
                  <ChevronsDownUp className="size-3.5" aria-hidden="true" />
                )
              }
              onClick={handleToggleAllCards}
            >
              {allFilteredCollapsed ? 'Expandir requisitos' : 'Vista compacta'}
            </Button>
          ) : null
        }
        contentClassName="space-y-3.5"
      >
        <MetrikChipFilterBar
          items={CHIP_FILTER_ITEMS}
          value={blockFilter}
          onChange={setBlockFilter}
          ariaLabel="Filtrar guía por bloque Minciencias"
        />

        <MetrikSearchInput
          value={search}
          onChange={handleSearchChange}
          placeholder="Buscar producto, código (LIB, CAP_LIB, ERL, LIB_FOR...), requisito de ISBN, pares o páginas..."
          ariaLabel="Buscar en la guía normativa Minciencias"
        />

        <Alert tone="info" icon={<ShieldCheck className="size-4" aria-hidden="true" />}>
          <AlertTitle className="text-xs sm:text-sm font-semibold">
            Regla transversal de auditoría documental
          </AlertTitle>
          <AlertDescription className="text-xs text-fg-muted leading-relaxed">
            En <strong>Modalidad Interna</strong>, Ediciones Universidad Simón Bolívar actúa como testigo directo del arbitraje y comité editorial. En <strong>Modalidad Externa</strong>, es requisito obligatorio aportar la certificación oficial expedida por la Editorial Externa junto con la filiación institucional verificable.
          </AlertDescription>
        </Alert>
      </MetrikSectionCard>

      <MetrikActiveFilterBar
        visible={isFiltered}
        summary={
          <span>
            Mostrando <strong className="tabular-nums">{filtered.length}</strong> de{' '}
            <strong className="tabular-nums">{BLOCK_SUMMARY.total}</strong> tipologías oficiales
            {blockFilter !== 'todos' ? ` · Bloque: ${blockFilter}` : ''}
            {search.trim().length > 0 ? ` · Búsqueda: "${search.trim()}"` : ''}
          </span>
        }
        onReset={handleResetFilters}
        resetLabel="Restablecer filtros"
      />

      {filtered.length === 0 ? (
        <Card className="w-full max-w-full min-w-0 rounded-xl">
          <CardContent className="py-8 px-4">
            <EmptyState
              icon={<Inbox className="size-6" aria-hidden="true" />}
              title="Sin tipologías coincidentes"
              description="Ningún producto oficial del catálogo Minciencias 2024 coincide con el bloque o término buscado."
              action={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  leftIcon={<RotateCcw className="size-3.5" aria-hidden="true" />}
                  onClick={handleResetFilters}
                >
                  Restablecer búsqueda
                </Button>
              }
            />
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 min-w-0">
          {filtered.map((prod) => {
            const isExpanded = !collapsedCodes[prod.code];

            return (
              <Collapsible
                key={prod.code}
                open={isExpanded}
                onOpenChange={(nextOpen) =>
                  setCollapsedCodes((prev) => ({
                    ...prev,
                    [prod.code]: !nextOpen,
                  }))
                }
                asChild
              >
                <Card className="w-full max-w-full min-w-0 rounded-xl overflow-hidden">
                  <CardHeader className="px-4 pt-4 pb-3 sm:px-5 sm:pt-5 sm:pb-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-3 min-w-0">
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          aria-hidden="true"
                          className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-muted text-primary"
                        >
                          {getProductVectorIcon(prod.code)}
                        </div>

                        <div className="min-w-0 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge
                              tone="neutral"
                              size="sm"
                              className="font-mono tabular-nums"
                            >
                              #{prod.number} · {prod.code}
                            </Badge>
                            <Badge tone={getBlockBadgeTone(prod.block)} size="sm">
                              {prod.block}
                            </Badge>
                            <Badge
                              tone={prod.certificatesCount === 2 ? 'info' : 'success'}
                              size="sm"
                              dot
                              className="tabular-nums"
                            >
                              {prod.certificatesCount === 2
                                ? 'Requiere 2 Certificados (Aval + Créditos)'
                                : 'Requiere 1 Certificado'}
                            </Badge>
                          </div>

                          <CardTitle className="font-display text-base sm:text-lg font-semibold text-fg leading-snug break-words">
                            <span className="tabular-nums">{prod.number}.</span> {prod.title}
                          </CardTitle>
                        </div>
                      </div>

                      <CollapsibleTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-label={
                            isExpanded
                              ? `Contraer requisitos de ${prod.shortTitle}`
                              : `Expandir requisitos de ${prod.shortTitle}`
                          }
                          rightIcon={
                            <ChevronDown
                              aria-hidden="true"
                              className={cn(
                                'size-4 transition-transform duration-base',
                                isExpanded && 'rotate-180',
                              )}
                            />
                          }
                          className="shrink-0 px-2 sm:px-2.5"
                        >
                          <span className="hidden sm:inline text-xs">
                            {isExpanded ? 'Ocultar' : 'Requisitos'}
                          </span>
                        </Button>
                      </CollapsibleTrigger>
                    </div>

                    <CardDescription className="text-xs sm:text-sm text-fg-muted leading-relaxed">
                      {prod.definition}
                    </CardDescription>
                  </CardHeader>

                  <CollapsibleContent>
                    <CardContent className="px-4 pb-4 pt-0 sm:px-5 sm:pb-5">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 min-w-0">
                        {/* Modalidad INTERNA */}
                        <div className="rounded-xl border border-border border-t-2 border-t-primary bg-surface-muted/35 p-3.5 sm:p-4 flex flex-col gap-3 min-w-0">
                          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 pb-2.5 border-b border-border/70 min-w-0">
                            <div className="inline-flex items-center gap-2 min-w-0">
                              <Building2
                                className="size-4 text-primary shrink-0"
                                aria-hidden="true"
                              />
                              <div className="min-w-0">
                                <div className="font-display text-xs sm:text-sm font-semibold text-fg">
                                  Modalidad Interna
                                </div>
                                <div className="text-[11px] text-fg-muted">
                                  Ediciones Universidad Simón Bolívar
                                </div>
                              </div>
                            </div>

                            {onStartProduct ? (
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                rightIcon={
                                  <ArrowRight className="size-3.5" aria-hidden="true" />
                                }
                                onClick={() => onStartProduct(prod.code, 'interno')}
                                className="w-full sm:w-auto shrink-0"
                              >
                                Proyectar Interno
                              </Button>
                            ) : null}
                          </div>

                          <ul className="space-y-2 min-w-0">
                            {prod.internalChecklist.map((item) => (
                              <li
                                key={item.id}
                                className="flex items-start gap-2 text-xs sm:text-[13px] text-fg leading-relaxed min-w-0"
                              >
                                <CheckCircle2
                                  className="size-4 text-success shrink-0 mt-0.5"
                                  aria-hidden="true"
                                />
                                <div className="min-w-0 space-y-1 break-words">
                                  <div>{item.label}</div>
                                  {item.hint ? (
                                    <Badge tone="neutral" size="sm">
                                      {item.hint}
                                    </Badge>
                                  ) : null}
                                </div>
                              </li>
                            ))}
                          </ul>
                        </div>

                        {/* Modalidad EXTERNA */}
                        <div className="rounded-xl border border-border border-t-2 border-t-info bg-surface-muted/35 p-3.5 sm:p-4 flex flex-col gap-3 min-w-0">
                          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 pb-2.5 border-b border-border/70 min-w-0">
                            <div className="inline-flex items-center gap-2 min-w-0">
                              <Globe2
                                className="size-4 text-info shrink-0"
                                aria-hidden="true"
                              />
                              <div className="min-w-0">
                                <div className="font-display text-xs sm:text-sm font-semibold text-fg">
                                  Modalidad Externa
                                </div>
                                <div className="text-[11px] text-fg-muted">
                                  Editorial o Entidad Externa
                                </div>
                              </div>
                            </div>

                            {onStartProduct ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                rightIcon={
                                  <ArrowRight className="size-3.5" aria-hidden="true" />
                                }
                                onClick={() => onStartProduct(prod.code, 'externo')}
                                className="w-full sm:w-auto shrink-0 bg-surface"
                              >
                                Proyectar Externo
                              </Button>
                            ) : null}
                          </div>

                          <ul className="space-y-2 min-w-0">
                            {prod.externalChecklist.map((item) => (
                              <li
                                key={item.id}
                                className="flex items-start gap-2 text-xs sm:text-[13px] text-fg leading-relaxed min-w-0"
                              >
                                <CheckCircle2
                                  className="size-4 text-info shrink-0 mt-0.5"
                                  aria-hidden="true"
                                />
                                <div className="min-w-0 space-y-1 break-words">
                                  <div>{item.label}</div>
                                  {item.hint ? (
                                    <Badge tone="warning" size="sm">
                                      {item.hint}
                                    </Badge>
                                  ) : null}
                                </div>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    </CardContent>
                  </CollapsibleContent>

                  <CardFooter className="border-t border-border bg-surface-muted/30 px-4 py-2.5 sm:px-5 flex flex-wrap items-center justify-between gap-2 text-xs text-fg-muted">
                    <div className="inline-flex items-center gap-1.5 min-w-0">
                      <PenTool
                        className="size-3.5 text-fg-subtle shrink-0"
                        aria-hidden="true"
                      />
                      <span className="break-words">
                        <strong className="font-semibold text-fg">
                          Autoridad firmante:
                        </strong>{' '}
                        {prod.signerLabel}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-fg-subtle tabular-nums">
                      {prod.internalChecklist.length} req. internos ·{' '}
                      {prod.externalChecklist.length} req. externos
                    </span>
                  </CardFooter>
                </Card>
              </Collapsible>
            );
          })}
        </div>
      )}
    </div>
  );
}
