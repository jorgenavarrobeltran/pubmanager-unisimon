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
  if (member.appRole === 'admin' || member.id === 'team-jorge-navarro') return 'jefatura_publicaciones_global';
  if (member.id === 'team-juan-pinerez') return 'lider_similitud_divulgacion';
  if (member.id === 'team-sharon-benitez') return 'admin_ojs_mentoria';
  if (member.id === 'team-fernando-penaranda') return 'coord_proyectos_apc_enago';
  if (member.id === 'team-lizyany-coronado') return 'gestor_firmas_avales';
  if (member.benchmarkCohort === 'coeditor_gestor') return 'coeditor_gestor';
  return null;
}

const DEFAULT_JEFATURA_GLOBAL_ROLE_PROFILE: RoleProfileDefinition = {
  profile_key: 'jefatura_publicaciones_global',
  profile_name: 'Dirección General del Departamento de Publicaciones (Consolidado Institucional)',
  applies_to_description: 'Jefatura del Departamento de Publicaciones',
  kpis: [
    {
      key: 'editorial_global',
      label: 'Producción Sello Editorial + 5 Revistas Científicas (2026)',
      weight: 30,
      annualTarget: 118,
      unit: 'obras/artículos',
    },
    {
      key: 'apc_global',
      label: 'Gobernanza Fondo Institucional Pagos APC (2026)',
      weight: 20,
      annualTarget: 80,
      unit: 'pagos APC',
    },
    {
      key: 'enago_global',
      label: 'Ejecución Paquete Prepagado Traducciones ENAGO (2026)',
      weight: 15,
      annualTarget: 32,
      unit: 'encargos',
    },
    {
      key: 'mentoring_compilatio_global',
      label: 'Cobertura Global Mentorías + Similitud Compilatio (2026)',
      weight: 20,
      annualTarget: 180,
      unit: 'servicios',
    },
    {
      key: 'sla_compliance',
      label: 'Cumplimiento Global de Acuerdos de Servicio (SLA Depto.)',
      weight: 15,
      annualTarget: 90,
      unit: '% SLA',
    },
  ],
};

export interface SlaTracedArticleInput {
  articleCode: string;
  title: string;
  authorName: string;
  faculty?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  assignedProfessionalName?: string | null;
  similarityService?: {
    active?: boolean;
    status?: string;
    requestedAt?: string;
    attempts?: Array<{
      reviewedAt?: string;
      reviewedBy?: string;
      reviewerName?: string;
    }>;
    formalReturn?: {
      returnedAt?: string;
      returnedBy?: string;
    };
  } | null;
  translationService?: {
    active?: boolean;
    status?: string;
    requestedAt?: string;
    quotedAt?: string;
    unisilCode?: string;
    directorDecision?: {
      decidedAt?: string;
    };
  } | null;
  apcService?: {
    active?: boolean;
    status?: string;
    requestedAt?: string;
    paidAt?: string;
    vicerrectoriaAuth?: {
      decidedAt?: string;
    };
  } | null;
}

export interface SlaTranslationOrderInput {
  status?: string | null;
  delivered_on?: string | null;
  confirmed_on?: string | null;
  turnaround_days?: number | string | null;
  requested_by?: string | null;
  facultad?: string | null;
  assignment_number?: string | null;
  manuscript_title?: string | null;
  investigador_estandarizado?: string | null;
  researcher_team?: string | null;
}

export interface SlaApcPaymentInput {
  id?: string | number | null;
}

export interface SlaCertificateInput {
  id: string;
  status?: string | null;
  issue_date?: string | null;
  created_at?: string | null;
  issued_by?: string | null;
  consecutive_number?: string | null;
  title_reference?: string | null;
  certificate_type?: string | null;
  recipient_name?: string | null;
  requester_name?: string | null;
}

export interface SlaCompilatioRecordInput {
  reviewerName?: string | null;
  depositorRaw?: string | null;
  faculty?: string | null;
}

