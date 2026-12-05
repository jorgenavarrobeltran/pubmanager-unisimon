'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  Globe,
  GraduationCap,
  Plus,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import {
  MetrikDataTable,
  type ColumnDef,
} from '@/components/ui/metrik-data-table';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Checkbox,
  EmptyState,
  Input,
  Label,
  MetrikActiveFilterBar,
  MetrikChipFilterBar,
  MetrikErrorState,
  MetrikKpiStrip,
  MetrikLoadingState,
  MetrikNativeShareButton,
  MetrikResponsiveSheet,
  MetrikSectionCard,
  MetrikSegmentedBar,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SheetFooter,
  toast,
  type MetrikBadgeTone,
} from '@/components/ui/metrik-patterns';

interface EndogamyAuditItem {
  id: string;
  journalId: string;
  journalName: string;
  journalQuartile: string;
  publindexCategory: string;
  year: number;
  issueLabel: string;
  totalArticles: number;
  unisimonInternalArticles: number;
  nationalExternalArticles: number;
  internationalArticles: number;
  endogamyPct: number;
  externalAuthorshipPct: number;
  internationalAuthorshipPct: number;
  externalReviewersPct: number;
  internationalReviewersPct: number;
  semaphore: 'OPTIMO' | 'ALERTA' | 'CRITICO';
  notes?: string;
}

interface PeerReviewerRow {
  id: string;
  source: string;
  fullName: string;
  email: string | null;
  institution: string;
  country: string;
  highestDegree: string;
  orcid: string | null;
  cvlacUrl: string | null;
  specialtyArea: string;
  scopes: string[];
  isExternalToUnisimon: boolean;
  completedReviews: number;
  avgTurnaroundDays: number;
  status: string;
}

interface PeerBankResponse {
  canEdit: boolean;
  kpis: {
    totalReviewers: number;
    externalCount: number;
    internationalReviewersCount: number;
    phdCount: number;
    journalsOptimalCount: number;
    journalsRiskCount: number;
  };
  scientificJournals: Array<{ id: string; name: string }>;
  reviewers: PeerReviewerRow[];
  audits: EndogamyAuditItem[];
  error?: string;
}

type ReviewerFilter = 'all' | 'external' | 'international' | 'phd' | 'revistas' | 'libros';
type AuditSemaphoreFilter = 'all' | 'OPTIMO' | 'ALERTA' | 'CRITICO';

function resolveSemaphoreMeta(semaphore: EndogamyAuditItem['semaphore']): {
  tone: MetrikBadgeTone;
  label: string;
} {
  if (semaphore === 'OPTIMO') {
    return { tone: 'success', label: 'Óptimo CSAB' };
  }
  if (semaphore === 'ALERTA') {
    return { tone: 'warning', label: 'Límite preventivo' };
  }
  return { tone: 'danger', label: 'Riesgo endogamia' };
}

