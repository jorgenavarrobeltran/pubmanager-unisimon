import { normalizeUnisimonFaculty } from './unisimonFaculties';
import { downloadStyledInstitutionalWorkbook } from '@/lib/institutionalExcelStyler';
import { logExportDownload } from '@/lib/exportAuditClient';

export interface JornadaSession {
  id: string;
  sessionNumber?: number;
  day: string;
  time: string;
  title: string;
  speaker: string;
  speakerRole?: string;
  type: 'apertura' | 'ponencia' | 'taller' | 'panel';
  objective?: string;
  satisfactionPct?: number | null;
}

export interface JornadaParticipant {
  id: string;
  documento: string;
  nombre: string;
  correo: string;
  rol: string;
  sede: string;
  facultad: string;
  grupo: string;
  preinscrito: boolean;
  asistenciaDia1: boolean;
  asistenciaDia2: boolean;
  evaluacionCompletada: boolean;
  puntajeEvaluacion: number | null;
  horasAcumuladas: number;
  cumpleCertificacion: boolean;
}

export interface SurveyMetricItem {
  key: string;
  category: string;
  sessionNumber?: number;
  label: string;
  totalResponses: number;
  muySatisfecho: number;
  satisfecho: number;
  neutral: number;
  insatisfecho: number;
  muyInsatisfecho: number;
  positivePct: number;
}

export interface JornadaEdition {
  id: string;
  editionNumber: number;
  editionLabel: string;
  year: number;
  title: string;
  subtitle: string;
  datesLabel: string;
  scheduleLabel: string;
  modality: string;
  status: 'En planeación' | 'Inscripciones abiertas' | 'En curso' | 'Finalizada';
  totalHours: number;
  minHoursRequired: number;
  minAttendancePct: number;
  pedagogyLine: string;
  organizers: string;
  coordinators: string[];
  purpose: string;
  posterUrl?: string;
  agendaPdfUrl?: string;
  summaryCounts: {
    preinscritos: number;
    asistenciaDia1: number;
    asistenciaDia2: number;
    asistentesEfectivos: number;
    participantesConsolidados: number;
    evaluados: number;
    promedioEvaluacion: number;
    escalaEvaluacion: number;
    certificables: number;
    encuestasRespondidas: number;
    satisfaccionGeneralPct: number;
  };
  sessions: JornadaSession[];
  participants: JornadaParticipant[];
  surveyMetrics: SurveyMetricItem[];
  topicClusters: { topic: string; count: number }[];
  futureTopics: string[];
  suggestions: string[];
}

function cleanText(s: unknown): string {
  return String(s ?? '').replace(/\s+/g, ' ').replace(/\.$/, '').trim();
}

export function normalizeFacultyName(f: unknown): string {
  const raw = cleanText(f);
  return normalizeUnisimonFaculty(raw, '', { allowTransversal: true, fallback: 'Sin especificar' });
}

function pickField(row: Record<string, unknown>, patterns: RegExp[]): string {
  const keys = Object.keys(row);
  for (const pat of patterns) {
    const k = keys.find((key) => pat.test(key));
    if (k && row[k] !== undefined && row[k] !== null && String(row[k]).trim() !== '') {
      return String(row[k]).trim();
    }
  }
  return '';
}

/**
 * Parses a future edition's JORNADA_RELACION.xlsx (multi-sheet or single-sheet).
 */
