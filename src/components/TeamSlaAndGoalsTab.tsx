'use client';

import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  History,
  Inbox,
  Save,
  ShieldAlert,
  Target,
} from 'lucide-react';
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
  EmptyState,
  Input,
  Label,
  MetrikKpiStrip,
  MetrikSectionCard,
  MetrikSegmentedBar,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  toast,
  type MetrikKpiItem,
} from '@/components/ui/metrik-patterns';

/* ─── Tipos Compartidos del Ecosistema Team 360° ─────────────────────────── */

export interface MemberKpiBreakdownItem {
  key: string;
  label: string;
  weight: number;
  actual: number;
  target: number;
  unit: string;
  achievementPct: number;
  weightedPoints: number;
  helpSource?: string;
  helpTarget?: string;
  helpFormula?: string;
}

export interface TeamMember360 {
  id: string;
  active: boolean;
  canonicalName: string;
  shortName: string;
  positionTitle: string;
  email: string;
  username?: string;
  cedula?: string | null;
  appRole?: string;
  avatarUrl?: string | null;
  phone?: string | null;
  officeExtension?: string | null;
  adheredToPublications?: boolean;
  administrativeUnit?: string | null;
  groupKind: string;
  benchmarkCohort?: string;
  assignedFaculty?: string | null;
  responsibilities?: string[];
  journalInfo?: {
    name: string;
    role?: string;
    scopusQuartile?: string | null;
    publindexCategory?: string | null;
    hIndex?: number;
    articles2026?: number;
    totalOjsArticles?: number;
  } | null;
  mentoring: {
    y2025?: number;
    y2026: number;
    completed: number;
    total?: number;
  };
  compilatio: {
    y2025?: number;
    y2026: number;
    total: number;
    approvedLe20: number;
  };
  translationsDirect: {
    total: number;
    y2025: number;
    y2026: number;
  };
  translationsFaculty: {
    total?: number;
    y2025: number;
    y2026: number;
  };
  apc: {
    total: number;
    y2025: number;
    y2026: number;
    copTotal: number;
  };
  journalOjs?: {
    y2026: number;
    total?: number;
  };
  planner: {
    completed: number;
    total: number;
  };
  workload: {
    operational2026: number;
    comparable2025: number;
    comparable2026: number;
    comparableYoyPct: number | null;
  };
  benchmark: {
    isOperationalCohort: boolean;
    performanceIndex: number;
    diffVsGroupMeanPct: number;
    mentoringVsMeanPct: number;
    compilatioVsMeanPct?: number;
  };
  sla?: {
    compliancePct: number | null;
    avgDays: number | null;
    evaluatedCount: number;
    withinSlaCount?: number;
    overdueOpenCount?: number;
  } | null;
  weightedEvaluation?: {
    profileName: string;
    weightedScore: number;
    tierLabel: string;
    kpiBreakdown: MemberKpiBreakdownItem[];
  } | null;
  historicalBaseline2025?: {
    mentoring_baseline?: number;
    compilatio_baseline?: number;
    certificates_baseline?: number;
  } | null;
}

export interface Faculty360 {
  id: string;
  facultyName: string;
  assignedProfessionalName: string;
  assignedProfessionalEmail: string;
  docentesCount: number;
  docentesWithInvestment: number;
  totalInvestmentCOP: number;
  vsFacultyMeanInvestmentPct: number;
  apc: {
    total: number;
    y2025: number;
    y2026: number;
    yoyPct: number | null;
    scopusPct: number;
    citations: number;
  };
  translations: {
    total: number;
    y2025: number;
    y2026: number;
  };
  mentoringCount: number;
  compilatioCount: number;
  jornadas: {
    certified: number;
    participants: number;
  };
  booksFromDocentes: number;
  username?: string;
  accessCode?: string;
  email?: string;
}

export interface GroupMeans360 {
  operationalTeamSize: number;
  operationalWorkload2026: number;
  mentoring2026: number;
  compilatio2026: number;
}

