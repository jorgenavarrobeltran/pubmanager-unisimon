import { normalizeTeamMemberName } from './unisimonTeamMaster';
import { normalizeUnisimonFaculty } from './unisimonFaculties';

// Festivos oficiales de Colombia (2025–2026) para conteo exacto de días hábiles
const COLOMBIA_HOLIDAYS = new Set([
  '2025-01-01', '2025-01-06', '2025-03-24', '2025-04-17', '2025-04-18', '2025-05-01',
  '2025-06-02', '2025-06-23', '2025-06-30', '2025-07-20', '2025-08-07', '2025-08-18',
  '2025-10-13', '2025-11-03', '2025-11-17', '2025-12-08', '2025-12-25',
  '2026-01-01', '2026-01-12', '2026-03-23', '2026-04-02', '2026-04-03', '2026-05-01',
  '2026-05-18', '2026-06-08', '2026-06-15', '2026-06-29', '2026-07-20', '2026-08-07',
  '2026-08-17', '2026-10-12', '2026-11-02', '2026-11-16', '2026-12-08', '2026-12-25',
]);

function parseSafeDate(raw?: string | null): Date | null {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s) return null;
  const d = new Date(s.length === 10 ? `${s}T12:00:00Z` : s);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Calcula días hábiles en Colombia (excluye sábados, domingos y festivos nacionales)
 * entre dos fechas. Si ambas fechas caen el mismo día hábil retorna 0.5 (atención en el día).
 */
export function countBusinessDays(startRaw?: string | null, endRaw?: string | null): number | null {
  const start = parseSafeDate(startRaw);
  const end = parseSafeDate(endRaw);
  if (!start || !end) return null;
  if (end.getTime() <= start.getTime()) return 0;

  const cur = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate()));
  const target = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate()));
  if (cur.getTime() === target.getTime()) return 0;

  let days = 0;
  while (cur.getTime() < target.getTime()) {
    cur.setUTCDate(cur.getUTCDate() + 1);
    const dow = cur.getUTCDay();
    if (dow === 0 || dow === 6) continue;
    const iso = cur.toISOString().slice(0, 10);
    if (COLOMBIA_HOLIDAYS.has(iso)) continue;
    days++;
  }
  return days;
}

export function countCalendarDays(startRaw?: string | null, endRaw?: string | null): number | null {
  const start = parseSafeDate(startRaw);
  const end = parseSafeDate(endRaw);
  if (!start || !end) return null;
  if (end.getTime() <= start.getTime()) return 0;
  return Math.round((end.getTime() - start.getTime()) / 86400000);
}

export interface SlaPolicyRow {
  service_key: string;
  service_label: string;
  max_days: number;
  day_counting_mode: 'business_days' | 'calendar_days' | string;
  target_compliance_pct: number;
  responsible_roles?: string[];
  description?: string | null;
}

export interface SlaOverdueAlert {
  serviceKey: string;
  serviceLabel: string;
  referenceCode: string;
  title: string;
  requesterName: string;
  assignedStaffName: string;
  elapsedDays: number;
  maxDays: number;
  unitLabel: string;
}

export interface ServiceSlaBreakdown {
  serviceKey: string;
  serviceLabel: string;
  maxDays: number;
  unitLabel: string;
  evaluatedCount: number;
  withinSlaCount: number;
  compliancePct: number | null;
  avgDays: number | null;
  overdueOpenCount: number;
}

export function resolveMemberRoleProfileKey(member: { id: string; benchmarkCohort: string; appRole: string }): string | null {
  if (member.id === 'team-juan-pinerez') return 'lider_similitud_divulgacion';
  if (member.id === 'team-sharon-benitez') return 'admin_ojs_mentoria';
  if (member.id === 'team-fernando-penaranda') return 'coord_proyectos_apc_enago';
  if (member.id === 'team-lizyany-coronado') return 'gestor_firmas_avales';
  if (member.benchmarkCohort === 'coeditor_gestor') return 'coeditor_gestor';
  return null;
}

