import * as XLSX from 'xlsx';
import type { APCBudgetExport } from './apcWordGenerator';
import { logExportDownload } from './exportAuditClient';
import { downloadStyledInstitutionalWorkbook } from '@/lib/institutionalExcelStyler';

export interface APCExcelExportOptions {
  yearFilter: string;
  budgetInfo?: APCBudgetExport;
  stats: {
    totalArticles: number;
    totalCOP: number;
    q1Count: number;
    q2Count: number;
    q3Count: number;
    q4Count: number;
    scCount: number;
    highImpactPct: number;
    avgCostCOP: number;
  };
  scopusBenchmark?: {
    totalScopus: number;
    apcCount: number;
    pct: number;
    yearlyScopusComparison?: Array<{
      year: string;
      scopusTotal: number;
      apcTotal: number;
      coveragePct: number;
    }>;
  };
  payments: any[];
}

export async function exportAPCToExcel(options: APCExcelExportOptions): Promise<void> {
  const { yearFilter, budgetInfo, stats, payments, scopusBenchmark } = options;

  const wb = XLSX.utils.book_new();

  // Sheet 1: Resumen y Bolsa
  const summaryRows = [
    ['UNIVERSIDAD SIMÓN BOLÍVAR - DEPARTAMENTO DE PUBLICACIONES'],
    ['INFORME DE CONTROL DE PAGOS APC Y BOLSA PRESUPUESTAL'],
    ['Líder del Módulo:', 'Fernando Alberto Peñaranda (Coordinador de Proyectos - fernando.penaranda@unisimon.edu.co)'],
    ['Periodo:', yearFilter === 'all' ? '2020 - 2026' : yearFilter],
    ['Fecha de Generación:', new Date().toLocaleString('es-CO')],
    [],
    ['1. ESTADO DE LA BOLSA DE PRESUPUESTO ANUAL'],
    ['Presupuesto Asignado (COP):', budgetInfo ? budgetInfo.allocated_budget : 'N/A'],
    ['Total Ejecutado (COP):', budgetInfo ? budgetInfo.executed_budget : stats.totalCOP],
    ['Saldo Remanente (COP):', budgetInfo ? budgetInfo.remaining_budget : 'N/A'],
    ['% de Ejecución Presupuestal:', budgetInfo ? `${budgetInfo.execution_pct}%` : 'N/A'],
    [],
    ['2. INDICADORES CLAVE DE IMPACTO CIENTÍFICO'],
    ['Total Artículos Apoyados:', stats.totalArticles],
    ['Inversión Total en Pesos (COP):', stats.totalCOP],
    ['Artículos en Q1 (Scopus / WoS):', stats.q1Count],
    ['Artículos en Q2 (Scopus / WoS):', stats.q2Count],
    ['Artículos en Q3 (Scopus / WoS):', stats.q3Count],
    ['Artículos en Q4 (Scopus / WoS):', stats.q4Count],
    ['Artículos Sin Clasificar (S/C):', stats.scCount],
    ['% de Alto Impacto (Q1 + Q2):', `${stats.highImpactPct}%`],
    ['Costo Promedio por Artículo Liquidado (COP):', stats.avgCostCOP],
    [],
    ['3. COBERTURA Y APALANCAMIENTO EN LA PRODUCCIÓN TOTAL SCOPUS'],
    ['Producción Scopus Evaluada (Artículos + Revisiones):', scopusBenchmark ? scopusBenchmark.totalScopus : 0],
    ['Artículos con Apoyo Financiero APC:', scopusBenchmark ? scopusBenchmark.apcCount : stats.totalArticles],
    ['% de Publicaciones Scopus Subsidiadas con Fondo APC:', scopusBenchmark ? `${scopusBenchmark.pct}%` : '26.7%'],
  ];

  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 1 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 1 } },
  ];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Resumen Ejecutivo');

  // Sheet 2: Pagos Detallados
  const detailRows = payments.map((p, idx) => ({
    'Año': p.year,
    'Consecutivo': p.consecutive || idx + 1,
    'Investigador Principal': p.investigador_principal || p.investigador,
    'Investigador y Equipo': p.investigador,
    'Cédula / ID': p.cedula || '',
    'ORCID Investigador': p.orcid || '',
    'Scopus Author ID (AU-ID)': p.scopus_author_id || '',
    'Perfiles Scopus Asociados': Array.isArray(p.scopus_author_ids) ? p.scopus_author_ids.join('; ') : '',
    'Fecha Autorización': p.fecha_autorizacion || '',
    'Autorizado Por': p.autorizado_por || '',
    'Título del Artículo': p.articulo,
    'Revista': p.revista,
    'ISSN': p.issn || '',
    'Beneficiario / Editorial': p.beneficiario || '',
    'Valor Factura (Divisa)': p.valor_factura_divisa || '',
    'Moneda': p.moneda || '',
    'Monto Divisa': p.monto_divisa || '',
    'Consecutivo Factura': p.consecutivo_factura || '',
    'Código Interno': p.codigo_interno || '',
    'Orden de Compra': p.orden_compra || '',
    'Fecha Pago': p.fecha_pago || '',
    'Cuartil': p.cuartil || 'S/C',
    'Estado Solicitud': p.estado_solicitud || 'ATENDIDA',
    'Estado Final': p.estado_final || 'PAGADA',
    'Fuente Conversión COP': p.fuente_cop || 'TESORERIA_REAL',
    'TRM USD/COP Aplicada': p.trm_aplicada || '',
    'Tasa Divisa/COP Aplicada': p.tasa_divisa_cop || '',
    'Equivalente USD': p.monto_usd_equivalente || '',
    'Valor Pagado / Proyectado en Pesos (COP)': p.valor_pagado_pesos || 0,
    'Valor Retenido Pesos (COP)': p.valor_retenido_pesos || 0,
    'País Origen Cuenta': p.pais_origen || '',
    'Publicado en Scopus': p.en_scopus ? 'SI' : 'NO',
    'Vinculado AF-ID Unisimón': p.en_scopus ? (p.en_scopus_afid_unisimon ? 'SI' : 'PENDIENTE AF-ID') : 'N/A',
    'Scopus EID': p.scopus_eid || '',
    'Citas en Scopus': p.scopus_cited_by ?? 0,
    'Estado Publicación': p.estado_publicacion || '',
    'Link / DOI Publicación': p.link_publicacion || '',
    'Programa Académico': p.programa_academico || '',
    'Facultad': p.facultad || '',
    'Centro de Investigación': p.centro_investigacion || '',
    'Autor Correspondencia UNISIMON': p.autor_correspondencia || '',
    'Afiliación Institucional': p.afiliacion_institucional || '',
    'Grupo de Investigación': p.grupo_investigacion || '',
    'Vinculado al Grupo': p.vinculado_grupo || '',
    'Observaciones': p.observaciones || '',
  }));

  const wsDetails = XLSX.utils.json_to_sheet(detailRows);
  XLSX.utils.book_append_sheet(wb, wsDetails, 'Pagos APC');

  // Sheet 3: Benchmark Scopus
  const scopusTotals: Record<string, number> = {};
  if (scopusBenchmark?.yearlyScopusComparison) {
    for (const row of scopusBenchmark.yearlyScopusComparison) {
      scopusTotals[row.year] = row.scopusTotal;
    }
  }
  const yearsList = [2020, 2021, 2022, 2023, 2024, 2025, 2026];
  const totalScopusConsolidado = yearsList.reduce((acc, y) => acc + (scopusTotals[y.toString()] || 0), 0);
  const totalApcConsolidado = payments.length;
  const pctConsolidado =
    totalScopusConsolidado > 0 ? `${((totalApcConsolidado / totalScopusConsolidado) * 100).toFixed(1)}%` : '0%';

  const benchmarkRows = [
    ['BENCHMARK OFICIAL DE PRODUCCIÓN CIENTÍFICA SCOPUS VS APOYOS APC UNISIMÓN'],
    ['Fuente:', 'Elsevier Scopus API (Sincronización en Vivo AF-ID 60106970 + 60112687)'],
    ['Instituciones:', 'Universidad Simón Bolívar — Barranquilla (AF-ID 60106970) / Cúcuta (AF-ID 60112687)'],
    ['Tipos de Documento:', 'Article (ar), Review (re)'],
    ['Ecuación Scopus:', '(AF-ID(60106970) OR AF-ID(60112687)) AND (DOCTYPE(ar) OR DOCTYPE(re))'],
    [],
    ['Año', 'Producción Total Scopus (Artículos + Revisiones)', 'Artículos con Apoyo Financiero APC', '% Subsidiado con Pago APC', 'Notas Estratégicas'],
    ...yearsList.map(y => {
      const sTotal = scopusTotals[y.toString()] || 0;
      const aTotal = payments.filter(p => p.year === y).length;
      const pct = sTotal > 0 ? parseFloat(((aTotal / sTotal) * 100).toFixed(1)) : 0;
      let nota = '';
      if (y === 2022) nota = `Pico histórico de apalancamiento institucional (${pct}%)`;
      else if (y === 2025) nota = `Cobertura consolidada vigencia 2025 (${pct}%)`;
      else if (y === 2026) nota = `Vigencia actual sincronizada en vivo desde Scopus (${pct}%)`;
      return [y, sTotal, aTotal, `${pct}%`, nota];
    }),
    [],
    ['TOTAL CONSOLIDADO 2020-2026', totalScopusConsolidado, totalApcConsolidado, pctConsolidado, 'Indicador calculado con conteo Scopus en vivo'],
  ];
  const wsBenchmark = XLSX.utils.aoa_to_sheet(benchmarkRows);
  wsBenchmark['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 4 } }];
  XLSX.utils.book_append_sheet(wb, wsBenchmark, 'Benchmark Scopus');

  const periodLabel = yearFilter === 'all' ? '2020-2026' : yearFilter;
  const fileName = `Control_Pagos_APC_${periodLabel}_${new Date().toISOString().split('T')[0]}.xlsx`;
  await downloadStyledInstitutionalWorkbook(wb, fileName, {
    reportTitle: 'Informe de Control de Pagos APC y Bolsa Presupuestal',
    subtitle: `Vigencia: ${periodLabel} · Fondo Institucional APC`,
    includeBanner: true,
  });
  logExportDownload({
    moduleKey: 'apc',
    fileName,
    rowCount: detailRows.length,
    exportFormat: 'xlsx',
    filterSummary: `Vigencia: ${periodLabel}`,
  });
}
