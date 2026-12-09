import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { exportReportToWord } from './reportWordGenerator';
import { logExportDownload } from './exportAuditClient';
import { downloadStyledInstitutionalWorkbook } from '@/lib/institutionalExcelStyler';

export type ExecutiveExportFormat = 'docx' | 'pdf' | 'xlsx';
export type ExecutivePeriodFilter = 'anual' | 'T1' | 'T2' | 'T3' | 'T4';

const fmtCOP = (n: number) =>
  new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(n || 0);

const fmtUSD = (n: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n || 0);

function periodLabel(period: ExecutivePeriodFilter): string {
  if (period === 'anual') return 'Consolidado Anual 2026 vs. Línea Base 2025';
  const names: Record<string, string> = {
    T1: 'Primer Trimestre 2026 (Ene–Mar)',
    T2: 'Segundo Trimestre 2026 (Abr–Jun)',
    T3: 'Tercer Trimestre 2026 (Jul–Sep)',
    T4: 'Cuarto Trimestre 2026 (Oct–Dic)',
  };
  return names[period] || period;
}

function addInstitutionalPdfHeaderAndFooter(doc: jsPDF, title: string, subtitle: string) {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFillColor(6, 78, 36); // Unisimón institutional emerald
  doc.rect(0, 0, pageWidth, 28, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('UNIVERSIDAD SIMÓN BOLÍVAR · DEPARTAMENTO DE PUBLICACIONES', 14, 10);

  doc.setFontSize(13);
  doc.text(title, 14, 18);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(220, 252, 231);
  doc.text(`${subtitle} · Generado: ${new Date().toLocaleDateString('es-CO')}`, 14, 24);
}

function finalizePdfFooters(doc: jsPDF) {
  const pageCount = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      'SIGED · Departamento de Publicaciones · Universidad Simón Bolívar',
      14,
      pageHeight - 8
    );
    doc.text(`Página ${i} de ${pageCount}`, pageWidth - 32, pageHeight - 8);
  }
}

/* ============================================================================
 * 1. INFORME EJECUTIVO PARA VICERRECTORÍA (WORD / PDF / EXCEL)
 * ============================================================================ */