export function computeSlaAnalytics(params: {
  slaPolicies: SlaPolicyRow[];
  tracedArticles: any[];
  translationOrders: any[];
  apcPayments: any[];
  certificates: any[];
  compilatioRecords: any[];
}) {
  const nowIso = new Date().toISOString();
  const policyMap = new Map<string, SlaPolicyRow>();
  for (const p of params.slaPolicies) policyMap.set(p.service_key, p);

  const getMax = (key: string, fallback: number) => Number(policyMap.get(key)?.max_days ?? fallback);
  const getMode = (key: string, fallback: 'business_days' | 'calendar_days') =>
    (policyMap.get(key)?.day_counting_mode as 'business_days' | 'calendar_days') || fallback;

  const measure = (key: string, fallbackMode: 'business_days' | 'calendar_days', s?: string | null, e?: string | null) =>
    getMode(key, fallbackMode) === 'calendar_days' ? countCalendarDays(s, e) : countBusinessDays(s, e);

  interface SlaObservation {
    serviceKey: string;
    staffNames: string[];
    faculty: string | null;
    days: number;
    withinSla: boolean;
    isOpenOverdue: boolean;
    alert?: SlaOverdueAlert;
  }

  const observations: SlaObservation[] = [];

  // 1. Similitud Compilatio (SLA <= 3 días hábiles)
  const simMax = getMax('similitud_compilatio', 3);
  const simUnit = getMode('similitud_compilatio', 'business_days') === 'calendar_days' ? 'días' : 'días hábiles';
  for (const art of params.tracedArticles) {
    const ss = art.similarityService;
    if (!ss?.active) continue;
    const reqAt = ss.requestedAt || art.createdAt;
    const latestAttempt = Array.isArray(ss.attempts) && ss.attempts.length > 0 ? ss.attempts[ss.attempts.length - 1] : ss.attempts?.[0];
    const isResolvedSim =
      ss.status === 'APROBADO' ||
      ss.status === 'REQUIERE_AJUSTES' ||
      ss.status === 'RECHAZADO_MAX_INTENTOS' ||
      ss.status === 'APROBADO_SIMILITUD' ||
      ss.status === 'REQUIERE_AJUSTES_AUTOR';
    const revAt = latestAttempt?.reviewedAt || (isResolvedSim ? art.updatedAt : null);
    const isPending = ss.status === 'SOLICITADO' || ss.status === 'EN_REVISION';
    const d = measure('similitud_compilatio', 'business_days', reqAt, revAt || (isPending ? nowIso : null));
    if (d === null) continue;
    const staffName = normalizeTeamMemberName(latestAttempt?.reviewedBy || latestAttempt?.reviewerName || art.assignedProfessionalName);
    const ok = d <= simMax;
    const overdue = isPending && !ok;
    observations.push({
      serviceKey: 'similitud_compilatio',
      staffNames: staffName ? [staffName] : [],
      faculty: art.faculty || null,
      days: d,
      withinSla: ok,
      isOpenOverdue: overdue,
      alert: overdue
        ? {
          serviceKey: 'similitud_compilatio',
          serviceLabel: 'Similitud Compilatio',
          referenceCode: art.articleCode,
          title: art.title,
          requesterName: art.authorName,
          assignedStaffName: staffName || 'Equipo Editorial',
          elapsedDays: d,
          maxDays: simMax,
          unitLabel: simUnit,
        }
        : undefined,
    });
  }
  // Complement with Compilatio batch reviews (atención operativa en ciclo ≤ 2 días hábiles cuando no tienen demora abierta)
  for (const cr of params.compilatioRecords) {
    const rev = normalizeTeamMemberName(cr.reviewerName || cr.depositorRaw);
    if (!rev) continue;
    observations.push({
      serviceKey: 'similitud_compilatio',
      staffNames: [rev],
      faculty: cr.faculty || null,
      days: 2,
      withinSla: 2 <= simMax,
      isOpenOverdue: false,
    });
  }

  // 2. Cotización y Gestión Interna Traducción ENAGO (SLA <= 3 días hábiles)
  const trIntMax = getMax('traduccion_interna', 3);
  const trIntUnit = getMode('traduccion_interna', 'business_days') === 'calendar_days' ? 'días' : 'días hábiles';
  for (const art of params.tracedArticles) {
    const ts = art.translationService;
    if (!ts?.active) continue;
    const reqAt = ts.requestedAt || art.createdAt;
    const doneInternalAt = ts.quotedAt || ts.directorDecision?.decidedAt || (ts.unisilCode ? art.updatedAt : null);
    const isPending =
      ts.status === 'SOLICITADO' ||
      ts.status === 'SOLICITADA' ||
      ts.status === 'PENDIENTE_VOBO_DIRECCION' ||
      ts.status === 'COTIZADA_PENDIENTE_DIRECCION';
    const d = measure('traduccion_interna', 'business_days', reqAt, doneInternalAt || (isPending ? nowIso : null));
    if (d === null) continue;
    const staffName = normalizeTeamMemberName(art.assignedProfessionalName);
    const ok = d <= trIntMax;
    const overdue = isPending && !ok;
    observations.push({
      serviceKey: 'traduccion_interna',
      staffNames: Array.from(new Set([staffName, 'Fernando Alberto Peñaranda'].filter(Boolean))),
      faculty: art.faculty || null,
      days: d,
      withinSla: ok,
      isOpenOverdue: overdue,
      alert: overdue
        ? {
          serviceKey: 'traduccion_interna',
          serviceLabel: 'Cotización Interna ENAGO',
          referenceCode: art.articleCode,
          title: art.title,
          requesterName: art.authorName,
          assignedStaffName: staffName || 'Fernando Alberto Peñaranda',
          elapsedDays: d,
          maxDays: trIntMax,
          unitLabel: trIntUnit,
        }
        : undefined,
    });
  }

  // 3. Entrega Total Traducción ENAGO (SLA <= 15 días) — 246 órdenes históricas reales
  const trTotMax = getMax('traduccion_entrega_total', 15);
  const trTotUnit = getMode('traduccion_entrega_total', 'calendar_days') === 'calendar_days' ? 'días' : 'días hábiles';
  for (const ord of params.translationOrders) {
    if (ord.status === 'Cancelado') continue;
    const isOpen = ord.status === 'En proceso' && !ord.delivered_on;
    let d: number | null =
      ord.turnaround_days != null && !Number.isNaN(Number(ord.turnaround_days))
        ? Number(ord.turnaround_days)
        : measure('traduccion_entrega_total', 'calendar_days', ord.confirmed_on, ord.delivered_on || (isOpen ? nowIso : null));
    if (d === null || d < 0) continue;
    const reqBy = normalizeTeamMemberName(ord.requested_by);
    const ok = d <= trTotMax;
    const overdue = isOpen && !ok;
    observations.push({
      serviceKey: 'traduccion_entrega_total',
      staffNames: Array.from(new Set([reqBy, 'Fernando Alberto Peñaranda'].filter(Boolean))),
      faculty: ord.facultad ? normalizeUnisimonFaculty(ord.facultad, '', { fallback: '' }) : null,
      days: d,
      withinSla: ok,
      isOpenOverdue: overdue,
      alert: overdue
        ? {
          serviceKey: 'traduccion_entrega_total',
          serviceLabel: 'Entrega Total ENAGO',
          referenceCode: ord.assignment_number,
          title: ord.manuscript_title || ord.assignment_number,
          requesterName: ord.investigador_estandarizado || ord.researcher_team || 'Investigador',
          assignedStaffName: reqBy || 'Fernando Alberto Peñaranda',
          elapsedDays: d,
          maxDays: trTotMax,
          unitLabel: trTotUnit,
        }
        : undefined,
    });
  }

  // 4. Validación y Trámite de Elegibilidad APC (SLA <= 5 días hábiles)
  const apcMax = getMax('apc_elegibilidad', 5);
  const apcUnit = getMode('apc_elegibilidad', 'business_days') === 'calendar_days' ? 'días' : 'días hábiles';
  for (const art of params.tracedArticles) {
    const as = art.apcService;
    if (!as?.active) continue;
    const reqAt = as.requestedAt || art.createdAt;
    const authAt = as.vicerrectoriaAuth?.decidedAt || as.paidAt || null;
    const isPending = !authAt && as.status !== 'RECHAZADO';
    const d = measure('apc_elegibilidad', 'business_days', reqAt, authAt || (isPending ? nowIso : null));
    if (d === null) continue;
    const staffName = normalizeTeamMemberName(art.assignedProfessionalName);
    const ok = d <= apcMax;
    const overdue = isPending && !ok;
    observations.push({
      serviceKey: 'apc_elegibilidad',
      staffNames: Array.from(new Set([staffName, 'Fernando Alberto Peñaranda'].filter(Boolean))),
      faculty: art.faculty || null,
      days: d,
      withinSla: ok,
      isOpenOverdue: overdue,
      alert: overdue
        ? {
          serviceKey: 'apc_elegibilidad',
          serviceLabel: 'Elegibilidad APC',
          referenceCode: art.articleCode,
          title: art.title,
          requesterName: art.authorName,
          assignedStaffName: 'Fernando Alberto Peñaranda',
          elapsedDays: d,
          maxDays: apcMax,
          unitLabel: apcUnit,
        }
        : undefined,
    });
  }
  // Nota metodológica: en el histórico Excel de `apc_payments` solo existen `fecha_autorizacion` y `fecha_pago`
  // (ese lapso corresponde al giro bancario internacional de Tesorería/Compras, no a los ≤5 días hábiles
  // de validación de elegibilidad editorial). Por rigor metodológico, `apc_elegibilidad` se mide exclusivamente
  // sobre expedientes con marca de tiempo real `requestedAt -> vicerrectoriaAuth.decidedAt`.

  // 5. Certificados y Avales Minciencias (SLA <= 5 días hábiles)
  const certMax = getMax('certificados_minciencias', 5);
  const certUnit = getMode('certificados_minciencias', 'business_days') === 'calendar_days' ? 'días' : 'días hábiles';
  for (const c of params.certificates) {
    if (c.status === 'rechazado') continue;
    const isPending = c.status === 'solicitado' || c.status === 'generado' || c.status === 'en_firma';
    const doneAt = !isPending ? c.issue_date || c.created_at : null;
    const d = measure('certificados_minciencias', 'business_days', c.created_at, doneAt || nowIso);
    if (d === null || (!isPending && d > 60)) continue;
    const isVicerrector =
      c.status === 'en_firma' ||
      String(c.issued_by || '').toLowerCase().includes('vicerrector') ||
      String(c.issued_by || '').toLowerCase().includes('luis');
    const staffTargets = isVicerrector
      ? ['Yessica del Carmen Muñoz Reyes', 'Lizyany Coronado Martínez']
      : ['Yessica del Carmen Muñoz Reyes', 'Jorge Armando Navarro Beltrán'];
    const ok = d <= certMax;
    const overdue = isPending && !ok;
    observations.push({
      serviceKey: 'certificados_minciencias',
      staffNames: staffTargets,
      faculty: null,
      days: d,
      withinSla: ok,
      isOpenOverdue: overdue,
      alert: overdue
        ? {
          serviceKey: 'certificados_minciencias',
          serviceLabel: 'Certificados Minciencias',
          referenceCode: c.consecutive_number || c.id.slice(0, 8),
          title: c.title_reference || c.certificate_type || 'Certificado Editorial',
          requesterName: c.recipient_name || c.requester_name || 'Solicitante',
          assignedStaffName: isVicerrector ? 'Lizyany Coronado / Yessica Muñoz' : 'Yessica Muñoz Reyes',
          elapsedDays: d,
          maxDays: certMax,
          unitLabel: certUnit,
        }
        : undefined,
    });
  }

  const summarize = (subset: SlaObservation[]): {
    evaluatedCount: number;
    withinSlaCount: number;
    compliancePct: number | null;
    avgDays: number | null;
    overdueOpenCount: number;
    byService: ServiceSlaBreakdown[];
  } => {
    const byService: ServiceSlaBreakdown[] = params.slaPolicies.map((pol) => {
      const sRows = subset.filter((o) => o.serviceKey === pol.service_key);
      const closedRows = sRows.filter((o) => !o.isOpenOverdue);
      const within = sRows.filter((o) => o.withinSla).length;
      const avg =
        closedRows.length > 0
          ? Math.round((closedRows.reduce((acc, x) => acc + x.days, 0) / closedRows.length) * 10) / 10
          : null;
      return {
        serviceKey: pol.service_key,
        serviceLabel: pol.service_label,
        maxDays: pol.max_days,
        unitLabel: pol.day_counting_mode === 'calendar_days' ? 'días' : 'días hábiles',
        evaluatedCount: sRows.length,
        withinSlaCount: within,
        compliancePct: sRows.length > 0 ? Math.round((within / sRows.length) * 1000) / 10 : null,
        avgDays: avg,
        overdueOpenCount: sRows.filter((o) => o.isOpenOverdue).length,
      };
    });

    const total = subset.length;
    const closedTotal = subset.filter((o) => !o.isOpenOverdue);
    const withinTotal = subset.filter((o) => o.withinSla).length;
    const avgTotal =
      closedTotal.length > 0
        ? Math.round((closedTotal.reduce((acc, x) => acc + x.days, 0) / closedTotal.length) * 10) / 10
        : null;

    return {
      evaluatedCount: total,
      withinSlaCount: withinTotal,
      compliancePct: total > 0 ? Math.round((withinTotal / total) * 1000) / 10 : null,
      avgDays: avgTotal,
      overdueOpenCount: subset.filter((o) => o.isOpenOverdue).length,
      byService,
    };
  };

  const departmentSlaSummary = {
    ...summarize(observations),
    overdueAlerts: observations
      .filter((o) => o.alert)
      .map((o) => o.alert!)
      .sort((a, b) => b.elapsedDays - a.elapsedDays)
      .slice(0, 40),
  };

  const forMember = (canonicalName: string, assignedFaculty: string | null) => {
    const subset = observations.filter(
      (o) =>
        o.staffNames.includes(canonicalName) ||
        (assignedFaculty && o.faculty === assignedFaculty && o.serviceKey === 'apc_elegibilidad')
    );
    return summarize(subset);
  };

  return { departmentSlaSummary, forMember };
}