export async function parseJornadaRelacionExcel(
  buffer: ArrayBuffer,
  minHoursRequired = 6,
): Promise<{
  participants: JornadaParticipant[];
  counts: Partial<JornadaEdition['summaryCounts']>;
}> {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(buffer, { type: 'array' });
  const findSheet = (pat: RegExp) => {
    const name = wb.SheetNames.find((n) => pat.test(n));
    return name
      ? XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[name], { defval: '' })
      : [];
  };

  const inscritosRows = findSheet(/inscrit/i);
  const dia1Rows = findSheet(/dia_?1|día_?1/i);
  const dia2Rows = findSheet(/dia_?2|día_?2/i);
  const evalRows = findSheet(/evaluac/i);
  let relacionRows = findSheet(/relaci[oó]n|consolidad/i);
  const asistTotalRows = findSheet(/asistencia\s*total/i);

  if (relacionRows.length === 0 && wb.SheetNames.length > 0) {
    relacionRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      wb.Sheets[wb.SheetNames[0]],
      { defval: '' },
    );
  }

  const inscritosSet = new Set(
    inscritosRows
      .map((r) => pickField(r, [/identificaci|c[eé]dula|documento/i]))
      .filter(Boolean),
  );
  const evalMap = new Map<string, number>();
  const validScores: number[] = [];

  for (const r of evalRows) {
    const doc = pickField(r, [/identificaci|c[eé]dula|documento/i]);
    const scoreStr = pickField(r, [/puntaje|calificaci|nota|score/i]);
    const n = Number(scoreStr);
    if (doc && !Number.isNaN(n)) {
      const rounded = Number(n.toFixed(2));
      evalMap.set(doc, rounded);
      validScores.push(rounded);
    }
  }

  const participants: JornadaParticipant[] = relacionRows
    .filter((r) => pickField(r, [/identificaci|nombre|correo/i]))
    .map((r, idx) => {
      const docId = pickField(r, [/identificaci|c[eé]dula|documento/i]) || `DOC-${idx + 1}`;
      const d1Raw = pickField(r, [/d[ií]a\s*1/i]).toUpperCase();
      const d2Raw = pickField(r, [/d[ií]a\s*2/i]).toUpperCase();
      const evRaw = pickField(r, [/evaluaci[oó]n/i]).toUpperCase();
      const cumpleRaw = pickField(r, [/cumple/i]).toUpperCase();

      const d1 = d1Raw === 'OK' || d1Raw === 'SÍ' || d1Raw === 'SI' || d1Raw === '1';
      const d2 = d2Raw === 'OK' || d2Raw === 'SÍ' || d2Raw === 'SI' || d2Raw === '1';
      const ev = evRaw === 'OK' || evRaw === 'SÍ' || evRaw === 'SI' || evalMap.has(docId);
      const hours = (d1 ? 3 : 0) + (d2 ? 3 : 0) + (ev ? 3 : 0);
      const cumple = cumpleRaw
        ? cumpleRaw.startsWith('S') || cumpleRaw === 'OK'
        : hours >= minHoursRequired;
      const grpRaw = cleanText(pickField(r, [/grupo/i]));

      return {
        id: `p-${Date.now()}-${idx + 1}`,
        documento: docId,
        nombre: cleanText(pickField(r, [/nombre/i])) || 'Participante',
        correo: pickField(r, [/correo|email/i]).toLowerCase(),
        rol: cleanText(pickField(r, [/rol|cargo|vinculaci/i])) || 'Profesor',
        sede: cleanText(pickField(r, [/sede/i])) || 'Barranquilla',
        facultad: normalizeFacultyName(pickField(r, [/facultad|unidad|dependencia/i])),
        grupo: /no pertenezco/i.test(grpRaw) || !grpRaw ? 'Sin grupo adscrito' : grpRaw,
        preinscrito: inscritosSet.size > 0 ? inscritosSet.has(docId) : true,
        asistenciaDia1: d1,
        asistenciaDia2: d2,
        evaluacionCompletada: ev,
        puntajeEvaluacion: evalMap.has(docId) ? evalMap.get(docId)! : null,
        horasAcumuladas: hours,
        cumpleCertificacion: cumple,
      };
    });

  const avgEval =
    validScores.length > 0
      ? Number((validScores.reduce((a, b) => a + b, 0) / validScores.length).toFixed(2))
      : 0;

  return {
    participants,
    counts: {
      preinscritos: inscritosRows.length || participants.length,
      asistenciaDia1: dia1Rows.length || participants.filter((p) => p.asistenciaDia1).length,
      asistenciaDia2: dia2Rows.length || participants.filter((p) => p.asistenciaDia2).length,
      asistentesEfectivos:
        asistTotalRows.length ||
        participants.filter((p) => p.asistenciaDia1 || p.asistenciaDia2).length,
      participantesConsolidados: participants.length,
      evaluados: evalRows.length || participants.filter((p) => p.evaluacionCompletada).length,
      promedioEvaluacion: avgEval,
      certificables: participants.filter((p) => p.cumpleCertificacion).length,
    },
  };
}

/**
 * Parses a Microsoft Forms Satisfaction Survey Excel export for any edition.
 */
