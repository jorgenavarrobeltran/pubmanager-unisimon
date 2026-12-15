import * as XLSX from 'xlsx';
import type { ScientificArticle } from './articlesTypesAndConstants';
import { logExportDownload } from './exportAuditClient';
import { downloadStyledInstitutionalWorkbook } from './institutionalExcelStyler';

const STAGE_LABELS: Record<string, string> = {
  EN_PREPARACION: 'En preparación',
  POSTULADO: 'Postulado',
  ACEPTADO: 'Aceptado',
  PUBLICADO: 'Publicado',
  INDEXADO: 'Indexado',
};

/**
 * Genera el archivo Excel oficial para Metri-K respetando las 40 columnas exactas
 * de la hoja `Articulos` en `Metricas articulos Indexados ... facultad ....xlsx`,
 * más una hoja ejecutiva `Resumen_Facultad_Metas`.
 */
export function exportMetrikArticlesExcel(params: {
  articles: ScientificArticle[];
  facultyFilter?: string;
  campusFilter?: string;
  cutoffFilter?: string;
  includeFinancials?: boolean;
}) {
  const {
    articles,
    facultyFilter = 'Todas',
    campusFilter = 'Todas',
    cutoffFilter = 'Todos',
    includeFinancials = true,
  } = params;

  // 40 columnas exactas de la hoja `Articulos` enviada semestralmente a Metri-K
  const headers40 = [
    'Consecutivo',                      // [0]
    'Gestor',                           // [1]
    'Fecha de la solicitud',            // [2]
    'ID Scopus',                        // [3]
    'Cédula',                           // [4]
    'Nombres y Apellidos',              // [5]
    'Rol',                              // [6]
    'Función',                          // [7]
    'Sede',                             // [8]
    'Facultad',                         // [9]
    'Programa',                         // [10]
    'Centro',                           // [11]
    'Código Grupo',                     // [12]
    'Grupo',                            // [13]
    'Año',                              // [14]
    'Mes',                              // [15]
    'ISSN',                             // [16]
    'Base de Datos',                    // [17]
    'Cuartil',                          // [18]
    'Artículo',                         // [19]
    'Revista',                          // [20]
    'Volumen',                          // [21]
    'PAÍS',                             // [22]
    'URL',                              // [23]
    'DOI',                              // [24]
    'Repositorio',                      // [25]
    '% Similitud',                      // [26]
    'Afiliación institucional',         // [27]
    'Liderazgo científico nacional',    // [28]
    'Coautoría internacional',          // [29]
    'Liderazgo científico internacional', // [30]
    'Co-Autoría con Estudiantes',       // [31]
    'CvLAC',                            // [32]
    'ORCID',                            // [33]
    'Google Scholar',                   // [34]
    'Valor',                            // [35]
    'Estado',                           // [36]
    'Observaciones',                    // [37]
    'EID',                              // [38]
    'lenguaje',                         // [39]
  ];

  const rows40 = articles.map((a, idx) => {
    const simPct =
      a.similarityService?.latestPercentage != null
        ? `${a.similarityService.latestPercentage}%`
        : 'No solicitó servicio';

    const servicesUsed: string[] = [];
    if (a.similarityService?.active) servicesUsed.push(`Similitud (${simPct})`);
    if (a.translationService?.active) {
      if (includeFinancials && a.translationCostUSD > 0) {
        servicesUsed.push(`Traducción ENAGO (${a.translationService.unisilCode || a.translationService.inquiryCode || 'USD'} $${a.translationCostUSD} USD)`);
      } else {
        servicesUsed.push(`Traducción ENAGO (${a.translationService.unisilCode || a.translationService.inquiryCode || 'Activo'})`);
      }
    }
    if (a.apcService?.active) {
      if (includeFinancials && a.apcCostCOP > 0) {
        servicesUsed.push(`APC ($${a.apcCostCOP.toLocaleString('es-CO')} COP)`);
      } else {
        servicesUsed.push('APC');
      }
    }

    // Columna [35] Valor: Costo acumulado solo para las 4 cuentas financieras autorizadas
    const valorDisplay = !includeFinancials
      ? 'Reservado'
      : a.apcCostCOP > 0 && a.translationCostUSD > 0
        ? `${a.apcCostCOP} COP + ${a.translationCostUSD} USD`
        : a.apcCostCOP > 0
          ? a.apcCostCOP
          : a.translationCostUSD > 0
            ? `${a.translationCostUSD} USD`
            : 0;

    const studentDetail = a.hasStudentCoauthors
      ? `SÍ${a.studentNames ? ` (${a.studentNames}${a.studentPrograms ? ' - ' + a.studentPrograms : ''})` : ''}`
      : 'NO';

    const afiliacionCumple =
      a.complianceChecklist?.['L1_AFILIACION'] === 'CUMPLE'
        ? 'Cumple'
        : a.complianceChecklist?.['L1_AFILIACION'] === 'NO_CUMPLE'
          ? 'No cumple'
          : 'Por validar';

    const pubDate = a.publicationReport?.reportedAt || a.createdAt;
    const dObj = pubDate ? new Date(pubDate) : new Date();
    const monthLabel =
      a.publicationReport?.publicationMonth ||
      dObj.toLocaleDateString('es-CO', { month: 'long' });

    const obsParts = [
      `Código: ${a.articleCode}`,
      servicesUsed.length > 0
        ? `Servicios USB: ${servicesUsed.join(' | ')}`
        : includeFinancials
          ? 'Publicación reportada sin uso de servicios financieros ($0)'
          : 'Publicación reportada sin uso de servicios de apoyo',
      a.predatoryCheck?.completed ? `Idoneidad revista: ${a.predatoryCheck.verdict}` : '',
      a.publicationReport?.observations || a.internalComments || '',
    ].filter(Boolean);

    return [
      idx + 1,                                                      // [0] Consecutivo
      a.assignedProfessionalName || 'Departamento de Publicaciones',// [1] Gestor
      (a.createdAt || '').slice(0, 10),                             // [2] Fecha de la solicitud
      a.scopusAuthorId || '',                                       // [3] ID Scopus
      a.docId || '',                                                // [4] Cédula
      a.authorName || '',                                           // [5] Nombres y Apellidos
      a.authorRoleInArticle || 'Autor principal',                   // [6] Rol
      a.authorFunction || 'Profesor Investigador',                  // [7] Función
      a.campus || 'Barranquilla',                                   // [8] Sede
      a.faculty || '',                                              // [9] Facultad
      a.program || '',                                              // [10] Programa
      a.researchCenter || '',                                       // [11] Centro
      a.groupCode || '',                                            // [12] Código Grupo
      a.groupName || '',                                            // [13] Grupo
      a.publicationReport?.publicationYear || a.year || new Date().getFullYear(), // [14] Año
      monthLabel,                                                   // [15] Mes
      a.issn || '',                                                 // [16] ISSN
      a.indexing || '',                                             // [17] Base de Datos
      a.quartile || 'S/C',                                          // [18] Cuartil
      a.title || '',                                                // [19] Artículo
      a.journalName || '',                                          // [20] Revista
      a.publicationReport?.volume || '',                            // [21] Volumen
      a.journalCountry || '',                                       // [22] PAÍS
      a.publicationReport?.publicUrl || a.journalUrl || '',         // [23] URL
      a.publicationReport?.doi || '',                               // [24] DOI
      a.publicationReport?.bongaRepositoryUrl || (a.publicationReport?.publishedPdfUrl ? 'PDF cargado para Bonga' : 'Pendiente'), // [25] Repositorio
      simPct,                                                       // [26] % Similitud
      afiliacionCumple,                                             // [27] Afiliación institucional
      a.nationalLeadership ? 'SÍ' : 'NO',                           // [28] Liderazgo científico nacional
      a.internationalCoauthorship ? 'SÍ' : 'NO',                    // [29] Coautoría internacional
      a.internationalLeadership ? 'SÍ' : 'NO',                      // [30] Liderazgo científico internacional
      studentDetail,                                                // [31] Co-Autoría con Estudiantes
      a.cvlac || '',                                                // [32] CvLAC
      a.orcid || '',                                                // [33] ORCID
      a.googleScholar || '',                                        // [34] Google Scholar
      valorDisplay,                                                 // [35] Valor
      STAGE_LABELS[a.publicationReport?.articleStage || 'EN_PREPARACION'] || 'En preparación', // [36] Estado
      obsParts.join(' · '),                                         // [37] Observaciones
      a.publicationReport?.eidScopus || '',                         // [38] EID
      a.language || 'Inglés',                                       // [39] lenguaje
    ];
  });

  const wb = XLSX.utils.book_new();
  const wsArticulos = XLSX.utils.aoa_to_sheet([headers40, ...rows40]);
  wsArticulos['!cols'] = headers40.map((h, i) => ({
    wch: i === 19 ? 48 : i === 20 ? 32 : i === 37 ? 45 : Math.max(h.length + 4, 14),
  }));
  XLSX.utils.book_append_sheet(wb, wsArticulos, 'Articulos');

  // Segunda hoja: Resumen consolidado por Facultad y Servicios
  const facMap = new Map<
    string,
    {
      total: number;
      postulados: number;
      aceptadosPublicadosIndexados: number;
      q1q2: number;
      conEstudiantes: number;
      conSimilitud: number;
      conTraduccion: number;
      conApc: number;
      organicosCostoCero: number;
      usdTraduccion: number;
      copApc: number;
    }
  >();

  for (const a of articles) {
    const key = `${a.campus} — ${a.faculty}`;
    const rec = facMap.get(key) || {
      total: 0,
      postulados: 0,
      aceptadosPublicadosIndexados: 0,
      q1q2: 0,
      conEstudiantes: 0,
      conSimilitud: 0,
      conTraduccion: 0,
      conApc: 0,
      organicosCostoCero: 0,
      usdTraduccion: 0,
      copApc: 0,
    };
    rec.total++;
    const st = a.publicationReport?.articleStage;
    if (st === 'POSTULADO') rec.postulados++;
    if (st === 'ACEPTADO' || st === 'PUBLICADO' || st === 'INDEXADO') rec.aceptadosPublicadosIndexados++;
    if (a.quartile === 'Q1' || a.quartile === 'Q2') rec.q1q2++;
    if (a.hasStudentCoauthors) rec.conEstudiantes++;
    if (a.similarityService?.active) rec.conSimilitud++;
    if (a.translationService?.active) rec.conTraduccion++;
    if (a.apcService?.active) rec.conApc++;
    if (
      !a.translationService?.active &&
      !a.apcService?.active &&
      (a.translationCostUSD || 0) === 0 &&
      (a.apcCostCOP || 0) === 0
    ) {
      rec.organicosCostoCero++;
    }
    if (includeFinancials) {
      rec.usdTraduccion += Number(a.translationCostUSD || 0);
      rec.copApc += Number(a.apcCostCOP || 0);
    }
    facMap.set(key, rec);
  }

  const summaryHeaderRow = includeFinancials
    ? [
        'Sede — Facultad',
        'Total Artículos',
        'Postulados (Corte S1)',
        'Aceptados / Publicados / Indexados (Corte S2)',
        'Artículos Q1/Q2',
        'Coautoría Estudiantes',
        'Usaron Similitud',
        'Usaron Traducción',
        'Usaron Pago APC',
        'Sin Costo Financiero ($0)',
        'Inversión Traducción (USD)',
        'Inversión APC (COP)',
      ]
    : [
        'Sede — Facultad',
        'Total Artículos',
        'Postulados (Corte S1)',
        'Aceptados / Publicados / Indexados (Corte S2)',
        'Artículos Q1/Q2',
        'Coautoría Estudiantes',
        'Usaron Similitud',
        'Usaron Traducción',
        'Usaron Pago APC',
        'Sin Apoyo ENAGO / APC',
      ];

  const summaryRows = [
    ['CONSOLIDADO INSTITUCIONAL DE PRODUCCIÓN Y TRAZABILIDAD DE SERVICIOS — METRI-K'],
    [`Filtros aplicados — Facultad: ${facultyFilter} | Sede: ${campusFilter} | Corte: ${cutoffFilter} | Fecha generación: ${new Date().toISOString().slice(0, 10)}`],
    [],
    summaryHeaderRow,
    ...Array.from(facMap.entries()).map(([k, v]) =>
      includeFinancials
        ? [
            k,
            v.total,
            v.postulados,
            v.aceptadosPublicadosIndexados,
            v.q1q2,
            v.conEstudiantes,
            v.conSimilitud,
            v.conTraduccion,
            v.conApc,
            v.organicosCostoCero,
            Math.round(v.usdTraduccion * 100) / 100,
            Math.round(v.copApc),
          ]
        : [
            k,
            v.total,
            v.postulados,
            v.aceptadosPublicadosIndexados,
            v.q1q2,
            v.conEstudiantes,
            v.conSimilitud,
            v.conTraduccion,
            v.conApc,
            v.organicosCostoCero,
          ]
    ),
  ];

  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary['!cols'] = [
    { wch: 44 }, { wch: 16 }, { wch: 20 }, { wch: 36 }, { wch: 16 },
    { wch: 22 }, { wch: 18 }, { wch: 18 }, { wch: 18 }, { wch: 24 }, { wch: 24 }, { wch: 22 },
  ];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Resumen_Facultad_Metas');

  const safeFac = facultyFilter.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 28);
  const fileName = `Metrik_Articulos_Consolidado_${safeFac}_${new Date().toISOString().slice(0, 10)}.xlsx`;
  void downloadStyledInstitutionalWorkbook(wb, fileName, {
    reportTitle: 'Consolidado Institucional de Artículos Científicos — Matriz Metri-K',
    subtitle: `Facultad: ${facultyFilter} | Sede: ${campusFilter} | Corte: ${cutoffFilter}`,
    includeBanner: false,
  });
  logExportDownload({
    moduleKey: 'articulos',
    fileName,
    rowCount: rows40.length,
    exportFormat: 'xlsx',
    filterSummary: `Facultad: ${facultyFilter} | Sede: ${campusFilter} | Corte: ${cutoffFilter}`,
  });
}