export interface DepartmentYoY360 {
  mentoring2026: number;
  compilatio2026: number;
  apc2025: number;
  apc2026: number;
  apcCop2025: number;
  translations2025: number;
  translations2026: number;
  ojsArticles2026: number;
  certificates2026: number;
}

export interface SlaPolicy360 {
  service_key: string;
  service_label: string;
  description?: string;
  max_days: number;
  day_counting_mode: string;
  target_compliance_pct: number;
}

export interface SlaServiceStat360 {
  serviceKey: string;
  serviceLabel?: string;
  maxDays?: number;
  unitLabel: string;
  evaluatedCount: number;
  withinSlaCount: number;
  compliancePct: number | null;
  avgDays: number | null;
  overdueOpenCount?: number;
}

export interface SlaOverdueAlert360 {
  serviceLabel: string;
  referenceCode: string;
  title: string;
  requesterName: string;
  assignedStaffName: string;
  elapsedDays: number;
  unitLabel: string;
  maxDays: number;
}

export interface SlaSummary360 {
  compliancePct: number | null;
  withinSlaCount: number;
  evaluatedCount: number;
  overdueOpenCount: number;
  byService?: SlaServiceStat360[];
  overdueAlerts?: SlaOverdueAlert360[];
}

export interface RoleKpi360 {
  key: string;
  label: string;
  weight: number;
  annualTarget: number;
  unit: string;
}

export interface RoleProfile360 {
  profile_key: string;
  profile_name: string;
  applies_to_description: string;
  kpis: RoleKpi360[];
}

export interface DocenteCompact360 {
  id: string;
  name: string;
  docId?: string | null;
  faculty?: string | null;
  totalInvestmentCOP: number;
}

export interface Team360Payload {
  currentYear: number;
  prevYear: number;
  teamMembers: TeamMember360[];
  faculties360: Faculty360[];
  groupMeans: GroupMeans360;
  departmentYoY: DepartmentYoY360;
  slaSummary?: SlaSummary360 | null;
  slaPolicies?: SlaPolicy360[];
  roleProfiles?: RoleProfile360[];
  docentesDirectoryCompact?: DocenteCompact360[];
}

interface SlaDraftEntry {
  max_days: number;
  day_counting_mode: string;
  target_compliance_pct: number;
}

interface BaselineDraftEntry {
  mentoring: number;
  compilatio: number;
  certificates: number;
}

export interface TeamSlaAndGoalsTabProps {
  data: Team360Payload;
  isAdmin: boolean;
  onSaved: (msg: string) => void | Promise<void>;
}