export async function exportVicerrectoriaReport(params: {
  data: any;
  period: ExecutivePeriodFilter;
  format: ExecutiveExportFormat;
}) {
  const { data, period, format } = params;
  const v = data.vicerrectoriaReport;
  const b = data.budgetSimulator;
  const journals = data.journalsPredictor || [];
  const faculties = data.facultyReports || [];
  if (!v) return;

  const pLabel = periodLabel(period);
  const safePeriodSlug = period === 'anual' ? 'Anual_2026_vs_2025' : `${period}_2026`;
  const fileBase = `Informe_Vicerrectoria_Publicaciones_${safePeriodSlug}`;

  const qRows =
    period === 'anual'
      ? v.quarterly2026 || []
      : (v.quarterly2026 || []).filter((q: any) => String(q.quarter).startsWith(period));

  const kpiRows = [
    ['Artículos Indexados en Scopus (AF-ID Unisimón)', `${v.kpis.scopus2026} (2026) vs. ${v.kpis.scopus2025} (2025) · Acum. 2020–2026: ${v.kpis.scopus2020_2026}`],
    ['Expedientes Unificados en Tubería Editorial', `${v.kpis.unifiedDossiersTotal} expedientes · ${v.kpis.q1q2ConcentrationPct}% en cuartiles Q1/Q2`],
    ['Ejecución Fondo Institucional APC 2026', `${v.kpis.apc2026Count} apoyos · ${fmtCOP(v.kpis.apc2026CommittedCOP)} (${b?.apc?.executionPct || 0}% de ${fmtCOP(b?.apc?.allocatedCOP || 700000000)})`],
    ['Recuperación Activa de Afiliación AF-ID Scopus', `${v.kpis.afidRecoverableCases} artículos detectados · ${fmtCOP(v.kpis.afidRecoverableCOP)} en gestión de afiliación`],
    ['Paquete Prepagado Traducciones ENAGO', `${v.kpis.translations2026Count} órdenes en 2026 · Saldo vigente: ${fmtUSD(v.kpis.enagoAvailableUSD)}`],
    ['Producción Sello Editorial (Libros Publicados)', `${v.kpis.books2026Count} obras en 2026 (${v.kpis.books2025Count} en 2025 · ${v.kpis.booksTotalPublished} histórico)`],
    ['Auditorías Compilatio y Mentorías 2026', `${v.kpis.compilatioReviews2026} revisiones similitud · ${v.kpis.mentoringSessions2026} sesiones mentoría`],
    ['Cumplimiento Institucional de SLA', `${v.kpis.slaCompliancePct}% dentro de término (${v.kpis.slaEvaluatedCases} trámites medibles)`],
    ['Órdenes de Compra Centro de Costo 340201008', fmtCOP(v.kpis.purchaseOrders2026COP)],
  ];

  if (format === 'xlsx') {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(kpiRows.map(([k, val]) => ({ 'Indicador Estratégico': k, 'Resultado Oficial': val }))),
      'Resumen_Vicerrectoria'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        qRows.map((q: any) => ({
          'Trimestre': q.quarter,
          'Apoyos APC': q.apcCount,
          'Ejecución APC (COP)': q.apcCOP,
          'Órdenes ENAGO': q.translationsCount,
          'Consumo ENAGO (USD)': q.translationsUSD,
          'Mentorías': q.mentoringCount,
          'Certificados Expedidos': q.certificatesCount,
        }))
      ),
      'Evolucion_Trimestral_2026'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        journals.map((j: any) => ({
          'Revista Científica': j.name,
          'ISSN': j.issn,
          'Cuartil Scopus Actual': j.bestScopusQuartile,
          'Categoría Publindex': j.publindexCategory,
          'Índice h Scholar': j.hIndexScholar,
          'CiteScore 2025': j.citeScoreCurrent ?? '—',
          'Tracker 2026': j.citeScoreTracker2026 ?? '—',
          'Proyección CiteScore 2027': j.projectedCiteScore2027,
          'Meta Próximo Cuartil': j.targetNextQuartile,
          'Citas Adicionales Requeridas': j.additionalCitationsNeeded,
        }))
      ),
      'Predictor_5_Revistas'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        faculties.map((f: any) => ({
          'Unidad Académica Oficial': f.facultyName,
          'Gestor(a) Asignado(a)': f.assignedProfessionalName,
          'Docentes': f.docentesCount,
          'Inversión Total COP': f.totalInvestmentCOP,
          'Vs Media Facultades (%)': `${f.vsMeanInvestmentPct >= 0 ? '+' : ''}${f.vsMeanInvestmentPct}%`,
          'APC 2025': f.apc2025,
          'APC 2026': f.apc2026,
          'Traducciones 2026': f.translations2026,
          'Libros Verificados': f.booksVerifiedCount,
        }))
      ),
      'Consolidado_6_Facultades'
    );
    await downloadStyledInstitutionalWorkbook(wb, `${fileBase}.xlsx`, {
      reportTitle: 'Informe Ejecutivo para Vicerrectoría de Investigación',
      subtitle: pLabel,
      includeBanner: true,
    });
    logExportDownload({
      moduleKey: 'reports',
      fileName: `${fileBase}.xlsx`,
      rowCount: kpiRows.length + qRows.length + journals.length + faculties.length,
      exportFormat: 'xlsx',
      filterSummary: `Informe Vicerrectoría · ${pLabel}`,
    });
    return;
  }

  if (format === 'pdf') {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
    addInstitutionalPdfHeaderAndFooter(
      doc,
      'Informe Ejecutivo para Vicerrectoría de Investigación',
      pLabel
    );

    autoTable(doc, {
      startY: 34,
      head: [['Indicador Estratégico Institucional', 'Balance Oficial Consolidado']],
      body: kpiRows,
      headStyles: { fillColor: [6, 78, 36], fontSize: 9 },
      bodyStyles: { fontSize: 8.5 },
      columnStyles: { 0: { fontStyle: 'bold', cellWidth: 78 } },
    });

    autoTable(doc, {
      startY: (doc as any).lastAutoTable.finalY + 7,
      head: [['Trimestre', 'Apoyos APC', 'Valor APC (COP)', 'Traducciones', 'ENAGO (USD)', 'Mentorías', 'Certificados']],
      body: qRows.map((q: any) => [
        q.quarter,
        String(q.apcCount),
        fmtCOP(q.apcCOP),
        String(q.translationsCount),
        fmtUSD(q.translationsUSD),
        String(q.mentoringCount),
        String(q.certificatesCount),
      ]),
      headStyles: { fillColor: [15, 118, 110], fontSize: 8.5 },
      bodyStyles: { fontSize: 8 },
    });

    autoTable(doc, {
      startY: (doc as any).lastAutoTable.finalY + 7,
      head: [['Revista Científica', 'Actual', 'Publindex', 'CiteScore / Tracker', 'Proy. 2027', 'Meta Ascenso', '+Citas Req.']],
      body: journals.map((j: any) => [
        j.name,
        j.bestScopusQuartile,
        j.publindexCategory,
        `${j.citeScoreCurrent ?? '—'} / ${j.citeScoreTracker2026 ?? '—'}`,
        String(j.projectedCiteScore2027),
        j.targetNextQuartile,
        `+${j.additionalCitationsNeeded}`,
      ]),
      headStyles: { fillColor: [29, 78, 216], fontSize: 8.5 },
      bodyStyles: { fontSize: 8 },
    });

    autoTable(doc, {
      startY: (doc as any).lastAutoTable.finalY + 7,
      head: [['Unidad Académica Oficial', 'Docentes', 'APC 25→26', 'Trad. 26', 'Libros', 'Inversión Acum. COP', 'Vs Media']],
      body: faculties.map((f: any) => [
        f.facultyName,
        String(f.docentesCount),
        `${f.apc2025} → ${f.apc2026}`,
        String(f.translations2026),
        String(f.booksVerifiedCount),
        fmtCOP(f.totalInvestmentCOP),
        `${f.vsMeanInvestmentPct >= 0 ? '+' : ''}${f.vsMeanInvestmentPct}%`,
      ]),
      headStyles: { fillColor: [6, 78, 36], fontSize: 8 },
      bodyStyles: { fontSize: 7.8 },
    });

    finalizePdfFooters(doc);
    doc.save(`${fileBase}.pdf`);
    logExportDownload({
      moduleKey: 'reports',
      fileName: `${fileBase}.pdf`,
      rowCount: kpiRows.length + qRows.length + journals.length + faculties.length,
      exportFormat: 'pdf',
      filterSummary: `Informe Vicerrectoría · ${pLabel}`,
    });
    return;
  }

  // Word (.docx) via institutional markdown renderer
  const md = [
    `# Informe Ejecutivo de Gestión Editorial y Producción Científica`,
    `**Dirigido a:** Vicerrectoría de Investigación, Extensión e Innovación — Universidad Simón Bolívar`,
    `**Periodo evaluado:** ${pLabel}`,
    ``,
    `## 1. Tablero Ejecutivo de Indicadores Institucionales`,
    `| Indicador Estratégico | Resultado Consolidado |`,
    `| --- | --- |`,
    ...kpiRows.map(([k, val]) => `| **${k}** | ${val} |`),
    ``,
    `## 2. Ejecución Operativa Trimestral (${period === 'anual' ? 'T1 a T4 2026' : period})`,
    `| Trimestre | Apoyos APC | Monto APC (COP) | Traducciones ENAGO | Consumo ENAGO (USD) | Mentorías | Certificados |`,
    `| --- | --- | --- | --- | --- | --- | --- |`,
    ...qRows.map(
      (q: any) =>
        `| **${q.quarter}** | ${q.apcCount} | ${fmtCOP(q.apcCOP)} | ${q.translationsCount} | ${fmtUSD(q.translationsUSD)} | ${q.mentoringCount} | ${q.certificatesCount} |`
    ),
    ``,
    `## 3. Estado y Proyección de Cuartil de las 5 Revistas Científicas`,
    `| Revista Científica | Cuartil Actual | Publindex | CiteScore 2025 / Tracker 2026 | Proyección 2027 | Próxima Meta | Brecha Citas Scopus |`,
    `| --- | --- | --- | --- | --- | --- | --- |`,
    ...journals.map(
      (j: any) =>
        `| **${j.name}** | ${j.bestScopusQuartile} | ${j.publindexCategory} | ${j.citeScoreCurrent ?? '—'} / ${j.citeScoreTracker2026 ?? '—'} | ${j.projectedCiteScore2027} | ${j.targetNextQuartile} | +${j.additionalCitationsNeeded} citas |`
    ),
    ``,
    `## 4. Desempeño e Inversión en las 6 Unidades Académicas Oficiales`,
    `| Unidad Académica Oficial | Gestor(a) Editorial | Docentes | APC 2025→2026 | Traducciones 2026 | Libros Verificados | Inversión Acumulada COP |`,
    `| --- | --- | --- | --- | --- | --- | --- |`,
    ...faculties.map(
      (f: any) =>
        `| **${f.facultyName}** | ${f.assignedProfessionalName} | ${f.docentesCount} | ${f.apc2025} → ${f.apc2026} | ${f.translations2026} | ${f.booksVerifiedCount} | ${fmtCOP(f.totalInvestmentCOP)} (${f.vsMeanInvestmentPct >= 0 ? '+' : ''}${f.vsMeanInvestmentPct}%) |`
    ),
    ``,
    `## 5. Cumplimiento Institucional de Acuerdos de Nivel de Servicio (SLA)`,
    `| Servicio Editorial | Meta Oficial SLA | Casos Evaluados | Cumplimiento (%) | Promedio Respuesta |`,
    `| --- | --- | --- | --- | --- |`,
    ...(v.slaByService || []).map(
      (s: any) =>
        `| **${s.serviceLabel}** | ≤ ${s.maxDays} ${s.unitLabel} | ${s.evaluatedCount} | ${s.compliancePct !== null ? `${s.compliancePct}%` : 'S/M'} | ${s.avgDays !== null ? `${s.avgDays} días` : '—'} |`
    ),
    ``,
    `---`,
    `**Presentado por:** MSc. Jorge Armando Navarro Beltrán — Jefe del Departamento de Publicaciones, Universidad Simón Bolívar.`,
  ].join('\n');

  await exportReportToWord({
    title: 'Informe Ejecutivo para Vicerrectoría de Investigación',
    reportMarkdown: md,
    period: pLabel,
    fileName: `${fileBase}.docx`,
  });
  logExportDownload({
    moduleKey: 'reports',
    fileName: `${fileBase}.docx`,
    rowCount: kpiRows.length + qRows.length + journals.length + faculties.length,
    exportFormat: 'docx',
    filterSummary: `Informe Vicerrectoría · ${pLabel}`,
  });
}

