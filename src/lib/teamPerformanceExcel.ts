import * as XLSX from 'xlsx';
import { logExportDownload } from './exportAuditClient';
import { downloadStyledInstitutionalWorkbook } from '@/lib/institutionalExcelStyler';

export async function exportTeamPerformanceToExcel(payload: {
  teamMembers: any[];
  faculties360: any[];
  groupMeans: any;
  slaSummary?: any;
  slaPolicies?: any[];
}): Promise<void> {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Rendimiento del Equipo vs Media Grupal, Evaluación Ponderada por Rol, SLA y Base 2025
  const teamRows = payload.teamMembers
    .filter(m => m.active)
    .map(m => ({
      'Integrante': m.canonicalName,
      'Cargo / Rol': m.positionTitle,
      'Grupo': m.groupKind === 'equipo_operativo'
        ? 'Equipo Operativo Publicaciones'
        : m.groupKind === 'liderazgo_publicaciones'
          ? 'Jefatura y Coordinación'
          : m.groupKind === 'editor_jefe_revista'
            ? 'Editor(a) en Jefe'
            : 'Directivo',
      'Perfil Evaluación Ponderada': m.weightedEvaluation?.profileName || 'Directivo / Editor Jefe',
      'Puntaje Ponderado Rol (pts)': m.weightedEvaluation ? m.weightedEvaluation.weightedScore : 'N/A',
      'Nivel Desempeño Rol': m.weightedEvaluation?.tierLabel || 'N/A',
      'Trámites Evaluados SLA': m.sla?.evaluatedCount ?? 0,
      'Cumplimiento SLA (%)':
        m.sla?.compliancePct !== null && m.sla?.compliancePct !== undefined
          ? `${m.sla.compliancePct}%`
          : 'Sin mora registrada',
      'Tiempo Promedio Respuesta (días)':
        m.sla?.avgDays !== null && m.sla?.avgDays !== undefined ? m.sla.avgDays : '—',
      'Solicitudes Abiertas Vencidas SLA': m.sla?.overdueOpenCount ?? 0,
      'Revista a Cargo': m.journalInfo ? `${m.journalInfo.name} (${m.journalInfo.role || ''})` : '—',
      'Cuartil / Índice h Revista': m.journalInfo
        ? `${m.journalInfo.scopusQuartile || 'S/C'} · h=${m.journalInfo.hIndex || 0}`
        : '—',
      'Facultad Asignada': m.assignedFaculty || 'Transversal / Global',
      'Mentorías 2026 (Total)': m.mentoring.y2026,
      'Mentorías Completadas': m.mentoring.completed,
      'Vs Media Mentorías (%)': m.benchmark.isOperationalCohort ? `${m.benchmark.mentoringVsMeanPct}%` : 'N/A',
      'Similitud Compilatio 2026': m.compilatio.y2026,
      'Vs Media Compilatio (%)': m.benchmark.isOperationalCohort ? `${m.benchmark.compilatioVsMeanPct}%` : 'N/A',
      'Traducciones Directas (Histórico)': m.translationsDirect.total,
      'Traducciones Directas 2025': m.translationsDirect.y2025,
      'Traducciones Directas 2026': m.translationsDirect.y2026,
      'Traducciones Facultad 2025': m.translationsFaculty.y2025,
      'Traducciones Facultad 2026': m.translationsFaculty.y2026,
      'APC Facultad 2025': m.apc.y2025,
      'APC Facultad 2026': m.apc.y2026,
      'APC Facultad Histórico': m.apc.total,
      'Tareas Planificador (Comp/Total)': `${m.planner.completed}/${m.planner.total}`,
      'Carga Operativa 2026': m.workload.operational2026,
      'Media Grupal Equipo 2026': payload.groupMeans.operationalWorkload2026,
      'Índice Rendimiento (Base 100)': m.benchmark.isOperationalCohort ? m.benchmark.performanceIndex : 'N/A',
      'Desviación vs Media Grupal (%)': m.benchmark.isOperationalCohort
        ? `${m.benchmark.diffVsGroupMeanPct >= 0 ? '+' : ''}${m.benchmark.diffVsGroupMeanPct}%`
        : 'N/A',
      'Servicios Comparables 2025': m.workload.comparable2025,
      'Servicios Comparables 2026': m.workload.comparable2026,
      'Variación Interanual 2026 vs 2025 (%)':
        m.workload.comparableYoyPct !== null
          ? `${m.workload.comparableYoyPct >= 0 ? '+' : ''}${m.workload.comparableYoyPct}%`
          : 'N/A',
    }));

  const wsTeam = XLSX.utils.json_to_sheet(teamRows);
  XLSX.utils.book_append_sheet(wb, wsTeam, 'Equipo_vs_Media_y_2025');

  // Sheet 2: Políticas Oficiales SLA y Cumplimiento Departamental por Servicio
  const slaRows = (payload.slaSummary?.byService || payload.slaPolicies || []).map((s: any) => {
    const pol = (payload.slaPolicies || []).find((p: any) => p.service_key === (s.serviceKey || s.service_key));
    return {
      'Código Servicio': s.serviceKey || s.service_key,
      'Servicio Editorial': s.serviceLabel || s.service_label,
      'Plazo Máximo Oficial (SLA)': `≤ ${s.maxDays ?? s.max_days} ${
        s.unitLabel || (s.day_counting_mode === 'calendar_days' ? 'días calendario' : 'días hábiles')
      }`,
      'Meta Cumplimiento (%)': `${pol?.target_compliance_pct ?? 90}%`,
      'Casos Evaluados': s.evaluatedCount ?? 0,
      'Casos Dentro de SLA': s.withinSlaCount ?? 0,
      'Cumplimiento Real (%)':
        s.compliancePct !== null && s.compliancePct !== undefined ? `${s.compliancePct}%` : 'Sin casos medibles',
      'Tiempo Promedio Respuesta (días)': s.avgDays !== null && s.avgDays !== undefined ? s.avgDays : '—',
      'Solicitudes Abiertas Vencidas': s.overdueOpenCount ?? 0,
      'Descripción Política': pol?.description || '',
    };
  });
  if (slaRows.length > 0) {
    const wsSla = XLSX.utils.json_to_sheet(slaRows);
    XLSX.utils.book_append_sheet(wb, wsSla, 'Politicas_SLA_Dpto');
  }

  // Sheet 3: Desglose Ponderado KPI por Integrante y Rol
  const kpiDetailRows: any[] = [];
  for (const m of payload.teamMembers.filter((x: any) => x.active && x.weightedEvaluation)) {
    for (const k of m.weightedEvaluation.kpiBreakdown || []) {
      kpiDetailRows.push({
        'Integrante': m.canonicalName,
        'Perfil de Rol': m.weightedEvaluation.profileName,
        'Indicador / Dimensión (KPI)': k.label,
        'Peso en Rol (%)': `${k.weight}%`,
        'Ejecutado 2026': k.actual,
        'Meta Anual': k.target,
        'Unidad': k.unit,
        'Porcentaje Logro (%)': `${k.achievementPct}%`,
        'Puntos Ponderados': k.weightedPoints,
        'Puntaje Global Integrante': m.weightedEvaluation.weightedScore,
      });
    }
  }
  if (kpiDetailRows.length > 0) {
    const wsKpi = XLSX.utils.json_to_sheet(kpiDetailRows);
    XLSX.utils.book_append_sheet(wb, wsKpi, 'Evaluacion_Ponderada_Rol');
  }

  // Sheet 4: Comparativo 6 Facultades Oficiales
  const facRows = payload.faculties360.map(f => ({
    'Facultad / Departamento Oficial': f.facultyName,
    'Gestor(a) Asignado(a)': f.assignedProfessionalName,
    'Docentes Adscritos': f.docentesCount,
    'Docentes con Inversión': f.docentesWithInvestment,
    'Inversión Acumulada COP': f.totalInvestmentCOP,
    'Vs Media Facultades Inversión (%)': `${f.vsFacultyMeanInvestmentPct >= 0 ? '+' : ''}${f.vsFacultyMeanInvestmentPct}%`,
    'Pagos APC Histórico': f.apc.total,
    'APC en Scopus (%)': `${f.apc.scopusPct}%`,
    'Citas Scopus Acumuladas': f.apc.citations,
    'APC 2025': f.apc.y2025,
    'APC 2026': f.apc.y2026,
    'Variación APC YoY (%)': `${f.apc.yoyPct >= 0 ? '+' : ''}${f.apc.yoyPct}%`,
    'Traducciones 2025': f.translations.y2025,
    'Traducciones 2026': f.translations.y2026,
    'Revisiones Compilatio': f.compilatioCount,
    'Mentorías': f.mentoringCount,
    'Jornadas (Certificados/Part.)': `${f.jornadas.certified}/${f.jornadas.participants}`,
    'Libros / Capítulos Docentes': f.booksFromDocentes,
  }));
  const wsFac = XLSX.utils.json_to_sheet(facRows);
  XLSX.utils.book_append_sheet(wb, wsFac, 'Facultades_360_YoY');

  // Sheet 5: Credenciales Maestras (Equipo y Facultades)
  const credRows = [
    ...payload.teamMembers
      .filter(m => m.active)
      .map(m => ({
        'Tipo de Cuenta': 'Equipo Editorial / Editor',
        'Nombre / Unidad': m.canonicalName,
        'Usuario Corto': m.username,
        'Cédula Registrada': m.cedula || '(Pendiente asignar)',
        'Correo Institucional': m.email,
        'Rol Sistema': m.appRole,
      })),
    ...payload.faculties360.map(f => ({
      'Tipo de Cuenta': 'Decanatura / Facultad',
      'Nombre / Unidad': f.facultyName,
      'Usuario Corto': f.username,
      'Cédula Registrada': f.accessCode,
      'Correo Institucional': f.email,
      'Rol Sistema': 'decano_facultad',
    })),
  ];
  const wsCred = XLSX.utils.json_to_sheet(credRows);
  XLSX.utils.book_append_sheet(wb, wsCred, 'Credenciales_Acceso');

  const fileName = `Rendimiento_Equipo_Publicaciones_360_${new Date().toISOString().slice(0, 10)}.xlsx`;
  await downloadStyledInstitutionalWorkbook(wb, fileName, {
    reportTitle: 'Rendimiento 360° del Equipo Editorial, Evaluación por Rol y SLA',
    subtitle: `Integrantes activos: ${teamRows.length} · Unidades académicas: ${facRows.length}`,
    includeBanner: true,
  });
  logExportDownload({
    moduleKey: 'team',
    fileName,
    rowCount: teamRows.length + facRows.length,
    exportFormat: 'xlsx',
    filterSummary: `Integrantes activos: ${teamRows.length} | Facultades: ${facRows.length}`,
  });
}