export async function parseJornadaSurveyExcel(buffer: ArrayBuffer): Promise<{
  surveyMetrics: SurveyMetricItem[];
  topicClusters: { topic: string; count: number }[];
  futureTopics: string[];
  suggestions: string[];
  totalResponses: number;
  satisfaccionGeneralPct: number;
}> {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(buffer, { type: 'array' });
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[wb.SheetNames[0]], {
    defval: '',
  });
  if (rows.length === 0) {
    return {
      surveyMetrics: [],
      topicClusters: [],
      futureTopics: [],
      suggestions: [],
      totalResponses: 0,
      satisfaccionGeneralPct: 0,
    };
  }

  const cols = Object.keys(rows[0]);
  const likertValues = new Set([
    'muy satisfecho/a',
    'satisfecho/a',
    'neutral',
    'insatisfecho/a',
    'muy insatisfecho/a',
  ]);
  const surveyMetrics: SurveyMetricItem[] = [];

  cols.forEach((col, idx) => {
    const sampleVals = rows
      .map((r) => String(r[col] || '').trim().toLowerCase())
      .filter(Boolean);
    const isLikert = sampleVals.length > 0 && sampleVals.some((v) => likertValues.has(v));
    if (!isLikert) return;

    const counts = {
      muySatisfecho: 0,
      satisfecho: 0,
      neutral: 0,
      insatisfecho: 0,
      muyInsatisfecho: 0,
    };
    for (const val of sampleVals) {
      if (val === 'muy satisfecho/a') counts.muySatisfecho++;
      else if (val === 'satisfecho/a') counts.satisfecho++;
      else if (val === 'neutral') counts.neutral++;
      else if (val === 'insatisfecho/a') counts.insatisfecho++;
      else if (val === 'muy insatisfecho/a') counts.muyInsatisfecho++;
    }
    const positivePct = Number(
      (((counts.muySatisfecho + counts.satisfecho) / rows.length) * 100).toFixed(1),
    );
    const lowCol = col.toLowerCase();
    const category =
      lowCol.includes('satisfacción general') ||
      lowCol.includes('recomendar') ||
      lowCol.includes('aplicarse') ||
      lowCol.includes('buenas prácticas')
        ? 'Impacto y Satisfacción Global'
        : lowCol.includes('teams') ||
            lowCol.includes('antes del evento') ||
            lowCol.includes('duración') ||
            lowCol.includes('organización')
          ? 'Logística y Organización'
          : 'Pertinencia y Ponencias';

    surveyMetrics.push({
      key: `q_${idx}`,
      category,
      label: col.trim(),
      totalResponses: rows.length,
      ...counts,
      positivePct,
    });
  });

  const qTopicsKey = cols.find((k) => /temas.*futuras|abordaran/i.test(k)) || '';
  const qSuggKey = cols.find((k) => /sugerencias|mejorar/i.test(k)) || '';
  const futureTopics: string[] = [];
  const suggestions: string[] = [];
  const clusters: Record<string, number> = {
    'Inteligencia Artificial aplicada a Investigación y Escritura': 0,
    'Publicación Científica, Scopus/WoS y Selección de Revistas': 0,
    'Propiedad Intelectual, Patentes y Transferencia Tecnológica': 0,
    'Divulgación Pública y Apropiación Social del Conocimiento': 0,
    'Metodología, Análisis de Datos y Herramientas Bibliométricas': 0,
    'Ética, Integridad Científica y Derechos de Autor': 0,
    'Formulación de Proyectos, Convocatorias y Financiación': 0,
  };

  for (const r of rows) {
    const t = String(qTopicsKey ? r[qTopicsKey] : '').trim();
    if (t && !/^(ningun[oa]|n\/a|no|\.+)$/i.test(t)) {
      futureTopics.push(t);
      const low = t.toLowerCase();
      if (/ia\b|inteligencia artificial|herramientas digitales|chatgpt|prompt/i.test(low))
        clusters['Inteligencia Artificial aplicada a Investigación y Escritura']++;
      if (/revista|scopus|wos|art[ií]culo|publicaci|escritura|redacci|cuartil|editorial/i.test(low))
        clusters['Publicación Científica, Scopus/WoS y Selección de Revistas']++;
      if (/patente|propiedad intelectual|registro|software|innovaci|transferencia/i.test(low))
        clusters['Propiedad Intelectual, Patentes y Transferencia Tecnológica']++;
      if (/divulgaci|apropiaci|comunicaci[oó]n|sociedad|minciencias/i.test(low))
        clusters['Divulgación Pública y Apropiación Social del Conocimiento']++;
      if (/metodolog|estad[ií]stic|datos|bibliometr|cualitativ|cuantitativ/i.test(low))
        clusters['Metodología, Análisis de Datos y Herramientas Bibliométricas']++;
      if (/étic|etic|integridad|plagio|retractaci|derechos de autor/i.test(low))
        clusters['Ética, Integridad Científica y Derechos de Autor']++;
      if (/proyecto|convocatoria|financiaci|regal[ií]as/i.test(low))
        clusters['Formulación de Proyectos, Convocatorias y Financiación']++;
    }
    const s = String(qSuggKey ? r[qSuggKey] : '').trim();
    if (s && !/^(ningun[oa]|ninguno|n\/a|nada|todo excelente|muy bien|no|\.+)$/i.test(s)) {
      suggestions.push(s);
    }
  }

  const genItem =
    surveyMetrics.find((m) => /satisfacción general/i.test(m.label)) ||
    surveyMetrics[surveyMetrics.length - 1];

  return {
    surveyMetrics,
    topicClusters: Object.entries(clusters)
      .map(([topic, count]) => ({ topic, count }))
      .sort((a, b) => b.count - a.count),
    futureTopics,
    suggestions,
    totalResponses: rows.length,
    satisfaccionGeneralPct: genItem?.positivePct || 0,
  };
}