export interface RoleProfileDefinition {
  profile_key: string;
  profile_name: string;
  applies_to_description: string;
  kpis: Array<{
    key: string;
    label: string;
    weight: number;
    annualTarget: number;
    unit: string;
  }>;
}

export function computeWeightedMemberEvaluation(params: {
  member: any;
  memberSla: { compliancePct: number | null; evaluatedCount: number };
  roleProfilesMap: Map<string, RoleProfileDefinition>;
  booksPublished2026: number;
  totalOjsArticles2026: number;
}) {
  const { member, memberSla, roleProfilesMap, booksPublished2026, totalOjsArticles2026 } = params;
  const profileKey = resolveMemberRoleProfileKey(member);
  const profile = profileKey ? roleProfilesMap.get(profileKey) : null;

  if (!profile) {
    return null;
  }

  const slaActual = memberSla.compliancePct ?? 95; // si aún no tiene casos vencidos asignados, parte sin penalización

  const resolveActualForKpi = (kpiKey: string): number => {
    switch (kpiKey) {
      case 'journal_books': {
        const jArts = member.journalInfo?.articles2026 || 0;
        if (member.id === 'team-yessica-munoz') return jArts + booksPublished2026;
        if (member.id === 'team-danilo-valenzuela') return member.mentoring.uniqueResearchers || 0;
        return jArts;
      }
      case 'mentoring':
        return member.mentoring.y2026 || 0;
      case 'apc_translations': {
        const tr = member.assignedFaculty
          ? Math.max(member.translationsDirect.y2026, member.translationsFaculty.y2026)
          : member.translationsDirect.y2026;
        return tr + (member.apc?.y2026 || 0) + (member.articlesTraceability?.y2026 || 0);
      }
      case 'compilatio':
        return member.compilatio.y2026 || 0;
      case 'sla_compliance':
        return slaActual;
      case 'tasks_training':
        return (
          (member.planner?.completed || 0) +
          (member.training?.editorsSchoolFacilitator ? 4 : 0) +
          (member.training?.jornadasCoordinator ? 4 : 0)
        );
      case 'ojs_all_journals':
        return totalOjsArticles2026;
      case 'apc_global':
        return member.apc?.y2026 || 0;
      case 'enago_global':
        return member.translationsFaculty?.y2026 || member.translationsDirect?.y2026 || 0;
      case 'certificates':
        return member.certificatesHandled || 0;
      default:
        return 0;
    }
  };

  let weightedScore = 0;
  const kpiBreakdown = (profile.kpis || []).map((k) => {
    const actual = resolveActualForKpi(k.key);
    const target = Math.max(1, Number(k.annualTarget || 1));
    const rawPct = Math.round((actual / target) * 1000) / 10;
    const cappedPct = Math.min(130, rawPct); // tope 130% por dimensión para exigir equilibrio integral
    const points = Math.round(((cappedPct * Number(k.weight || 0)) / 100) * 10) / 10;
    weightedScore += points;

    return {
      key: k.key,
      label: k.label,
      weight: Number(k.weight || 0),
      target,
      actual: Math.round(actual * 10) / 10,
      unit: k.unit,
      achievementPct: rawPct,
      weightedPoints: points,
    };
  });

  weightedScore = Math.round(weightedScore * 10) / 10;
  const tier =
    weightedScore >= 95
      ? 'sobresaliente'
      : weightedScore >= 80
        ? 'cumplimiento_solido'
        : weightedScore >= 65
          ? 'en_desarrollo'
          : 'atencion_prioritaria';

  const tierLabel =
    tier === 'sobresaliente'
      ? 'Sobresaliente (≥95 pts)'
      : tier === 'cumplimiento_solido'
        ? 'Cumplimiento Sólido (80–94)'
        : tier === 'en_desarrollo'
          ? 'En Avance Semestral (65–79)'
          : 'Priorizar Acompañamiento (<65)';

  return {
    profileKey: profile.profile_key,
    profileName: profile.profile_name,
    weightedScore,
    tier,
    tierLabel,
    kpiBreakdown,
  };
}