export default function PeerBankAndEndogamyPanel() {
  const { hasAccess } = useAuth();
  const [data, setData] = useState<PeerBankResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [reviewerFilter, setReviewerFilter] = useState<ReviewerFilter>('all');
  const [auditFilter, setAuditFilter] = useState<AuditSemaphoreFilter>('all');
  const [selectedReviewer, setSelectedReviewer] = useState<PeerReviewerRow | null>(null);

  const [showAddReviewer, setShowAddReviewer] = useState(false);
  const [showAuditSheet, setShowAuditSheet] = useState(false);
  const [saving, setSaving] = useState(false);

  // Add Reviewer form state
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [institution, setInstitution] = useState('');
  const [country, setCountry] = useState('México');
  const [highestDegree, setHighestDegree] = useState('Doctorado (PhD)');
  const [orcid, setOrcid] = useState('');
  const [specialtyArea, setSpecialtyArea] = useState('Ciencias Sociales y Jurídicas');
  const [scopeBoth, setScopeBoth] = useState(true);

  // Upsert Endogamy Audit form state
  const [journalId, setJournalId] = useState('');
  const [issueLabel, setIssueLabel] = useState('Vol. 2026 — Fascículo 2');
  const [internalCount, setInternalCount] = useState(1);
  const [nationalExtCount, setNationalExtCount] = useState(5);
  const [intlCount, setIntlCount] = useState(6);
  const [extRevPct, setExtRevPct] = useState(100);
  const [intlRevPct, setIntlRevPct] = useState(60);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const res = await fetch('/api/peer-bank', { cache: 'no-store' });
      const json = (await res.json().catch(() => null)) as PeerBankResponse | null;
      if (!res.ok || !json || json.error) {
        setErrorMessage(
          json?.error || 'No fue posible consultar el Banco de Pares y Monitor de Endogamia.',
        );
        return;
      }
      setData(json);
      if (json.scientificJournals?.[0]?.id) {
        setJournalId((prev) => prev || json.scientificJournals[0].id);
      }
    } catch {
      setErrorMessage('Error de red consultando el Banco Unificado de Pares.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadData();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadData]);

  const handleSaveReviewer = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/peer-bank', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'add_reviewer',
          fullName,
          email,
          institution,
          country,
          highestDegree,
          orcid,
          specialtyArea,
          scopes: scopeBoth ? ['libros', 'revistas'] : ['revistas'],
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        toast.success('Par evaluador registrado en el Banco Institucional.');
        setFullName('');
        setEmail('');
        setInstitution('');
        setOrcid('');
        setShowAddReviewer(false);
        await loadData();
      } else {
        toast.error(json?.error || 'No se pudo registrar el par evaluador.');
      }
    } catch {
      toast.error('Error de red al guardar el par evaluador.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAudit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/peer-bank', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'upsert_endogamy_audit',
          journalId,
          year: new Date().getFullYear(),
          issueLabel,
          unisimonInternalArticles: internalCount,
          nationalExternalArticles: nationalExtCount,
          internationalArticles: intlCount,
          externalReviewersPct: extRevPct,
          internationalReviewersPct: intlRevPct,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        toast.success('Auditoría de fascículo actualizada correctamente.');
        setShowAuditSheet(false);
        await loadData();
      } else {
        toast.error(json?.error || 'No se pudo guardar la auditoría.');
      }
    } catch {
      toast.error('Error de red al guardar la auditoría.');
    } finally {
      setSaving(false);
    }
  };

  const audits = useMemo(() => data?.audits ?? [], [data]);
  const reviewers = useMemo(() => data?.reviewers ?? [], [data]);

  const auditCounts = useMemo(() => {
    let optimo = 0;
    let alerta = 0;
    let critico = 0;
    for (const a of audits) {
      if (a.semaphore === 'OPTIMO') optimo += 1;
      else if (a.semaphore === 'ALERTA') alerta += 1;
      else critico += 1;
    }
    return { optimo, alerta, critico };
  }, [audits]);

  const visibleAudits = useMemo(
    () =>
      auditFilter === 'all'
        ? audits
        : audits.filter((a) => a.semaphore === auditFilter),
    [audits, auditFilter],
  );

  const reviewerCounts = useMemo(() => {
    let external = 0;
    let international = 0;
    let phd = 0;
    let revistas = 0;
    let libros = 0;

    for (const r of reviewers) {
      if (r.isExternalToUnisimon) external += 1;
      if (r.country && !/^colombia$/i.test(r.country.trim())) international += 1;
      if (/phd|doctor/i.test(r.highestDegree)) phd += 1;
      if (r.scopes?.includes('revistas')) revistas += 1;
      if (r.scopes?.includes('libros')) libros += 1;
    }
    return { external, international, phd, revistas, libros };
  }, [reviewers]);

  const filteredReviewers = useMemo(() => {
    if (reviewerFilter === 'all') return reviewers;
    return reviewers.filter((r) => {
      if (reviewerFilter === 'external') return r.isExternalToUnisimon;
      if (reviewerFilter === 'international') {
        return Boolean(r.country && !/^colombia$/i.test(r.country.trim()));
      }
      if (reviewerFilter === 'phd') return /phd|doctor/i.test(r.highestDegree);
      if (reviewerFilter === 'revistas') return Boolean(r.scopes?.includes('revistas'));
      if (reviewerFilter === 'libros') return Boolean(r.scopes?.includes('libros'));
      return true;
    });
  }, [reviewers, reviewerFilter]);

  const toggleReviewerFilter = useCallback((next: ReviewerFilter) => {
    setReviewerFilter((prev) => (prev === next ? 'all' : next));
  }, []);

  const reviewerColumns = useMemo<ColumnDef<PeerReviewerRow>[]>(
    () => [
      {
        id: 'evaluador',
        header: 'Par evaluador',
        accessorFn: (r) => r.fullName,
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="min-w-0 space-y-0.5 text-right sm:text-left">
              <div className="font-semibold text-fg">{r.fullName}</div>
              {r.email ? (
                <div className="text-xs text-fg-muted break-all">{r.email}</div>
              ) : null}
              {r.orcid ? (
                <div className="font-mono text-[11px] text-fg-subtle">
                  ORCID: {r.orcid}
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'institucion',
        header: 'Institución y país',
        accessorFn: (r) => `${r.institution} ${r.country}`,
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="min-w-0 space-y-0.5 text-right sm:text-left">
              <div className="font-medium text-fg">{r.institution}</div>
              <div className="inline-flex items-center gap-1.5 text-xs text-info">
                <Globe className="size-3.5 shrink-0" aria-hidden="true" />
                <span>{r.country}</span>
                <Badge
                  tone={r.isExternalToUnisimon ? 'success' : 'neutral'}
                  size="sm"
                >
                  {r.isExternalToUnisimon ? 'Externo' : 'Interno'}
                </Badge>
              </div>
            </div>
          );
        },
      },
      {
        id: 'formacion',
        header: 'Nivel y especialidad',
        accessorFn: (r) => `${r.highestDegree} ${r.specialtyArea}`,
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="min-w-0 space-y-0.5 text-right sm:text-left">
              <div className="inline-flex items-center gap-1 font-medium text-fg">
                <GraduationCap
                  className="size-3.5 text-fg-subtle shrink-0"
                  aria-hidden="true"
                />
                <span>{r.highestDegree}</span>
              </div>
              <div className="text-xs text-fg-muted">{r.specialtyArea}</div>
            </div>
          );
        },
      },
      {
        id: 'alcance',
        header: 'Alcance editorial',
        accessorFn: (r) => (r.scopes || []).join(', '),
        cell: ({ row }) => {
          const scopes = row.original.scopes || [];
          return (
            <div className="flex flex-wrap justify-end sm:justify-start gap-1.5">
              {scopes.map((sc) => (
                <Badge
                  key={sc}
                  tone={sc === 'libros' ? 'primary' : 'info'}
                  size="sm"
                >
                  {sc === 'libros' ? (
                    <BookOpen className="size-3" aria-hidden="true" />
                  ) : (
                    <FileText className="size-3" aria-hidden="true" />
                  )}
                  <span>{sc === 'libros' ? 'Libros' : 'Revistas'}</span>
                </Badge>
              ))}
            </div>
          );
        },
      },
      {
        id: 'dictamenes',
        header: 'Dictámenes',
        accessorFn: (r) => r.completedReviews,
        cell: ({ row }) => (
          <div className="text-right font-mono font-bold tabular-nums text-fg">
            {row.original.completedReviews}
          </div>
        ),
      },
      {
        id: 'tiempo_respuesta',
        header: 'Tiempo prom.',
        accessorFn: (r) => r.avgTurnaroundDays,
        cell: ({ row }) => (
          <div className="inline-flex items-center justify-end gap-1 w-full font-mono text-xs tabular-nums text-fg-muted">
            <Clock className="size-3.5 text-fg-subtle shrink-0" aria-hidden="true" />
            <span>{row.original.avgTurnaroundDays} días</span>
          </div>
        ),
      },
      {
        id: 'ficha',
        header: 'Acciones',
        accessorFn: (r) => r.id,
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex justify-end">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              leftIcon={<Eye aria-hidden="true" />}
              onClick={() => setSelectedReviewer(row.original)}
            >
              Detalle
            </Button>
          </div>
        ),
      },
    ],
    [],
  );

  if (loading && !data) {
    return <MetrikLoadingState kpiCount={4} rows={5} />;
  }

  if (errorMessage && !data) {
    return (
      <MetrikErrorState
        title="Banco de Pares y Monitor de Endogamia"
        message={errorMessage}
        onRetry={() => void loadData()}
      />
    );
  }

  if (!data) return null;

  const kpis = data.kpis;
  const simulatedTotal = Math.max(1, internalCount + nationalExtCount + intlCount);
  const simulatedEndogamyPct = (internalCount / simulatedTotal) * 100;

  return (
    <div className="space-y-6 min-w-0">
      {/* ─── SECCIÓN 1: MONITOR SEMAFÓRICO DE ENDOGAMIA POR FASCÍCULO ─── */}
      <MetrikSectionCard
        eyebrow="BLINDAJE CSAB SCOPUS & PUBLINDEX MINCIENCIAS"
        title={
          <span className="inline-flex items-center gap-2">
            <ShieldCheck className="size-4 text-primary shrink-0" aria-hidden="true" />
            <span>
              Monitor Semafórico de Endogamia Editorial y Exogeneidad por Fascículo
            </span>
          </span>
        }
        description="Regla preventiva institucional: autoría interna Unisimón ≤ 15% (máx. tolerancia Publindex 20%), pares externos ≥ 80% y coautoría internacional ≥ 45%."
        actions={
          data.canEdit ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              leftIcon={<Plus aria-hidden="true" />}
              onClick={() => setShowAuditSheet(true)}
            >
              Auditar nuevo fascículo
            </Button>
          ) : undefined
        }
      >
        <div className="space-y-4 min-w-0">
          {audits.length > 0 ? (
            <MetrikChipFilterBar
              ariaLabel="Filtrar fascículos por semáforo de endogamia"
              value={auditFilter}
              onChange={setAuditFilter}
              items={[
                { value: 'all', label: 'Todos los fascículos', count: audits.length },
                {
                  value: 'OPTIMO',
                  label: 'Óptimo CSAB',
                  count: auditCounts.optimo,
                  icon: <CheckCircle2 aria-hidden="true" />,
                },
                {
                  value: 'ALERTA',
                  label: 'Límite preventivo',
                  count: auditCounts.alerta,
                  icon: <AlertTriangle aria-hidden="true" />,
                },
                {
                  value: 'CRITICO',
                  label: 'Riesgo endogamia',
                  count: auditCounts.critico,
                  icon: <AlertTriangle aria-hidden="true" />,
                },
              ]}
            />
          ) : null}

          {visibleAudits.length === 0 ? (
            <EmptyState
              icon={<ShieldCheck aria-hidden="true" />}
              title="Sin auditorías de fascículo en este estado"
              description={
                auditFilter !== 'all'
                  ? 'No hay fascículos que coincidan con el semáforo seleccionado.'
                  : 'Registra la composición de autoría y evaluación externa de cada fascículo.'
              }
              action={
                auditFilter !== 'all' ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setAuditFilter('all')}
                  >
                    Ver todos los fascículos
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {visibleAudits.map((a) => {
                const sem = resolveSemaphoreMeta(a.semaphore);
                return (
                  <Card
                    key={a.id}
                    className="rounded-xl border border-border bg-surface shadow-xs flex flex-col justify-between"
                  >
                    <CardHeader className="px-4 pt-4 pb-2.5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Badge tone={sem.tone} size="sm" dot>
                          {sem.label}
                        </Badge>
                        <Badge tone="neutral" size="sm" className="font-mono">
                          {a.journalQuartile} · Publindex {a.publindexCategory}
                        </Badge>
                      </div>
                      <div className="min-w-0">
                        <CardTitle className="font-display text-base font-semibold text-fg">
                          {a.journalName}
                        </CardTitle>
                        <p className="text-xs text-fg-muted tabular-nums mt-0.5">
                          {a.issueLabel} · {a.totalArticles} artículos publicados
                        </p>
                      </div>
                    </CardHeader>

                    <CardContent className="px-4 pb-4 space-y-3">
                      <div className="grid grid-cols-3 gap-2 rounded-lg bg-surface-muted/60 p-2.5 text-xs tabular-nums">
                        <div className="min-w-0">
                          <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                            Endogamia USB
                          </div>
                          <div className="font-display text-sm font-bold text-fg mt-0.5">
                            {a.endogamyPct}%
                          </div>
                        </div>
                        <div className="min-w-0">
                          <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                            Autoría Intl.
                          </div>
                          <div className="font-display text-sm font-bold text-info mt-0.5">
                            {a.internationalAuthorshipPct}%
                          </div>
                        </div>
                        <div className="min-w-0">
                          <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                            Pares Ext.
                          </div>
                          <div className="font-display text-sm font-bold text-primary mt-0.5">
                            {a.externalReviewersPct}%
                          </div>
                        </div>
                      </div>

                      <MetrikSegmentedBar
                        ariaLabel={`Distribución de artículos de ${a.journalName} (${a.issueLabel})`}
                        segments={[
                          {
                            id: 'intl',
                            label: 'Internacionales',
                            value: a.internationalArticles,
                            tone: 'info',
                            detail: `${a.internationalArticles}`,
                          },
                          {
                            id: 'nat',
                            label: 'Externos Nal.',
                            value: a.nationalExternalArticles,
                            tone: 'primary',
                            detail: `${a.nationalExternalArticles}`,
                          },
                          {
                            id: 'usb',
                            label: 'Internos USB',
                            value: a.unisimonInternalArticles,
                            tone:
                              a.semaphore === 'CRITICO'
                                ? 'danger'
                                : a.semaphore === 'ALERTA'
                                  ? 'warning'
                                  : 'neutral',
                            detail: `${a.unisimonInternalArticles}`,
                          },
                        ]}
                      />
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      </MetrikSectionCard>

      {/* ─── SECCIÓN 2: BANCO UNIFICADO DE PARES EVALUADORES EXTERNOS ─── */}
      <div className="space-y-4 min-w-0">
        <MetrikKpiStrip
          columns={4}
          items={[
            {
              id: 'all',
              label: 'Pares registrados',
              value: kpis.totalReviewers.toLocaleString('es-CO'),
              hint: 'Directorio compartido Libros + 5 Revistas',
              icon: <Users aria-hidden="true" />,
              active: reviewerFilter === 'all',
              onClick: () => setReviewerFilter('all'),
            },
            {
              id: 'external',
              label: 'Externos a Unisimón',
              value: kpis.externalCount.toLocaleString('es-CO'),
              hint: 'Clic para filtrar exogeneidad institucional',
              icon: <ShieldCheck aria-hidden="true" />,
              active: reviewerFilter === 'external',
              onClick: () => toggleReviewerFilter('external'),
            },
            {
              id: 'international',
              label: 'Pares internacionales',
              value: kpis.internationalReviewersCount.toLocaleString('es-CO'),
              hint: 'Adscritos fuera de Colombia',
              icon: <Globe aria-hidden="true" />,
              active: reviewerFilter === 'international',
              onClick: () => toggleReviewerFilter('international'),
            },
            {
              id: 'phd',
              label: 'Con Doctorado (PhD)',
              value: kpis.phdCount.toLocaleString('es-CO'),
              hint: 'Nivel máximo de formación académica',
              icon: <GraduationCap aria-hidden="true" />,
              active: reviewerFilter === 'phd',
              onClick: () => toggleReviewerFilter('phd'),
            },
          ]}
        />

        <MetrikSectionCard
          eyebrow="DIRECTORIO ACADÉMICO COMPARTIDO"
          title="Banco Unificado de Pares Evaluadores Externos (Libros + 5 Revistas OJS)"
          description="Consulta, filtra y gestiona el cuerpo de evaluadores pares ciegos sin truncamientos ni límites de visualización."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              {hasAccess('certificates') ? (
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  leftIcon={<Award aria-hidden="true" />}
                >
                  <Link href="/certificates">Emitir certificado de par</Link>
                </Button>
              ) : null}
              {data.canEdit ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  leftIcon={<Plus aria-hidden="true" />}
                  onClick={() => setShowAddReviewer(true)}
                >
                  Registrar par externo
                </Button>
              ) : null}
            </div>
          }
        >
          <div className="space-y-4 min-w-0">
            <MetrikChipFilterBar
              ariaLabel="Filtros rápidos de pares evaluadores"
              value={reviewerFilter}
              onChange={setReviewerFilter}
              items={[
                { value: 'all', label: 'Todos', count: reviewers.length },
                {
                  value: 'external',
                  label: 'Externos USB',
                  count: reviewerCounts.external,
                },
                {
                  value: 'international',
                  label: 'Internacionales',
                  count: reviewerCounts.international,
                },
                {
                  value: 'phd',
                  label: 'Doctorado (PhD)',
                  count: reviewerCounts.phd,
                },
                {
                  value: 'revistas',
                  label: 'Alcance Revistas',
                  count: reviewerCounts.revistas,
                },
                {
                  value: 'libros',
                  label: 'Alcance Libros',
                  count: reviewerCounts.libros,
                },
              ]}
            />

            <MetrikActiveFilterBar
              visible={reviewerFilter !== 'all'}
              summary={
                <span>
                  Filtro activo en directorio:{' '}
                  <strong className="text-fg">
                    {filteredReviewers.length.toLocaleString('es-CO')}
                  </strong>{' '}
                  de {reviewers.length.toLocaleString('es-CO')} pares evaluadores
                </span>
              }
              onReset={() => setReviewerFilter('all')}
            />

            <MetrikDataTable
              columns={reviewerColumns}
              data={filteredReviewers}
              resetKey={reviewerFilter}
              stackOnMobile
              pageSize={20}
              searchFn={(row, q) =>
                `${row.fullName} ${row.email || ''} ${row.institution} ${row.country} ${row.specialtyArea} ${row.highestDegree} ${row.orcid || ''}`
                  .toLowerCase()
                  .includes(q)
              }
              searchPlaceholder="Buscar por nombre, institución, país, especialidad u ORCID..."
              searchAriaLabel="Buscar par evaluador en el banco institucional"
              emptyTitle="No se encontraron pares evaluadores"
              emptyDescription="Ajusta los criterios de búsqueda o utiliza «Registrar par externo» para nutrir el directorio."
              onClearFilters={
                reviewerFilter !== 'all'
                  ? () => setReviewerFilter('all')
                  : undefined
              }
            />
          </div>
        </MetrikSectionCard>
      </div>

      {/* ─── SHEET 1: AUDITORÍA DE FASCÍCULO (ENDOGAMIA) ─── */}
      <MetrikResponsiveSheet
        open={showAuditSheet}
        onOpenChange={setShowAuditSheet}
        eyebrow="CONTROL PREVENTIVO CSAB & PUBLINDEX"
        title="Auditar fascículo — Endogamia y exogeneidad"
        description="Registra la distribución de artículos y porcentaje de pares externos para calcular el semáforo editorial."
        desktopClassName="sm:max-w-xl"
      >
        <form onSubmit={handleSaveAudit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2 space-y-1.5 min-w-0">
              <Label htmlFor="audit-journal" required>
                Revista científica
              </Label>
              <Select value={journalId} onValueChange={setJournalId}>
                <SelectTrigger id="audit-journal">
                  <SelectValue placeholder="Selecciona revista" />
                </SelectTrigger>
                <SelectContent>
                  {data.scientificJournals.map((j) => (
                    <SelectItem key={j.id} value={j.id}>
                      {j.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="sm:col-span-2 space-y-1.5 min-w-0">
              <Label htmlFor="audit-issue" required>
                Volumen / Fascículo
              </Label>
              <Input
                id="audit-issue"
                value={issueLabel}
                onChange={(e) => setIssueLabel(e.target.value)}
                placeholder="Ej: Vol. 2026 — Fascículo 2"
                required
              />
            </div>

            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="audit-internal">Artículos internos Unisimón</Label>
              <Input
                id="audit-internal"
                type="number"
                min={0}
                value={internalCount}
                onChange={(e) => setInternalCount(Math.max(0, Number(e.target.value)))}
                className="font-mono tabular-nums"
              />
            </div>

            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="audit-nat-ext">Artículos externos nacionales</Label>
              <Input
                id="audit-nat-ext"
                type="number"
                min={0}
                value={nationalExtCount}
                onChange={(e) =>
                  setNationalExtCount(Math.max(0, Number(e.target.value)))
                }
                className="font-mono tabular-nums"
              />
            </div>

            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="audit-intl">Artículos internacionales</Label>
              <Input
                id="audit-intl"
                type="number"
                min={0}
                value={intlCount}
                onChange={(e) => setIntlCount(Math.max(0, Number(e.target.value)))}
                className="font-mono tabular-nums"
              />
            </div>

            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="audit-ext-rev">% Pares evaluadores externos</Label>
              <Input
                id="audit-ext-rev"
                type="number"
                min={0}
                max={100}
                value={extRevPct}
                onChange={(e) =>
                  setExtRevPct(Math.min(100, Math.max(0, Number(e.target.value))))
                }
                className="font-mono tabular-nums"
              />
            </div>

            <div className="sm:col-span-2 space-y-1.5 min-w-0">
              <Label htmlFor="audit-intl-rev">
                % Pares evaluadores internacionales
              </Label>
              <Input
                id="audit-intl-rev"
                type="number"
                min={0}
                max={100}
                value={intlRevPct}
                onChange={(e) =>
                  setIntlRevPct(Math.min(100, Math.max(0, Number(e.target.value))))
                }
                className="font-mono tabular-nums"
              />
            </div>
          </div>

          <Alert
            tone={
              simulatedEndogamyPct > 20
                ? 'danger'
                : simulatedEndogamyPct > 15 || extRevPct < 80
                  ? 'warning'
                  : 'success'
            }
          >
            <AlertTitle className="tabular-nums">
              Endogamia simulada del fascículo: {simulatedEndogamyPct.toFixed(1)}% (
              {internalCount} de {simulatedTotal} artículos)
            </AlertTitle>
            <AlertDescription>
              {simulatedEndogamyPct > 20
                ? 'Supera el umbral máximo de tolerancia Publindex (20%). Ajusta la composición antes del cierre editorial.'
                : simulatedEndogamyPct > 15
                  ? 'En franja preventiva (15%–20%). Cumple Publindex pero requiere vigilancia para CSAB Scopus.'
                  : 'Cumple holgadamente el estándar preventivo institucional (≤ 15% autoría interna).'}
            </AlertDescription>
          </Alert>

          <SheetFooter className="pt-4 border-t border-border">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowAuditSheet(false)}
              disabled={saving}
            >
              Cancelar
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              Guardar auditoría
            </Button>
          </SheetFooter>
        </form>
      </MetrikResponsiveSheet>

      {/* ─── SHEET 2: REGISTRAR PAR EVALUADOR EXTERNO ─── */}
      <MetrikResponsiveSheet
        open={showAddReviewer}
        onOpenChange={setShowAddReviewer}
        eyebrow="BANCO INSTITUCIONAL DE PARES"
        title="Registrar par evaluador externo"
        description="Agrega un académico al directorio compartido para dictámenes doble ciego en libros y revistas."
        desktopClassName="sm:max-w-xl"
      >
        <form onSubmit={handleSaveReviewer} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2 space-y-1.5 min-w-0">
              <Label htmlFor="pr-fullname" required>
                Nombre completo del par
              </Label>
              <Input
                id="pr-fullname"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Ej: Dra. María Fernanda Gómez"
                required
              />
            </div>

            <div className="sm:col-span-2 space-y-1.5 min-w-0">
              <Label htmlFor="pr-institution" required>
                Universidad o institución externa
              </Label>
              <Input
                id="pr-institution"
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
                placeholder="Ej: Universidad Nacional Autónoma de México"
                required
              />
            </div>

            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="pr-country">País de filiación</Label>
              <Input
                id="pr-country"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                placeholder="Ej: México, España, Chile"
              />
            </div>

            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="pr-degree">Máximo nivel de formación</Label>
              <Select value={highestDegree} onValueChange={setHighestDegree}>
                <SelectTrigger id="pr-degree">
                  <SelectValue placeholder="Nivel académico" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Doctorado (PhD)">Doctorado (PhD)</SelectItem>
                  <SelectItem value="Posdoctorado">Posdoctorado</SelectItem>
                  <SelectItem value="Maestría (MSc / MA)">
                    Maestría (MSc / MA)
                  </SelectItem>
                  <SelectItem value="Especialidad Médica">
                    Especialidad Médica
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="pr-email">Correo electrónico</Label>
              <Input
                id="pr-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="investigador@universidad.edu"
              />
            </div>

            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="pr-orcid">Identificador ORCID</Label>
              <Input
                id="pr-orcid"
                value={orcid}
                onChange={(e) => setOrcid(e.target.value)}
                placeholder="0000-0002-1825-0097"
                className="font-mono"
              />
            </div>

            <div className="sm:col-span-2 space-y-1.5 min-w-0">
              <Label htmlFor="pr-specialty">Área temática / Especialidad</Label>
              <Input
                id="pr-specialty"
                value={specialtyArea}
                onChange={(e) => setSpecialtyArea(e.target.value)}
                placeholder="Ej: Ciencias Sociales y Jurídicas"
              />
            </div>

            <div className="sm:col-span-2 flex items-start gap-2.5 rounded-lg border border-border bg-surface-muted/50 p-3">
              <Checkbox
                id="pr-scope-both"
                checked={scopeBoth}
                onCheckedChange={(checked) => setScopeBoth(checked === true)}
              />
              <Label
                htmlFor="pr-scope-both"
                className="text-xs leading-snug text-fg cursor-pointer"
              >
                Habilitar tanto para Libros Resultado de Investigación como para las 5
                Revistas Científicas OJS
              </Label>
            </div>
          </div>

          <SheetFooter className="pt-4 border-t border-border">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowAddReviewer(false)}
              disabled={saving}
            >
              Cancelar
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              Guardar en banco institucional
            </Button>
          </SheetFooter>
        </form>
      </MetrikResponsiveSheet>

      {/* ─── SHEET 3: FICHA EJECUTIVA DEL PAR EVALUADOR ─── */}
      <MetrikResponsiveSheet
        open={Boolean(selectedReviewer)}
        onOpenChange={(open) => {
          if (!open) setSelectedReviewer(null);
        }}
        eyebrow="FICHA DE PAR EVALUADOR"
        title={selectedReviewer?.fullName || 'Detalle del evaluador'}
        description={
          selectedReviewer
            ? `${selectedReviewer.institution} · ${selectedReviewer.country}`
            : undefined
        }
      >
        {selectedReviewer ? (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Badge
                tone={selectedReviewer.isExternalToUnisimon ? 'success' : 'neutral'}
                dot
              >
                {selectedReviewer.isExternalToUnisimon
                  ? 'Externo a Unisimón'
                  : 'Filiación interna'}
              </Badge>
              <Badge tone="info">{selectedReviewer.highestDegree}</Badge>
              {(selectedReviewer.scopes || []).map((sc) => (
                <Badge
                  key={sc}
                  tone={sc === 'libros' ? 'primary' : 'neutral'}
                >
                  {sc === 'libros' ? 'Libros de Investigación' : 'Revistas OJS'}
                </Badge>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-surface-muted/50 p-3.5 text-sm tabular-nums">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                  Dictámenes completados
                </div>
                <div className="font-display text-xl font-bold text-fg mt-0.5">
                  {selectedReviewer.completedReviews}
                </div>
              </div>
              <div>
                <div className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                  Tiempo promedio
                </div>
                <div className="font-display text-xl font-bold text-fg mt-0.5">
                  {selectedReviewer.avgTurnaroundDays} días
                </div>
              </div>
            </div>

            <dl className="space-y-2.5 text-sm">
              <div className="flex flex-col sm:flex-row sm:justify-between gap-1 py-1.5 border-b border-border">
                <dt className="text-fg-muted">Especialidad</dt>
                <dd className="font-medium text-fg sm:text-right">
                  {selectedReviewer.specialtyArea}
                </dd>
              </div>
              <div className="flex flex-col sm:flex-row sm:justify-between gap-1 py-1.5 border-b border-border">
                <dt className="text-fg-muted">Correo electrónico</dt>
                <dd className="font-mono text-xs text-fg sm:text-right break-all">
                  {selectedReviewer.email || 'No registrado'}
                </dd>
              </div>
              <div className="flex flex-col sm:flex-row sm:justify-between gap-1 py-1.5 border-b border-border">
                <dt className="text-fg-muted">ORCID</dt>
                <dd className="font-mono text-xs text-fg sm:text-right">
                  {selectedReviewer.orcid || 'No registrado'}
                </dd>
              </div>
            </dl>

            <SheetFooter className="pt-4 border-t border-border">
              <MetrikNativeShareButton
                title={`Par Evaluador — ${selectedReviewer.fullName}`}
                text={`${selectedReviewer.fullName} (${selectedReviewer.highestDegree}) · ${selectedReviewer.institution}, ${selectedReviewer.country} · Área: ${selectedReviewer.specialtyArea} · Dictámenes: ${selectedReviewer.completedReviews}.`}
                label="Compartir ficha"
              />
              {hasAccess('certificates') ? (
                <Button
                  asChild
                  variant="secondary"
                  size="sm"
                  leftIcon={<Award aria-hidden="true" />}
                >
                  <Link href="/certificates">Emitir certificado</Link>
                </Button>
              ) : null}
            </SheetFooter>
          </div>
        ) : null}
      </MetrikResponsiveSheet>
    </div>
  );
}
