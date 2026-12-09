import * as XLSX from 'xlsx';
import { logExportDownload } from './exportAuditClient';
import { downloadStyledInstitutionalWorkbook } from '@/lib/institutionalExcelStyler';

export async function exportDocentes360ToExcel(
  docentes: any[],
  summary: any,
  filterLabel: string,
): Promise<void> {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Resumen Ejecutivo por Facultad Oficial
  const byFac: Record<string, {
    docentes: number;
    activos: number;
    invTotal: number;
    apcCOP: number;
    tradCOP: number;
    librosCOP: number;
    apcCount: number;
    scopusCount: number;
    citas: number;
    tradCount: number;
    librosCount: number;
    mentoriasCount: number;
    certificadosCount: number;
    jornadasCount: number;
  }> = {};

  for (const d of docentes) {
    const f = d.faculty || 'Sin Facultad Asignada';
    byFac[f] = byFac[f] || {
      docentes: 0,
      activos: 0,
      invTotal: 0,
      apcCOP: 0,
      tradCOP: 0,
      librosCOP: 0,
      apcCount: 0,
      scopusCount: 0,
      citas: 0,
      tradCount: 0,
      librosCount: 0,
      mentoriasCount: 0,
      certificadosCount: 0,
      jornadasCount: 0,
    };
    const row = byFac[f];
    row.docentes++;
    if (d.totals?.activeModulesCount > 0) row.activos++;
    row.invTotal += d.totals?.investmentCOP || 0;
    row.apcCOP += d.totals?.apcCOP || 0;
    row.tradCOP += d.totals?.translationsCOP || 0;
    row.librosCOP += d.totals?.booksProRataCOP || 0;
    row.apcCount += d.apc?.count || 0;
    row.scopusCount += d.apc?.scopusCount || 0;
    row.citas += d.apc?.citations || 0;
    row.tradCount += d.translations?.count || 0;
    row.librosCount += d.books?.count || 0;
    row.mentoriasCount += d.mentorias?.count || 0;
    row.certificadosCount += d.certificados?.count || 0;
    row.jornadasCount += d.jornadas?.count || 0;
  }

  const summarySheetRows = [
    ['UNIVERSIDAD SIMÓN BOLÍVAR — DEPARTAMENTO DE PUBLICACIONES'],
    ['CONSOLIDADO MAESTRO DOCENTES 360°: PRODUCCIÓN CIENTÍFICA, SERVICIOS E INVERSIÓN POR AUTOR'],
    ['Filtro Aplicado:', filterLabel],
    ['Fecha de Generación:', new Date().toLocaleString('es-CO')],
    ['Nota Metodológica:', 'Excluye autores externos de Revistas OJS y Escuela de Editores. Costo de libros prorrateado entre coautores sobre órdenes de compra DataWave vinculadas.'],
    [],
    ['1. INDICADORES GLOBALES DEL DIRECTORIO SELECCIONADO'],
    ['Total Docentes en Vista:', docentes.length],
    ['Docentes con Cédula Verificada:', docentes.filter(d => d.docId).length],
    ['Docentes con Producción / Servicios Activos:', docentes.filter(d => d.totals?.activeModulesCount > 0).length],
    ['Inversión Total Acumulada Atribuida (COP):', docentes.reduce((s, d) => s + (d.totals?.investmentCOP || 0), 0)],
    ['  • Pagos APC (COP):', docentes.reduce((s, d) => s + (d.totals?.apcCOP || 0), 0)],
    ['  • Traducciones Científicas ENAGO (COP est.):', docentes.reduce((s, d) => s + (d.totals?.translationsCOP || 0), 0)],
    ['  • Costos Editoriales Libros DataWave (COP prorrateado):', docentes.reduce((s, d) => s + (d.totals?.booksProRataCOP || 0), 0)],
    [],
    ['2. DESGLOSE POR FACULTAD / DEPARTAMENTO OFICIAL'],
    [
      'Unidad Académica Oficial',
      'Docentes',
      'Activos con Servicios',
      'Inversión Total (COP)',
      'Gasto APC (COP)',
      'Gasto Traducciones (COP)',
      'Costo Libros (COP)',
      'Artículos APC',
      'En Scopus',
      'Citas Scopus',
      'Traducciones ENAGO',
      'Participaciones Libros',
      'Mentorías',
      'Certificados',
      'Jornadas',
    ],
    ...Object.entries(byFac)
      .sort((a, b) => b[1].invTotal - a[1].invTotal)
      .map(([fac, r]) => [
        fac,
        r.docentes,
        r.activos,
        r.invTotal,
        r.apcCOP,
        r.tradCOP,
        r.librosCOP,
        r.apcCount,
        r.scopusCount,
        r.citas,
        r.tradCount,
        r.librosCount,
        r.mentoriasCount,
        r.certificadosCount,
        r.jornadasCount,
      ]),
  ];

  const wsSummary = XLSX.utils.aoa_to_sheet(summarySheetRows);
  wsSummary['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 14 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 14 } },
  ];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Resumen por Facultad');

  // Sheet 2: Detalle Nominal por Docente
  const detailRows = docentes.map((d, idx) => ({
    'Rank': idx + 1,
    'Cédula / ID': d.docId || '',
    'ID Alterno': d.docIdAlt || '',
    'Docente / Investigador': d.name,
    'Correo Institucional': d.email || '',
    'Facultad / Departamento Oficial': d.faculty || '',
    'Sede': d.campus || 'Barranquilla',
    'Programa Académico': d.program || '',
    'Grupo de Investigación': d.groupName || '',
    'Categoría Minciencias': d.categoryMinciencias || '',
    'ORCID': d.orcid || '',
    'Scopus Author ID (AU-ID)': d.scopusAuthorId || '',
    'Índice h Oficial Scopus': d.authorMetrics?.hIndexScopus ?? '',
    'Índice h Filiación Unisimón': d.authorMetrics?.hIndexUnisimon ?? 0,
    'Índice i10 Filiación Unisimón': d.authorMetrics?.i10IndexUnisimon ?? 0,
    'Artículos Scopus Unisimón': d.authorMetrics?.unisimonDocsTotal ?? 0,
    'Citas Scopus Totales Autor': d.authorMetrics?.scopusCitationsTotal ?? 0,
    'Citas por Artículo Unisimón': d.authorMetrics?.citesPerDocUnisimon ?? 0,
    'Red de Coautores Scopus': d.authorMetrics?.coauthorsCount ?? '',
    'Índice h Ampliado (OpenAlex)': d.authorMetrics?.hIndexOpenAlex ?? '',
    'Impacto Medio 2 Años (OpenAlex)': d.authorMetrics?.citedness2yr ?? '',
    'Módulos Utilizados (de 8)': d.totals?.activeModulesCount || 0,
    'Inversión Total Atribuida (COP)': d.totals?.investmentCOP || 0,
    'Gasto Pagos APC (COP)': d.totals?.apcCOP || 0,
    'Gasto Traducciones ENAGO (USD)': d.totals?.translationsUSD || 0,
    'Gasto Traducciones ENAGO (COP est.)': d.totals?.translationsCOP || 0,
    'Costo Libros DataWave Prorrateado (COP)': d.totals?.booksProRataCOP || 0,
    'Costo Total Obras Coautoradas (COP)': d.totals?.booksTotalObrasCOP || 0,
    'Artículos APC Aprobados': d.apc?.count || 0,
    'Artículos APC Q1': d.apc?.q1 || 0,
    'Artículos APC Q2': d.apc?.q2 || 0,
    'Artículos APC en Scopus': d.apc?.scopusCount || 0,
    'Artículos APC sin AF-ID USB': d.apc?.missingAfidCount || 0,
    'Citas en Scopus (Artículos APC)': d.apc?.citations || 0,
    'Manuscritos Traducidos ENAGO': d.translations?.count || 0,
    'Palabras Traducidas ENAGO': d.translations?.words || 0,
    'Libros / Obras Unisimón': d.books?.count || 0,
    'Rol Autor en Libros': d.books?.asAuthor || 0,
    'Rol Compilador / Editor en Libros': d.books?.asEditorCompiler || 0,
    'Expedientes Trazabilidad': d.articulos?.count || 0,
    'Auditorías Similitud Compilatio': d.similitud?.count || 0,
    'Similitud Media (%)': d.similitud?.avgSimilarityPct ?? '',
    'Sesiones de Mentoría': d.mentorias?.count || 0,
    'Certificados Minciencias Expedidos': d.certificados?.count || 0,
    'Jornadas de Capacitación': d.jornadas?.count || 0,
    'Jornadas Certificadas': d.jornadas?.certifiedCount || 0,
  }));

  const wsDetails = XLSX.utils.json_to_sheet(detailRows);
  XLSX.utils.book_append_sheet(wb, wsDetails, 'Docentes 360');

  const today = new Date().toISOString().split('T')[0];
  const fileName = `Docentes_360_Produccion_y_Gastos_Unisimon_${today}.xlsx`;
  const baseTotal = summary?.totalDocentes ?? docentes.length;
  await downloadStyledInstitutionalWorkbook(wb, fileName, {
    reportTitle: 'Consolidado Maestro Docentes 360° — Producción e Inversión',
    subtitle: `${filterLabel || 'Directorio Docentes 360°'} · Universo base: ${baseTotal} docentes`,
    includeBanner: true,
  });
  logExportDownload({
    moduleKey: 'docentes',
    fileName,
    rowCount: detailRows.length,
    exportFormat: 'xlsx',
    filterSummary: filterLabel || 'Directorio Docentes 360',
  });
}