/* ============================================================================
 * 2. INFORME EJECUTIVO POR FACULTAD / DECANATURA (WORD / PDF / EXCEL)
 * ============================================================================ */
export async function exportFacultyExecutiveReport(params: {
  faculty: any;
  period: ExecutivePeriodFilter;
  format: ExecutiveExportFormat;
}) {
  const { faculty: f, period, format } = params;
  if (!f) return;

  const pLabel = periodLabel(period);
  const cleanFac = String(f.facultyName || 'Facultad')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '_');
  const fileBase = `Informe_Ejecutivo_${cleanFac}_${period === 'anual' ? '2026' : period}`;

  const qRows =
    period === 'anual'
      ? f.quarterly2026 || []
      : (f.quarterly2026 || []).filter((q: any) => String(q.quarter).startsWith(period));

  const summaryRows = [
    ['Unidad Académica Oficial', f.facultyName],
    ['Gestor(a) Editorial Asignado(a)', `${f.assignedProfessionalName} (${f.assignedProfessionalEmail})`],
    ['Revista Científica Asociada', f.associatedJournal || 'Transversal Sello Editorial'],
    ['Docentes Investigadores Adscritos', `${f.docentesCount} docentes (${f.docentesWithSupport} con inversión directa)`],
    ['Inversión Acumulada en Docentes (COP)', `${fmtCOP(f.totalInvestmentCOP)} (${f.vsMeanInvestmentPct >= 0 ? '+' : ''}${f.vsMeanInvestmentPct}% vs. media de las 6 facultades: ${fmtCOP(f.meanFacultyInvestmentCOP)})`],
    ['Pagos APC (2025 → 2026)', `${f.apc2025} → ${f.apc2026} artículos (${fmtCOP(f.apc2026COP)} en 2026 · ${f.apcScopusPct}% indexados en Scopus)`],
    ['Traducciones ENAGO (2025 → 2026)', `${f.translations2025} → ${f.translations2026} manuscritos (${fmtUSD(f.translations2026USD)} en 2026)`],
    ['Libros Publicados con Facultad Verificada', `${f.booksVerifiedCount} obras en Ediciones Universidad Simón Bolívar`],
    ['Auditorías de Similitud y Mentorías', `${f.compilatioCount} revisiones Compilatio · ${f.mentoringCount} sesiones de mentoría`],
    ['Jornadas de Fortalecimiento Investigativo', `${f.jornadasCertified} docentes certificados de ${f.jornadasParticipants} participantes`],
    ['Vigilancia AF-ID Scopus Pendiente en Facultad', `${f.afidPendingCases} artículos en trámite de corrección de afiliación`],
  ];

  if (format === 'xlsx') {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(summaryRows.map(([k, val]) => ({ 'Indicador de Facultad': k, 'Detalle': val }))),
      'Resumen_Facultad'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        qRows.map((q: any) => ({
          'Trimestre': q.quarter,
          'Apoyos APC': q.apcCount,
          'Monto APC (COP)': q.apcCOP,
          'Traducciones ENAGO': q.translationsCount,
          'Monto ENAGO (USD)': q.translationsUSD,
          'Mentorías': q.mentoringCount,
        }))
      ),
      'Trimestral_2026'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        (f.topResearchers || []).map((r: any) => ({
          'Investigador': r.name,
          'Cédula': r.docId,
          'Categoría Minciencias': r.category,
          'Artículos APC': r.apcCount,
          'Traducciones ENAGO': r.translationsCount,
          'Libros / Capítulos': r.booksCount,
          'Inversión Total Recibida (COP)': r.totalInvestmentCOP,
        }))
      ),
      'Top_Investigadores'
    );
    await downloadStyledInstitutionalWorkbook(wb, `${fileBase}.xlsx`, {
      reportTitle: `Informe Ejecutivo por Unidad Académica — ${f.facultyName}`,
      subtitle: pLabel,
      includeBanner: true,
    });
    logExportDownload({
      moduleKey: 'reports',
      fileName: `${fileBase}.xlsx`,
      rowCount: summaryRows.length + qRows.length + (f.topResearchers || []).length,
      exportFormat: 'xlsx',
      filterSummary: `Informe Facultad: ${f.facultyName} · ${pLabel}`,
    });
    return;
  }

  if (format === 'pdf') {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
    addInstitutionalPdfHeaderAndFooter(
      doc,
      `Informe Ejecutivo — ${f.facultyName}`,
      pLabel
    );

    autoTable(doc, {
      startY: 34,
      head: [['Indicador de Unidad Académica', 'Resultado Oficial']],
      body: summaryRows,
      headStyles: { fillColor: [6, 78, 36], fontSize: 9 },
      bodyStyles: { fontSize: 8.5 },
      columnStyles: { 0: { fontStyle: 'bold', cellWidth: 74 } },
    });

    autoTable(doc, {
      startY: (doc as any).lastAutoTable.finalY + 7,
      head: [['Trimestre', 'Apoyos APC', 'Monto APC (COP)', 'Traducciones ENAGO', 'ENAGO (USD)', 'Mentorías']],
      body: qRows.map((q: any) => [
        q.quarter,
        String(q.apcCount),
        fmtCOP(q.apcCOP),
        String(q.translationsCount),
        fmtUSD(q.translationsUSD),
        String(q.mentoringCount),
      ]),
      headStyles: { fillColor: [13, 148, 136], fontSize: 8.5 },
      bodyStyles: { fontSize: 8 },
    });

    autoTable(doc, {
      startY: (doc as any).lastAutoTable.finalY + 7,
      head: [['Investigador Destacado', 'Cédula', 'Cat.', 'APC', 'Trad.', 'Libros', 'Inversión COP']],
      body: (f.topResearchers || []).map((r: any) => [
        r.name,
        r.docId,
        r.category,
        String(r.apcCount),
        String(r.translationsCount),
        String(r.booksCount),
        fmtCOP(r.totalInvestmentCOP),
      ]),
      headStyles: { fillColor: [29, 78, 216], fontSize: 8 },
      bodyStyles: { fontSize: 7.8 },
    });

    finalizePdfFooters(doc);
    doc.save(`${fileBase}.pdf`);
    logExportDownload({
      moduleKey: 'reports',
      fileName: `${fileBase}.pdf`,
      rowCount: summaryRows.length + qRows.length + (f.topResearchers || []).length,
      exportFormat: 'pdf',
      filterSummary: `Informe Facultad: ${f.facultyName} · ${pLabel}`,
    });
    return;
  }

  const md = [
    `# Informe Ejecutivo por Unidad Académica — ${f.facultyName}`,
    `**Destinatario:** Decanatura / Dirección de ${f.facultyName}`,
    `**Periodo:** ${pLabel}`,
    ``,
    `## 1. Síntesis Ejecutiva de Producción y Servicios Editoriales`,
    `| Dimensión Evaluada | Resultado en ${f.facultyName} |`,
    `| --- | --- |`,
    ...summaryRows.map(([k, val]) => `| **${k}** | ${val} |`),
    ``,
    `## 2. Comportamiento Trimestral 2026`,
    `| Trimestre | Apoyos APC | Valor APC (COP) | Traducciones ENAGO | Consumo ENAGO (USD) | Mentorías |`,
    `| --- | --- | --- | --- | --- | --- |`,
    ...qRows.map(
      (q: any) =>
        `| **${q.quarter}** | ${q.apcCount} | ${fmtCOP(q.apcCOP)} | ${q.translationsCount} | ${fmtUSD(q.translationsUSD)} | ${q.mentoringCount} |`
    ),
    ``,
    `## 3. Investigadores con Mayor Apoyo e Impacto Editorial en la Unidad`,
    `| Investigador | Cédula | Categoría | APC | Traducciones | Libros/Cap. | Inversión Acumulada COP |`,
    `| --- | --- | --- | --- | --- | --- | --- |`,
    ...(f.topResearchers || []).map(
      (r: any) =>
        `| **${r.name}** | ${r.docId} | ${r.category} | ${r.apcCount} | ${r.translationsCount} | ${r.booksCount} | ${fmtCOP(r.totalInvestmentCOP)} |`
    ),
    ``,
    `---`,
    `**Elaborado por:** Departamento de Publicaciones — Universidad Simón Bolívar.`,
  ].join('\n');

  await exportReportToWord({
    title: `Informe Ejecutivo — ${f.facultyName}`,
    reportMarkdown: md,
    period: pLabel,
    fileName: `${fileBase}.docx`,
  });
  logExportDownload({
    moduleKey: 'reports',
    fileName: `${fileBase}.docx`,
    rowCount: summaryRows.length + qRows.length + (f.topResearchers || []).length,
    exportFormat: 'docx',
    filterSummary: `Informe Facultad: ${f.facultyName} · ${pLabel}`,
  });
}