/**
 * Exports an edition's consolidated report & participant list to .xlsx
 */
export async function exportJornadaReportExcel(
  edition: JornadaEdition,
  onlyCertifiable = false,
): Promise<void> {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  const list = onlyCertifiable
    ? edition.participants.filter((p) => p.cumpleCertificacion)
    : edition.participants;

  const partSheetData = list.map((p, idx) => ({
    'No.': idx + 1,
    'Identificación': p.documento,
    'Nombre Completo': p.nombre,
    'Correo Institucional': p.correo,
    'Rol': p.rol,
    'Sede': p.sede,
    'Facultad / Unidad': p.facultad,
    'Grupo de Investigación': p.grupo,
    'Asistencia Día 1 (3h)': p.asistenciaDia1 ? 'SÍ' : 'NO',
    'Asistencia Día 2 (3h)': p.asistenciaDia2 ? 'SÍ' : 'NO',
    'Evaluación (3h)': p.evaluacionCompletada ? 'SÍ' : 'NO',
    'Puntaje Evaluación (/20)': p.puntajeEvaluacion ?? '—',
    'Horas Acumuladas': p.horasAcumuladas,
    'Cumple Certificación': p.cumpleCertificacion ? 'SÍ' : 'NO',
  }));

  const wsPart = XLSX.utils.json_to_sheet(partSheetData);
  XLSX.utils.book_append_sheet(wb, wsPart, onlyCertifiable ? 'Certificables' : 'Relacion_Participantes');

  if (edition.surveyMetrics.length > 0) {
    const surveySheetData = edition.surveyMetrics.map((m) => ({
      'Categoría': m.category,
      'Indicador Evaluado': m.label,
      'Muy Satisfecho/a': m.muySatisfecho,
      'Satisfecho/a': m.satisfecho,
      'Neutral': m.neutral,
      'Insatisfecho/a': m.insatisfecho,
      'Muy Insatisfecho/a': m.muyInsatisfecho,
      '% Satisfacción Positiva': `${m.positivePct}%`,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(surveySheetData), 'Encuesta_Satisfaccion');
  }

  const safeTitle = `Reporte_${edition.editionLabel.replace(/\s+/g, '_')}_${edition.year}${onlyCertifiable ? '_Certificables' : ''}.xlsx`;
  await downloadStyledInstitutionalWorkbook(wb, safeTitle, {
    reportTitle: onlyCertifiable
      ? `Participantes Certificables — ${edition.editionLabel} (${edition.year})`
      : `Reporte Consolidado de Asistencia y Satisfacción — ${edition.editionLabel} (${edition.year})`,
    subtitle: `${edition.title} · ${edition.datesLabel}`,
    includeBanner: true,
  });
  logExportDownload({
    moduleKey: 'jornadas',
    fileName: safeTitle,
    rowCount: partSheetData.length,
    exportFormat: 'xlsx',
    filterSummary: `${edition.editionLabel} (${edition.year})${onlyCertifiable ? ' · Solo certificables' : ' · Consolidado completo'}`,
  });
}