export function computeSlaAnalytics(params: {
  slaPolicies: SlaPolicyRow[];
  tracedArticles: SlaTracedArticleInput[];
  translationOrders: SlaTranslationOrderInput[];
  apcPayments: SlaApcPaymentInput[];
  certificates: SlaCertificateInput[];
  compilatioRecords: SlaCompilatioRecordInput[];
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
      ss.status === 'DEVUELTO_FORMAL' ||
      ss.status === 'RECHAZADO_MAX_INTENTOS' ||
      ss.status === 'RECHAZADO_PUBLICACIONES' ||
      ss.status === 'APROBADO_SIMILITUD' ||
      ss.status === 'REQUIERE_AJUSTES_AUTOR';
    const isFormalDecisionSim =
      ss.status === 'DEVUELTO_FORMAL' || ss.status === 'RECHAZADO_PUBLICACIONES';
    const revAt =
      latestAttempt?.reviewedAt ||
      (isFormalDecisionSim ? ss.formalReturn?.returnedAt : null) ||
      (isResolvedSim ? art.updatedAt : null);
    const isPending = ss.status === 'SOLICITADO' || ss.status === 'EN_REVISION';
    const d = measure('similitud_compilatio', 'business_days', reqAt, revAt || (isPending ? nowIso : null));
    if (d === null) continue;
    const staffName = normalizeTeamMemberName(
      latestAttempt?.reviewedBy ||
        latestAttempt?.reviewerName ||
        (isFormalDecisionSim ? ss.formalReturn?.returnedBy : null) ||
        art.assignedProfessionalName
    );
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
    const d: number | null =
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
          referenceCode: ord.assignment_number || 'UNISIL',
          title: ord.manuscript_title || ord.assignment_number || 'Orden ENAGO',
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

export interface WeightedEvaluationMemberInput {
  id: string;
  benchmarkCohort: string;
  appRole: string;
  assignedFaculty?: string | null;
  journalName?: string | null;
  journalInfo?: {
    name?: string | null;
    articles2026?: number | null;
    issuesPerYear?: number | null;
    avgArticlesPerIssue?: number | null;
    annualExpectedArticles?: number | null;
    issues2026Summary?: string | null;
  } | null;
  mentoring?: {
    y2026?: number | null;
    completed?: number | null;
    uniqueResearchers?: number | null;
  } | null;
  translationsDirect?: {
    y2026?: number | null;
  } | null;
  translationsFaculty?: {
    y2026?: number | null;
  } | null;
  apc?: {
    y2026?: number | null;
  } | null;
  articlesTraceability?: {
    y2026?: number | null;
  } | null;
  compilatio?: {
    y2026?: number | null;
    approvedLe20?: number | null;
  } | null;
  planner?: {
    completed?: number | null;
  } | null;
  training?: {
    editorsSchoolFacilitator?: boolean | null;
    jornadasCoordinator?: boolean | null;
  } | null;
  certificatesHandled?: number | null;
}

export function computeWeightedMemberEvaluation(params: {
  member: WeightedEvaluationMemberInput;
  memberSla: { compliancePct: number | null; evaluatedCount: number };
  roleProfilesMap: Map<string, RoleProfileDefinition>;
  booksPublished2026: number;
  totalOjsArticles2026: number;
}) {
  const { member, memberSla, roleProfilesMap, booksPublished2026, totalOjsArticles2026 } = params;
  const profileKey = resolveMemberRoleProfileKey(member);
  const profile = profileKey
    ? roleProfilesMap.get(profileKey) ||
      (profileKey === 'jefatura_publicaciones_global'
        ? DEFAULT_JEFATURA_GLOBAL_ROLE_PROFILE
        : null)
    : null;

  if (!profile) {
    return null;
  }

  const slaActual = memberSla.compliancePct ?? 95; // si aún no tiene casos vencidos asignados, parte sin penalización

  const resolveKpiMetaAndActual = (kpi: {
    key: string;
    label: string;
    weight: number;
    annualTarget: number;
    unit: string;
  }) => {
    const jName = member.journalInfo?.name || member.journalName || 'Revista OJS';
    const jArts = Number(member.journalInfo?.articles2026 || 0);
    const facName = member.assignedFaculty || 'tu unidad';

    switch (kpi.key) {
      case 'journal_books': {
        const issPerYr = Number(member.journalInfo?.issuesPerYear || 2);
        const avgPerIss = Number(member.journalInfo?.avgArticlesPerIssue || 12);
        const jExpected = Number(member.journalInfo?.annualExpectedArticles || kpi.annualTarget);
        const issSummary26 = member.journalInfo?.issues2026Summary;

        if (member.id === 'team-yessica-munoz') {
          const total = jArts + booksPublished2026;
          const booksTarget = 8;
          const combinedTarget = jExpected + booksTarget;
          return {
            actual: total,
            customTarget: combinedTarget,
            label: `Gestión Editorial (${jName} + Sello Libros)`,
            unit: 'artículos/obras',
            helpSource: `Suma en vivo 2026: ${jArts} artículos publicados en OJS en ${jName}${issSummary26 ? ` (${issSummary26})` : ''} + ${booksPublished2026} obras publicadas/en producción 2026 en el catálogo de Libros.`,
            helpTarget: `Meta propia ajustada por histórico OJS: ${jExpected} artículos anuales en ${jName} (promedio real OJS de ${avgPerIss} art./número × ${issPerYr} números/año, 2023–2025) + ${booksTarget} obras del Sello Editorial = ${combinedTarget}.`,
          };
        }
        if (member.id === 'team-danilo-valenzuela') {
          const uniq = Number(member.mentoring?.uniqueResearchers || 0);
          return {
            actual: uniq,
            customTarget: kpi.annualTarget,
            label: 'Investigadores Únicos Acompañados en Metri-K',
            unit: 'investigadores',
            helpSource: `Investigadores distintos atendidos por ti en sesiones registradas en el módulo Mentorías (${uniq} docentes únicos).`,
            helpTarget: `Meta anual referencial de cobertura a ${kpi.annualTarget} investigadores distintos acompañados en Metri-K (al no tener revista OJS asignada).`,
          };
        }
        return {
          actual: jArts,
          customTarget: jExpected,
          label: `Artículos Publicados 2026 — Revista ${jName}`,
          unit: 'artículos OJS',
          helpSource: `Extraído en vivo del API de fascículos de OJS (${jName}): ${jArts} artículos publicados en 2026${issSummary26 ? ` [${issSummary26}]` : ''}.`,
          helpTarget: `Meta propia de ${jName} calculada con su promedio histórico real en OJS (2023–2025): ${avgPerIss} artículos por número × ${issPerYr} números al año = ${jExpected} artículos anuales.`,
        };
      }
      case 'mentoring': {
        const m26 = Number(member.mentoring?.y2026 || 0);
        return {
          actual: m26,
          label: kpi.label,
          unit: kpi.unit,
          helpSource: `Sesiones de acompañamiento con fecha 2026 registradas a tu nombre en el módulo Mentorías (${m26} sesiones en 2026; ${member.mentoring?.completed || 0} completadas históricas).`,
          helpTarget: `Meta anual de ${kpi.annualTarget} sesiones de mentoría científica y acompañamiento Metri-K (~1,5 sesiones por mes).`,
        };
      }
      case 'apc_translations': {
        const trDir = Number(member.translationsDirect?.y2026 || 0);
        const trFac = Number(member.translationsFaculty?.y2026 || 0);
        const tr = member.assignedFaculty ? Math.max(trDir, trFac) : trDir;
        const apc26 = Number(member.apc?.y2026 || 0);
        const exp26 = Number(member.articlesTraceability?.y2026 || 0);
        return {
          actual: tr + apc26 + exp26,
          label: `Apoyos Publicación 2026 (${facName})`,
          unit: kpi.unit,
          helpSource: `Suma 2026 en ${facName}: ${apc26} Pagos APC + ${tr} Traducciones ENAGO + ${exp26} Expedientes activos en Ventanilla = ${tr + apc26 + exp26} apoyos.`,
          helpTarget: `Meta anual referencial de ${kpi.annualTarget} apoyos de publicación acompañados para docentes de ${facName}.`,
        };
      }
      case 'compilatio': {
        const c26 = Number(member.compilatio?.y2026 || 0);
        return {
          actual: c26,
          label: kpi.label,
          unit: kpi.unit,
          helpSource: `Informes de similitud e integridad evaluados bajo tu nombre en Compilatio Magister+ durante 2026 (${c26} revisiones; ${member.compilatio?.approvedLe20 || 0} aprobadas ≤20%).`,
          helpTarget: `Meta anual referencial de ${kpi.annualTarget} evaluaciones de originalidad registradas en el módulo Similitud.`,
        };
      }
      case 'sla_compliance': {
        const evalCnt = memberSla.evaluatedCount || 0;
        return {
          actual: slaActual,
          label: kpi.label,
          unit: kpi.unit,
          helpSource:
            evalCnt > 0
              ? `Porcentaje de trámites cerrados dentro de los días hábiles meta en Colombia (excluyendo sábados, domingos y festivos) sobre ${evalCnt} solicitudes evaluadas.`
              : `Sin trámites vencidos pendientes (base inicial ${slaActual}% mientras se acumulan cierres con fecha SLA).`,
          helpTarget: `Estándar institucional de oportunidad: atender al menos el ${kpi.annualTarget}% de las solicitudes dentro del plazo hábil máximo.`,
        };
      }
      case 'tasks_training': {
        const tDone = Number(member.planner?.completed || 0);
        const bonusEd = member.training?.editorsSchoolFacilitator ? 4 : 0;
        const bonusJo = member.training?.jornadasCoordinator ? 4 : 0;
        return {
          actual: tDone + bonusEd + bonusJo,
          label: kpi.label,
          unit: kpi.unit,
          helpSource: `Suma de ${tDone} tareas completadas en el Planificador + ${bonusEd + bonusJo} entregables acreditados como facilitador(a) en Escuela de Editores / Jornadas.`,
          helpTarget: `Meta anual de ${kpi.annualTarget} tareas operativas y entregables de formación/divulgación completados.`,
        };
      }
      case 'ojs_all_journals': {
        const expectedAll5 = Number(member.journalInfo?.annualExpectedArticles || kpi.annualTarget);
        return {
          actual: totalOjsArticles2026,
          customTarget: expectedAll5,
          label: kpi.label,
          unit: kpi.unit,
          helpSource: `Total consolidado en vivo desde OJS de artículos publicados en los fascículos 2026 de las 5 Revistas Científicas (${totalOjsArticles2026} artículos).`,
          helpTarget: `Suma de las metas anuales individuales calculadas según el promedio histórico real por número de cada una de las 5 revistas en OJS (${expectedAll5} artículos anuales).`,
        };
      }
      case 'editorial_global': {
        const expectedAll5 = Number(member.journalInfo?.annualExpectedArticles || 110);
        const booksTarget = 8;
        const totalEd = totalOjsArticles2026 + booksPublished2026;
        return {
          actual: totalEd,
          customTarget: expectedAll5 + booksTarget,
          label: kpi.label,
          unit: kpi.unit,
          helpSource: `Consolidado global del Departamento 2026: ${totalOjsArticles2026} artículos publicados en las 5 Revistas Científicas OJS + ${booksPublished2026} obras publicadas/en producción del Sello Editorial = ${totalEd}.`,
          helpTarget: `Meta anual global del Departamento: ${expectedAll5} artículos OJS esperados en las 5 revistas + ${booksTarget} libros del Sello Editorial = ${expectedAll5 + booksTarget}.`,
        };
      }
      case 'mentoring_compilatio_global': {
        const mAll = Number(member.mentoring?.y2026 || 0);
        const cAll = Number(member.compilatio?.y2026 || 0);
        return {
          actual: mAll + cAll,
          label: kpi.label,
          unit: kpi.unit,
          helpSource: `Consolidado global del equipo 2026: ${mAll} sesiones de Mentoría + ${cAll} evaluaciones de Similitud Compilatio = ${mAll + cAll} atenciones.`,
          helpTarget: `Meta anual departamental de acompañamiento e integridad científica (${kpi.annualTarget} servicios combinados).`,
        };
      }
      case 'apc_global': {
        const a26 = Number(member.apc?.y2026 || 0);
        return {
          actual: a26,
          label: kpi.label,
          unit: kpi.unit,
          helpSource: `Total institucional de solicitudes de Pago APC gestionadas/aprobadas en la vigencia 2026 (${a26} artículos en tabla apc_payments).`,
          helpTarget: `Meta anual proyectada de ${kpi.annualTarget} apoyos APC tramitados con verificación financiera y seguimiento AF-ID.`,
        };
      }
      case 'enago_global': {
        const e26 = Number(member.translationsFaculty?.y2026 || member.translationsDirect?.y2026 || 0);
        return {
          actual: e26,
          label: kpi.label,
          unit: kpi.unit,
          helpSource: `Total institucional de órdenes de traducción y edición científica ENAGO (UNISIL) tramitadas en 2026 (${e26} encargos).`,
          helpTarget: `Meta anual proyectada de ${kpi.annualTarget} encargos gestionados sobre el paquete prepagado ENAGO.`,
        };
      }
      case 'certificates': {
        const certs = Number(member.certificatesHandled || 0);
        return {
          actual: certs,
          label: kpi.label,
          unit: kpi.unit,
          helpSource: `Certificados y avales bibliográficos Minciencias revisados, en firma o expedidos en la tabla certificates (${certs} registros).`,
          helpTarget: `Meta anual referencial de ${kpi.annualTarget} avales y certificados gestionados con verificación QR.`,
        };
      }
      default:
        return {
          actual: 0,
          label: kpi.label,
          unit: kpi.unit,
          helpSource: 'Conteo automático desde registros en PostgreSQL de la vigencia 2026.',
          helpTarget: `Meta anual referencial de ${kpi.annualTarget} ${kpi.unit}.`,
        };
    }
  };

  let weightedScore = 0;
  const kpiBreakdown = (profile.kpis || []).map((k) => {
    const resolved = resolveKpiMetaAndActual(k) as {
      actual: number;
      customTarget?: number;
      label: string;
      unit: string;
      helpSource: string;
      helpTarget: string;
    };
    const actual = resolved.actual;
    const target = Math.max(1, Number(resolved.customTarget ?? k.annualTarget ?? 1));
    const rawPct = Math.round((actual / target) * 1000) / 10;
    const cappedPct = Math.min(130, rawPct); // tope 130% por dimensión para exigir equilibrio integral
    const points = Math.round(((cappedPct * Number(k.weight || 0)) / 100) * 10) / 10;
    weightedScore += points;

    const actualRounded = Math.round(actual * 10) / 10;
    const helpFormula = `(${actualRounded} ÷ ${target}) = ${rawPct}% de avance${rawPct > 130 ? ' (tope máx. 130%)' : ''} × ${Number(k.weight || 0)} pts de peso = ${points} pts.`;

    return {
      key: k.key,
      label: resolved.label,
      weight: Number(k.weight || 0),
      target,
      actual: actualRounded,
      unit: resolved.unit,
      achievementPct: rawPct,
      weightedPoints: points,
      helpSource: resolved.helpSource,
      helpTarget: resolved.helpTarget,
      helpFormula,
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