/* ============================================================================
 * 3. INFORME OFICIAL DE EVALUACIÓN PONDERADA DEL EQUIPO Y SLA (WORD / PDF / EXCEL)
 * ============================================================================ */
export async function exportTeamEvaluationOfficialReport(params: {
  data: any;
  format: ExecutiveExportFormat;
}) {
  const { data, format } = params;
  const members = (data.teamEvaluationReport || []).filter((m: any) => m.weightedScore !== null);
  const slaServices = data.vicerrectoriaReport?.slaByService || [];
  const fileBase = `Informe_Evaluacion_Ponderada_Equipo_y_SLA_2026`;

  if (format === 'xlsx') {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        members.map((m: any) => ({
          'Integrante': m.name,
          'Cargo': m.positionTitle,
          'Facultad Asignada': m.assignedFaculty,
          'Revista Asociada': m.journalName,
          'Perfil de Rol Ponderado': m.roleProfileName,
          'Puntaje Ponderado (pts)': m.weightedScore,
          'Nivel de Desempeño': m.tierLabel,
          'Cumplimiento SLA (%)': m.slaCompliancePct !== null ? `${m.slaCompliancePct}%` : 'Sin mora',
          'Casos SLA Evaluados': m.slaEvaluatedCount,
          'Promedio Respuesta (días)': m.slaAvgDays ?? '—',
        }))
      ),
      'Evaluacion_Equipo_2026'
    );
    const kpiRows: any[] = [];
    for (const m of members) {
      for (const k of m.kpiBreakdown || []) {
        kpiRows.push({
          'Integrante': m.name,
          'Perfil': m.roleProfileName,
          'Indicador (KPI)': k.label,
          'Peso (%)': `${k.weight}%`,
          'Ejecutado 2026': k.actual,
          'Meta Anual': k.target,
          'Logro (%)': `${k.achievementPct}%`,
          'Puntos Ponderados': k.weightedPoints,
        });
      }
    }
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(kpiRows), 'Desglose_KPI_Por_Rol');
    await downloadStyledInstitutionalWorkbook(wb, `${fileBase}.xlsx`, {
      reportTitle: 'Evaluación Ponderada por Rol y Cumplimiento SLA del Equipo Editorial',
      subtitle: 'Vigencia 2026 · Departamento de Publicaciones',
      includeBanner: true,
    });
    logExportDownload({
      moduleKey: 'reports',
      fileName: `${fileBase}.xlsx`,
      rowCount: members.length + kpiRows.length,
      exportFormat: 'xlsx',
      filterSummary: 'Evaluación Ponderada Equipo y SLA 2026',
    });
    return;
  }

  if (format === 'pdf') {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'letter' });
    addInstitutionalPdfHeaderAndFooter(
      doc,
      'Evaluación Ponderada por Rol y Cumplimiento SLA del Equipo Editorial',
      'Vigencia 2026 · Departamento de Publicaciones'
    );

    autoTable(doc, {
      startY: 34,
      head: [['Integrante', 'Facultad / Alcance', 'Revista', 'Perfil Ponderado', 'Puntaje', 'Nivel', '% SLA', 'Casos']],
      body: members.map((m: any) => [
        m.name,
        m.assignedFaculty,
        m.journalName,
        m.roleProfileName,
        `${m.weightedScore} pts`,
        m.tierLabel,
        m.slaCompliancePct !== null ? `${m.slaCompliancePct}%` : 'Sin mora',
        String(m.slaEvaluatedCount),
      ]),
      headStyles: { fillColor: [6, 78, 36], fontSize: 8.5 },
      bodyStyles: { fontSize: 8 },
    });

    autoTable(doc, {
      startY: (doc as any).lastAutoTable.finalY + 7,
      head: [['Servicio Institucional', 'Política SLA Oficial', 'Casos Evaluados', 'En SLA', '% Cumplimiento', 'Promedio Respuesta']],
      body: slaServices.map((s: any) => [
        s.serviceLabel,
        `≤ ${s.maxDays} ${s.unitLabel}`,
        String(s.evaluatedCount),
        String(s.withinSlaCount),
        s.compliancePct !== null ? `${s.compliancePct}%` : '—',
        s.avgDays !== null ? `${s.avgDays} días` : '—',
      ]),
      headStyles: { fillColor: [29, 78, 216], fontSize: 8.5 },
      bodyStyles: { fontSize: 8 },
    });

    finalizePdfFooters(doc);
    doc.save(`${fileBase}.pdf`);
    logExportDownload({
      moduleKey: 'reports',
      fileName: `${fileBase}.pdf`,
      rowCount: members.length + slaServices.length,
      exportFormat: 'pdf',
      filterSummary: 'Evaluación Ponderada Equipo y SLA 2026',
    });
    return;
  }

  const md = [
    `# Informe Oficial de Evaluación Ponderada por Rol y Cumplimiento SLA`,
    `**Unidad:** Departamento de Publicaciones — Universidad Simón Bolívar`,
    `**Vigencia Evaluada:** 2026 (Corte Institucional)`,
    ``,
    `## 1. Calificación Ponderada por Perfil Operativo (Suma de Pesos = 100%)`,
    `| Integrante | Facultad / Alcance | Revista | Perfil de Rol | Puntaje | Nivel | Cumplimiento SLA |`,
    `| --- | --- | --- | --- | --- | --- | --- |`,
    ...members.map(
      (m: any) =>
        `| **${m.name}** | ${m.assignedFaculty} | ${m.journalName} | ${m.roleProfileName} | **${m.weightedScore} pts** | ${m.tierLabel} | ${m.slaCompliancePct !== null ? `${m.slaCompliancePct}% (${m.slaEvaluatedCount} casos)` : 'Sin mora'} |`
    ),
    ``,
    `## 2. Cumplimiento Departamental de Políticas SLA en Días Hábiles`,
    `| Servicio Editorial | Meta Institucional SLA | Trámites Evaluados | Cumplimiento Real | Tiempo Promedio |`,
    `| --- | --- | --- | --- | --- |`,
    ...slaServices.map(
      (s: any) =>
        `| **${s.serviceLabel}** | ≤ ${s.maxDays} ${s.unitLabel} | ${s.evaluatedCount} | ${s.compliancePct !== null ? `${s.compliancePct}%` : '—'} | ${s.avgDays !== null ? `${s.avgDays} días` : '—'} |`
    ),
    ``,
    `---`,
    `**Jefatura del Departamento de Publicaciones — Universidad Simón Bolívar.**`,
  ].join('\n');

  await exportReportToWord({
    title: 'Evaluación Ponderada del Equipo Editorial y Cumplimiento SLA 2026',
    reportMarkdown: md,
    period: 'Vigencia 2026',
    fileName: `${fileBase}.docx`,
  });
  logExportDownload({
    moduleKey: 'reports',
    fileName: `${fileBase}.docx`,
    rowCount: members.length + slaServices.length,
    exportFormat: 'docx',
    filterSummary: 'Evaluación Ponderada Equipo y SLA 2026',
  });
}