export default function TeamSlaAndGoalsTab({
  data,
  isAdmin,
  onSaved,
}: TeamSlaAndGoalsTabProps) {
  const slaSummary = data.slaSummary ?? null;
  const policies = useMemo(() => data.slaPolicies ?? [], [data]);
  const roleProfiles = useMemo(() => data.roleProfiles ?? [], [data]);
  const baselineMembers = useMemo(() => {
    return (data.teamMembers ?? []).filter(
      (m) =>
        m.active &&
        (m.groupKind === 'equipo_operativo' || m.groupKind === 'liderazgo_publicaciones'),
    );
  }, [data]);

  const [slaEdits, setSlaEdits] = useState<Record<string, SlaDraftEntry>>({});
  const [profileEdits, setProfileEdits] = useState<Record<string, RoleKpi360[]>>({});
  const [baselineEdits, setBaselineEdits] = useState<Record<string, BaselineDraftEntry>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const resolveSlaDraft = (pol: SlaPolicy360): SlaDraftEntry => {
    return (
      slaEdits[pol.service_key] ?? {
        max_days: Number(pol.max_days || 3),
        day_counting_mode: pol.day_counting_mode || 'business_days',
        target_compliance_pct: Number(pol.target_compliance_pct || 90),
      }
    );
  };

  const resolveProfileDraft = (rp: RoleProfile360): RoleKpi360[] => {
    if (profileEdits[rp.profile_key]) {
      return profileEdits[rp.profile_key];
    }
    return Array.isArray(rp.kpis) ? rp.kpis.map((k) => ({ ...k })) : [];
  };

  const resolveBaselineDraft = (m: TeamMember360): BaselineDraftEntry => {
    return (
      baselineEdits[m.id] ?? {
        mentoring: Number(
          m.historicalBaseline2025?.mentoring_baseline ?? m.mentoring?.y2025 ?? 0,
        ),
        compilatio: Number(
          m.historicalBaseline2025?.compilatio_baseline ?? m.compilatio?.y2025 ?? 0,
        ),
        certificates: Number(m.historicalBaseline2025?.certificates_baseline ?? 0),
      }
    );
  };

  const saveSlaPolicy = async (pol: SlaPolicy360) => {
    const d = resolveSlaDraft(pol);
    setBusyKey(pol.service_key);
    try {
      const res = await fetch('/api/team-360', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_sla_policy',
          service_key: pol.service_key,
          max_days: d.max_days,
          day_counting_mode: d.day_counting_mode,
          target_compliance_pct: d.target_compliance_pct,
        }),
      });
      if (res.ok) {
        await onSaved('Política oficial SLA actualizada en PostgreSQL.');
      } else {
        toast.error('No fue posible actualizar la política SLA.');
      }
    } catch {
      toast.error('Error de conexión al guardar la política SLA.');
    } finally {
      setBusyKey(null);
    }
  };

  const saveRoleProfile = async (rp: RoleProfile360) => {
    const kpis = resolveProfileDraft(rp);
    setBusyKey(rp.profile_key);
    try {
      const res = await fetch('/api/team-360', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_role_profile',
          profile_key: rp.profile_key,
          kpis,
        }),
      });
      if (res.ok) {
        await onSaved('Pesos y metas anuales por rol guardados en PostgreSQL.');
      } else {
        toast.error('No fue posible guardar los pesos y metas del rol.');
      }
    } catch {
      toast.error('Error de conexión al guardar las metas del rol.');
    } finally {
      setBusyKey(null);
    }
  };

  const saveBaseline = async (member: TeamMember360) => {
    const b = resolveBaselineDraft(member);
    setBusyKey(member.id);
    try {
      const res = await fetch('/api/team-360', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_historical_baseline',
          staff_id: member.id,
          mentoring_baseline: b.mentoring,
          compilatio_baseline: b.compilatio,
          certificates_baseline: b.certificates,
        }),
      });
      if (res.ok) {
        await onSaved('Línea base histórica 2025 guardada para comparativo interanual.');
      } else {
        toast.error('No fue posible guardar la línea base 2025.');
      }
    } catch {
      toast.error('Error de conexión al guardar la línea base 2025.');
    } finally {
      setBusyKey(null);
    }
  };

  const slaKpiItems = useMemo<MetrikKpiItem[]>(() => {
    if (!slaSummary) return [];
    const pct = slaSummary.compliancePct ?? 100;
    const outOfSla = Math.max(0, (slaSummary.evaluatedCount || 0) - (slaSummary.withinSlaCount || 0));
    const overdue = slaSummary.overdueOpenCount || 0;

    return [
      {
        id: 'sla-global',
        label: 'Cumplimiento Global SLA',
        value: `${pct}%`,
        hint: `${slaSummary.withinSlaCount} de ${slaSummary.evaluatedCount} trámites en plazo`,
        badge: {
          text: pct >= 90 ? 'En meta' : pct >= 75 ? 'Seguimiento' : 'Crítico',
          tone: pct >= 90 ? 'success' : pct >= 75 ? 'warning' : 'danger',
        },
        icon: <CheckCircle2 aria-hidden="true" />,
      },
      {
        id: 'sla-evaluados',
        label: 'Casos Evaluados Vigencia',
        value: slaSummary.evaluatedCount,
        hint: `${outOfSla} casos cerrados fuera del tope`,
        icon: <Clock aria-hidden="true" />,
      },
      {
        id: 'sla-vencidos',
        label: 'Alertas Abiertas Vencidas',
        value: overdue,
        hint: overdue > 0 ? 'Solicitudes activas que superan el tope' : 'Cero solicitudes abiertas en mora',
        badge: {
          text: overdue > 0 ? 'Atención' : 'Al día',
          tone: overdue > 0 ? 'danger' : 'success',
        },
        icon: <ShieldAlert aria-hidden="true" />,
      },
    ];
  }, [slaSummary]);

  const slaSegments = useMemo(() => {
    if (!slaSummary || slaSummary.evaluatedCount <= 0) return [];
    const within = Math.max(0, slaSummary.withinSlaCount || 0);
    const outside = Math.max(0, (slaSummary.evaluatedCount || 0) - within);
    return [
      {
        id: 'within-sla',
        label: 'Dentro de SLA oficial',
        value: within,
        tone: 'success' as const,
        detail: `${within} casos`,
      },
      {
        id: 'outside-sla',
        label: 'Fuera de SLA oficial',
        value: outside,
        tone: 'warning' as const,
        detail: `${outside} casos`,
      },
    ];
  }, [slaSummary]);

  const overdueAlerts = slaSummary?.overdueAlerts ?? [];

  return (
    <div className="w-full min-w-0 space-y-4 sm:space-y-6">
      {/* ─── 1. TABLERO INSTITUCIONAL DE TIEMPOS DE RESPUESTA (SLA) ────────── */}
      <MetrikSectionCard
        eyebrow="NIVELES DE SERVICIO OFICIALES"
        title="1. Tablero Institucional de Tiempos de Respuesta (SLA Oficiales)"
        description="Cálculo automático excluyendo fines de semana y festivos oficiales de Colombia en trámites configurados en días hábiles."
        contentClassName="space-y-4"
      >
        {slaKpiItems.length > 0 ? (
          <MetrikKpiStrip items={slaKpiItems} columns={3} />
        ) : null}

        {slaSegments.length > 0 ? (
          <div className="rounded-lg border border-border bg-bg/60 px-3.5 py-3">
            <MetrikSegmentedBar
              segments={slaSegments}
              ariaLabel="Proporción de trámites dentro y fuera del SLA oficial"
            />
          </div>
        ) : null}

        {policies.length === 0 ? (
          <EmptyState
            icon={<Inbox aria-hidden="true" />}
            title="Sin políticas SLA registradas"
            description="No se encontraron reglas SLA activas en la configuración institucional."
          />
        ) : (
          <Table stackable>
            <TableHeader>
              <TableRow>
                <TableHead>Servicio Editorial</TableHead>
                <TableHead className="sm:text-center">Tope Máximo SLA</TableHead>
                <TableHead className="sm:text-center">Modalidad Conteo</TableHead>
                <TableHead className="sm:text-right">Casos Evaluados</TableHead>
                <TableHead className="sm:text-right">Promedio Real</TableHead>
                <TableHead className="sm:text-center">Cumplimiento</TableHead>
                {isAdmin ? <TableHead className="sm:text-right">Guardar Regla</TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {policies.map((pol) => {
                const stat = slaSummary?.byService?.find(
                  (s) => s.serviceKey === pol.service_key,
                );
                const draft = resolveSlaDraft(pol);
                const pct = stat?.compliancePct ?? null;
                const maxDaysInputId = `sla-max-days-${pol.service_key}`;
                const modeSelectId = `sla-mode-${pol.service_key}`;

                return (
                  <TableRow key={pol.service_key}>
                    <TableCell label="Servicio Editorial" data-stack-full="true">
                      <div className="space-y-0.5 text-left">
                        <div className="font-semibold text-fg">{pol.service_label}</div>
                        {pol.description ? (
                          <div className="text-xs text-fg-muted">{pol.description}</div>
                        ) : null}
                        <div className="font-mono text-[11px] text-fg-subtle tabular-nums">
                          Meta institucional: ≥ {draft.target_compliance_pct}%
                        </div>
                      </div>
                    </TableCell>

                    <TableCell
                      label="Tope Máximo SLA"
                      data-stack-full={isAdmin ? 'true' : undefined}
                      className="sm:text-center tabular-nums"
                    >
                      {isAdmin ? (
                        <div className="w-full flex sm:justify-center">
                          <Label htmlFor={maxDaysInputId} className="sr-only">
                            {`Tope máximo SLA en días para ${pol.service_label}`}
                          </Label>
                          <Input
                            id={maxDaysInputId}
                            type="number"
                            size="sm"
                            min={1}
                            max={45}
                            value={draft.max_days}
                            onChange={(e) =>
                              setSlaEdits((prev) => ({
                                ...prev,
                                [pol.service_key]: {
                                  ...draft,
                                  max_days: Math.max(1, Number(e.target.value) || 1),
                                },
                              }))
                            }
                            className="w-full sm:w-20 text-left sm:text-center font-semibold tabular-nums"
                          />
                        </div>
                      ) : (
                        <span className="font-semibold text-fg tabular-nums">
                          ≤ {pol.max_days}
                        </span>
                      )}
                    </TableCell>

                    <TableCell
                      label="Modalidad Conteo"
                      data-stack-full={isAdmin ? 'true' : undefined}
                      className="sm:text-center"
                    >
                      {isAdmin ? (
                        <div className="w-full flex sm:justify-center">
                          <Label htmlFor={modeSelectId} className="sr-only">
                            {`Modalidad de conteo de días para ${pol.service_label}`}
                          </Label>
                          <Select
                            value={draft.day_counting_mode}
                            onValueChange={(val) =>
                              setSlaEdits((prev) => ({
                                ...prev,
                                [pol.service_key]: {
                                  ...draft,
                                  day_counting_mode: val,
                                },
                              }))
                            }
                          >
                            <SelectTrigger
                              id={modeSelectId}
                              aria-label={`Modalidad de conteo de días para ${pol.service_label}`}
                              className="w-full sm:w-44 bg-surface"
                            >
                              <SelectValue placeholder="Seleccionar modalidad" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="business_days">Días hábiles</SelectItem>
                              <SelectItem value="calendar_days">Días calendario</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      ) : (
                        <Badge tone="neutral" size="sm">
                          {pol.day_counting_mode === 'calendar_days'
                            ? 'Días calendario'
                            : 'Días hábiles'}
                        </Badge>
                      )}
                    </TableCell>

                    <TableCell
                      label="Casos Evaluados"
                      className="sm:text-right font-semibold tabular-nums"
                    >
                      {stat?.evaluatedCount ?? 0}
                    </TableCell>

                    <TableCell
                      label="Promedio Real"
                      className="sm:text-right font-semibold text-fg tabular-nums"
                    >
                      {stat?.avgDays != null ? `${stat.avgDays} ${stat.unitLabel}` : '—'}
                    </TableCell>

                    <TableCell label="Cumplimiento" className="sm:text-center tabular-nums">
                      {pct != null && stat ? (
                        <Badge
                          tone={pct >= 90 ? 'success' : pct >= 75 ? 'warning' : 'danger'}
                          size="sm"
                          className="tabular-nums"
                        >
                          {`${pct}% (${stat.withinSlaCount}/${stat.evaluatedCount})`}
                        </Badge>
                      ) : (
                        <span className="text-xs text-fg-subtle">Sin trámites</span>
                      )}
                    </TableCell>

                    {isAdmin ? (
                      <TableCell
                        label="Guardar Regla"
                        data-stack-full="true"
                        className="sm:text-right"
                      >
                        <div className="w-full flex sm:justify-end">
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            loading={busyKey === pol.service_key}
                            leftIcon={<Save aria-hidden="true" />}
                            onClick={() => void saveSlaPolicy(pol)}
                            className="w-full sm:w-auto"
                          >
                            Guardar
                          </Button>
                        </div>
                      </TableCell>
                    ) : null}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}

        {overdueAlerts.length > 0 ? (
          <Alert tone="danger" icon={<AlertTriangle aria-hidden="true" />}>
            <AlertTitle className="tabular-nums">
              {`Solicitudes abiertas que superan el SLA máximo (${overdueAlerts.length})`}
            </AlertTitle>
            <AlertDescription>
              <div className="mt-2 space-y-2">
                {overdueAlerts.slice(0, 10).map((al, idx) => (
                  <div
                    key={`${al.referenceCode}-${idx}`}
                    className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 rounded-lg border border-border bg-surface px-3 py-2 text-xs text-fg"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone="danger" size="sm">
                          {al.serviceLabel}
                        </Badge>
                        <code className="font-mono text-[11px] text-fg-muted">
                          {al.referenceCode}
                        </code>
                      </div>
                      <div className="font-medium text-fg break-words">
                        {al.title}{' '}
                        <span className="text-fg-muted">({al.requesterName})</span>
                      </div>
                    </div>
                    <div className="shrink-0 text-xs tabular-nums sm:text-right">
                      <span className="text-fg-muted">Responsable: </span>
                      <strong className="font-semibold text-fg">
                        {al.assignedStaffName}
                      </strong>
                      <span className="mx-1.5 text-fg-subtle">·</span>
                      <strong className="font-semibold text-danger">
                        {`${al.elapsedDays} ${al.unitLabel}`}
                      </strong>{' '}
                      <span className="text-fg-subtle">{`(Tope: ≤${al.maxDays})`}</span>
                    </div>
                  </div>
                ))}
              </div>
            </AlertDescription>
          </Alert>
        ) : null}
      </MetrikSectionCard>

      {/* ─── 2. MATRIZ DE PESOS Y METAS ANUALES POR ROL OPERATIVO ──────────── */}
      <MetrikSectionCard
        eyebrow="PONDERACIÓN POR MISIÓN (BASE 100)"
        title="2. Matriz de Pesos y Metas Anuales Diferenciadas por Rol Operativo"
        description="Cada rol se evalúa según su misión real dentro del Departamento de Publicaciones, evitando penalizar perfiles especializados con indicadores ajenos a su función."
      >
        {roleProfiles.length === 0 ? (
          <EmptyState
            icon={<Target aria-hidden="true" />}
            title="Sin perfiles de rol configurados"
            description="No se encontraron perfiles ponderados por rol en la base de datos."
          />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
            {roleProfiles.map((rp) => {
              const kpis = resolveProfileDraft(rp);
              const weightSum = kpis.reduce(
                (sum, item) => sum + Number(item.weight || 0),
                0,
              );

              return (
                <Card
                  key={rp.profile_key}
                  className="w-full min-w-0 rounded-xl border border-border bg-bg/50 flex flex-col justify-between"
                >
                  <div>
                    <CardHeader className="px-4 pt-4 pb-3 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                      <div className="min-w-0 space-y-0.5">
                        <CardTitle className="font-display text-base font-semibold text-fg">
                          {rp.profile_name}
                        </CardTitle>
                        <CardDescription className="text-xs font-medium text-primary">
                          {rp.applies_to_description}
                        </CardDescription>
                      </div>
                      <Badge
                        tone={weightSum === 100 ? 'success' : 'warning'}
                        size="sm"
                        className="shrink-0 tabular-nums"
                      >
                        {`Suma pesos: ${weightSum}%`}
                      </Badge>
                    </CardHeader>

                    <CardContent className="px-4 pb-4">
                      <Table stackable>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Indicador / Dimensión</TableHead>
                            <TableHead className="sm:text-center">Peso (%)</TableHead>
                            <TableHead className="sm:text-center">
                              {`Meta ${data.currentYear}`}
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {kpis.map((k, idx) => {
                            const weightId = `role-weight-${rp.profile_key}-${k.key}`;
                            const targetId = `role-target-${rp.profile_key}-${k.key}`;

                            return (
                              <TableRow key={k.key}>
                                <TableCell
                                  label="Indicador"
                                  data-stack-full="true"
                                  className="font-medium text-fg"
                                >
                                  {k.label}
                                </TableCell>

                                <TableCell
                                  label="Peso (%)"
                                  data-stack-full={isAdmin ? 'true' : undefined}
                                  className="sm:text-center tabular-nums"
                                >
                                  {isAdmin ? (
                                    <div className="w-full flex sm:justify-center">
                                      <Label htmlFor={weightId} className="sr-only">
                                        {`Peso porcentual de ${k.label} en ${rp.profile_name}`}
                                      </Label>
                                      <Input
                                        id={weightId}
                                        type="number"
                                        size="sm"
                                        min={0}
                                        max={100}
                                        value={k.weight}
                                        onChange={(e) => {
                                          const next = kpis.map((item, i) =>
                                            i === idx
                                              ? {
                                                  ...item,
                                                  weight: Math.max(
                                                    0,
                                                    Math.min(100, Number(e.target.value) || 0),
                                                  ),
                                                }
                                              : item,
                                          );
                                          setProfileEdits((prev) => ({
                                            ...prev,
                                            [rp.profile_key]: next,
                                          }));
                                        }}
                                        className="w-full sm:w-20 text-left sm:text-center font-semibold tabular-nums"
                                      />
                                    </div>
                                  ) : (
                                    <span className="font-semibold text-fg tabular-nums">
                                      {k.weight}%
                                    </span>
                                  )}
                                </TableCell>

                                <TableCell
                                  label={`Meta ${data.currentYear}`}
                                  data-stack-full={isAdmin ? 'true' : undefined}
                                  className="sm:text-center tabular-nums"
                                >
                                  {isAdmin ? (
                                    <div className="w-full flex items-center sm:justify-center gap-1.5">
                                      <Label htmlFor={targetId} className="sr-only">
                                        {`Meta anual de ${k.label} en ${rp.profile_name}`}
                                      </Label>
                                      <Input
                                        id={targetId}
                                        type="number"
                                        size="sm"
                                        min={1}
                                        value={k.annualTarget}
                                        onChange={(e) => {
                                          const next = kpis.map((item, i) =>
                                            i === idx
                                              ? {
                                                  ...item,
                                                  annualTarget: Math.max(
                                                    1,
                                                    Number(e.target.value) || 1,
                                                  ),
                                                }
                                              : item,
                                          );
                                          setProfileEdits((prev) => ({
                                            ...prev,
                                            [rp.profile_key]: next,
                                          }));
                                        }}
                                        className="w-full sm:w-24 text-left sm:text-center font-semibold tabular-nums"
                                      />
                                      <span className="text-xs text-fg-muted shrink-0">
                                        {k.unit}
                                      </span>
                                    </div>
                                  ) : (
                                    <span className="tabular-nums text-fg">
                                      {`${k.annualTarget} ${k.unit}`}
                                    </span>
                                  )}
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </CardContent>
                  </div>

                  {isAdmin ? (
                    <CardFooter className="px-4 pb-4 pt-0 flex justify-end">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        loading={busyKey === rp.profile_key}
                        leftIcon={<Save aria-hidden="true" />}
                        onClick={() => void saveRoleProfile(rp)}
                        className="w-full sm:w-auto"
                      >
                        Guardar Metas de Rol
                      </Button>
                    </CardFooter>
                  ) : null}
                </Card>
              );
            })}
          </div>
        )}
      </MetrikSectionCard>

      {/* ─── 3. LÍNEA BASE HISTÓRICA 2025 COMPLEMENTARIA (SOLO ADMIN) ──────── */}
      {isAdmin ? (
        <MetrikSectionCard
          eyebrow="SERIE INTERANUAL COMPLEMENTARIA"
          title={`3. Registro de Línea Base ${data.prevYear} Complementaria (Mentorías, Compilatio y Certificados)`}
          description={`APC y Traducciones ENAGO cuentan con serie histórica completa en PostgreSQL. Registra aquí los consolidados manuales ${data.prevYear} de Mentorías, Similitud o Certificados por profesional para simetría interanual exacta ${data.currentYear} vs. ${data.prevYear}.`}
        >
          {baselineMembers.length === 0 ? (
            <EmptyState
              icon={<History aria-hidden="true" />}
              title="Sin integrantes operativos activos"
              description="No hay integrantes activos disponibles para registrar línea base histórica."
            />
          ) : (
            <Table stackable>
              <TableHeader>
                <TableRow>
                  <TableHead>Integrante del Equipo</TableHead>
                  <TableHead className="sm:text-center">
                    {`Mentorías ${data.prevYear}`}
                  </TableHead>
                  <TableHead className="sm:text-center">
                    {`Compilatio ${data.prevYear}`}
                  </TableHead>
                  <TableHead className="sm:text-center">
                    {`Certificados ${data.prevYear}`}
                  </TableHead>
                  <TableHead className="sm:text-right">Acción</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {baselineMembers.map((m) => {
                  const b = resolveBaselineDraft(m);
                  const mentId = `base-ment-${m.id}`;
                  const compId = `base-comp-${m.id}`;
                  const certId = `base-cert-${m.id}`;

                  return (
                    <TableRow key={m.id}>
                      <TableCell label="Integrante del Equipo" data-stack-full="true">
                        <div className="space-y-0.5 text-left">
                          <div className="font-semibold text-fg">{m.canonicalName}</div>
                          <div className="text-xs text-fg-muted">{m.positionTitle}</div>
                        </div>
                      </TableCell>

                      <TableCell
                        label={`Mentorías ${data.prevYear}`}
                        data-stack-full="true"
                        className="sm:text-center tabular-nums"
                      >
                        <div className="w-full flex sm:justify-center">
                          <Label htmlFor={mentId} className="sr-only">
                            {`Mentorías ${data.prevYear} de ${m.canonicalName}`}
                          </Label>
                          <Input
                            id={mentId}
                            type="number"
                            size="sm"
                            min={0}
                            value={b.mentoring}
                            onChange={(e) =>
                              setBaselineEdits((prev) => ({
                                ...prev,
                                [m.id]: {
                                  ...b,
                                  mentoring: Math.max(0, Number(e.target.value) || 0),
                                },
                              }))
                            }
                            className="w-full sm:w-24 text-left sm:text-center tabular-nums"
                          />
                        </div>
                      </TableCell>

                      <TableCell
                        label={`Compilatio ${data.prevYear}`}
                        data-stack-full="true"
                        className="sm:text-center tabular-nums"
                      >
                        <div className="w-full flex sm:justify-center">
                          <Label htmlFor={compId} className="sr-only">
                            {`Revisiones Compilatio ${data.prevYear} de ${m.canonicalName}`}
                          </Label>
                          <Input
                            id={compId}
                            type="number"
                            size="sm"
                            min={0}
                            value={b.compilatio}
                            onChange={(e) =>
                              setBaselineEdits((prev) => ({
                                ...prev,
                                [m.id]: {
                                  ...b,
                                  compilatio: Math.max(0, Number(e.target.value) || 0),
                                },
                              }))
                            }
                            className="w-full sm:w-24 text-left sm:text-center tabular-nums"
                          />
                        </div>
                      </TableCell>

                      <TableCell
                        label={`Certificados ${data.prevYear}`}
                        data-stack-full="true"
                        className="sm:text-center tabular-nums"
                      >
                        <div className="w-full flex sm:justify-center">
                          <Label htmlFor={certId} className="sr-only">
                            {`Certificados ${data.prevYear} de ${m.canonicalName}`}
                          </Label>
                          <Input
                            id={certId}
                            type="number"
                            size="sm"
                            min={0}
                            value={b.certificates}
                            onChange={(e) =>
                              setBaselineEdits((prev) => ({
                                ...prev,
                                [m.id]: {
                                  ...b,
                                  certificates: Math.max(0, Number(e.target.value) || 0),
                                },
                              }))
                            }
                            className="w-full sm:w-24 text-left sm:text-center tabular-nums"
                          />
                        </div>
                      </TableCell>

                      <TableCell
                        label="Acción"
                        data-stack-full="true"
                        className="sm:text-right"
                      >
                        <div className="w-full flex sm:justify-end">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            loading={busyKey === m.id}
                            leftIcon={<Save aria-hidden="true" />}
                            onClick={() => void saveBaseline(m)}
                            className="w-full sm:w-auto"
                          >
                            {`Guardar ${data.prevYear}`}
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </MetrikSectionCard>
      ) : null}
    </div>
  );
}
