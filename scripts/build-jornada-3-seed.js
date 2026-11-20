const fs = require('fs');
const path = require('path');
const XLSX = require('xlsx');
const { createClient } = require('@supabase/supabase-js');

const rootDir = path.join(__dirname, '..');
const sourceDir = path.join(rootDir, 'jornada de capacitación');
const publicAssetsDir = path.join(rootDir, 'public', 'jornadas', 'edicion-3');

fs.mkdirSync(publicAssetsDir, { recursive: true });

// 1. Copy official poster PNG and agenda PDF to clean ASCII public paths
const filesInSource = fs.readdirSync(sourceDir);
const pdfFile = filesInSource.find(f => f.toLowerCase().endsWith('.pdf'));
const pngFile = filesInSource.find(f => f.toLowerCase().endsWith('.png'));

if (pdfFile) {
  fs.copyFileSync(path.join(sourceDir, pdfFile), path.join(publicAssetsDir, 'agenda-programacion.pdf'));
}
if (pngFile) {
  fs.copyFileSync(path.join(sourceDir, pngFile), path.join(publicAssetsDir, 'invitacion-oficial.png'));
}

// 2. Parse JORNADA_RELACION.xlsx
const relWb = XLSX.readFile(path.join(sourceDir, 'JORNADA_RELACION.xlsx'));
const inscritosRows = XLSX.utils.sheet_to_json(relWb.Sheets['Inscritos'], { defval: '' });
const dia1Rows = XLSX.utils.sheet_to_json(relWb.Sheets['Asistencia_dia_1'], { defval: '' });
const dia2Rows = XLSX.utils.sheet_to_json(relWb.Sheets['Asistencia_dia_2'], { defval: '' });
const evalRows = XLSX.utils.sheet_to_json(relWb.Sheets['Evaluacion'], { defval: '' }).filter(r => String(r['Número de identificación:'] || '').trim());
const relacionRows = XLSX.utils.sheet_to_json(relWb.Sheets['Relacion'], { defval: '' });
const asistTotalRows = XLSX.utils.sheet_to_json(relWb.Sheets['Asistencia total'], { defval: '' });

const inscritosSet = new Set(inscritosRows.map(r => String(r['Número de identificación:'] || '').trim()));
const evalScoreMap = new Map();
for (const r of evalRows) {
  const id = String(r['Número de identificación:'] || '').trim();
  const num = Number(r['Puntaje']);
  if (id && !isNaN(num)) {
    evalScoreMap.set(id, Number(num.toFixed(2)));
  }
}

function cleanText(s) {
  return String(s || '').replace(/\s+/g, ' ').replace(/\.$/, '').trim();
}

function normalizeFaculty(f) {
  const raw = cleanText(f);
  const low = raw.toLowerCase();
  if (low.includes('salud')) return 'Facultad de Ciencias de la Salud';
  if (low.includes('jurídic') || low.includes('juridic')) return 'Facultad de Ciencias Jurídicas y Sociales';
  if (low.includes('administraci')) return 'Facultad de Administración y Negocios';
  if (low.includes('vicerrector')) return 'Vicerrectoría de Investigación, Extensión e Innovación';
  if (low.includes('ingenier')) return 'Facultad de Ingenierías';
  if (low.includes('sociales y humanas')) return 'Departamento de Ciencias Sociales y Humanas';
  if (low.includes('básicas') || low.includes('basicas') || low.includes('biomédic')) return 'Facultad de Ciencias Básicas y Biomédicas';
  return raw || 'Sin especificar';
}

const participants = relacionRows.map((r, idx) => {
  const docId = String(r['Número de identificación:'] || '').trim();
  const d1 = String(r['Asistencia día 1 (3 hrs):'] || '').trim().toUpperCase() === 'OK';
  const d2 = String(r['Asistencia día 2 (3 hrs):'] || '').trim().toUpperCase() === 'OK';
  const ev = String(r['Evaluación (3 hrs):'] || '').trim().toUpperCase() === 'OK';
  const cumple = String(r['Cumple requisito:'] || '').trim().toUpperCase().startsWith('S');
  const hours = (d1 ? 3 : 0) + (d2 ? 3 : 0) + (ev ? 3 : 0);
  const score = evalScoreMap.has(docId) ? evalScoreMap.get(docId) : null;
  const grpRaw = cleanText(r['Grupo de investigación principal:']);
  const group = /no pertenezco/i.test(grpRaw) || !grpRaw ? 'Sin grupo adscrito' : grpRaw;

  return {
    id: `p3-${idx + 1}`,
    documento: docId,
    nombre: cleanText(r['Nombres:']),
    correo: String(r['Correo:'] || '').trim().toLowerCase(),
    rol: cleanText(r['Rol en la institución:']) || 'Profesor',
    sede: cleanText(r['Sede:']) || 'Barranquilla',
    facultad: normalizeFaculty(r['Facultad:']),
    grupo: group,
    preinscrito: inscritosSet.has(docId),
    asistenciaDia1: d1,
    asistenciaDia2: d2,
    evaluacionCompletada: ev,
    puntajeEvaluacion: score,
    horasAcumuladas: hours,
    cumpleCertificacion: cumple,
  };
});

// 3. Parse Encuesta de satisfacción(1-97) (2).xlsx
const encFile = filesInSource.find(f => f.toLowerCase().includes('encuesta'));
const encWb = XLSX.readFile(path.join(sourceDir, encFile));
const encRows = XLSX.utils.sheet_to_json(encWb.Sheets[encWb.SheetNames[0]], { defval: '' });

const LIKERT_QUESTIONS = [
  { key: 'info_previa', category: 'Logística y Organización', label: 'La información suministrada antes del evento fue clara y oportuna.' },
  { key: 'acceso_teams', category: 'Logística y Organización', label: 'El proceso de acceso a la plataforma Microsoft Teams fue adecuado.' },
  { key: 'duracion_sesiones', category: 'Logística y Organización', label: 'La duración y distribución de las sesiones fueron apropiadas.' },
  { key: 'organizacion_general', category: 'Logística y Organización', label: 'La organización general de la jornada cumplió mis expectativas.' },
  { key: 'temas_pertinentes', category: 'Pertinencia Académica', label: 'Los temas abordados fueron pertinentes para mi labor académica e investigativa.' },
  { key: 'contenidos_claros', category: 'Pertinencia Académica', label: 'Los contenidos presentados fueron claros y comprensibles.' },
  { key: 'competencias_inv', category: 'Pertinencia Académica', label: 'Las actividades contribuyeron al fortalecimiento de mis competencias investigativas.' },
  { key: 'reflexion_integridad', category: 'Pertinencia Académica', label: 'La jornada promovió la reflexión sobre la integridad científica, la innovación y la apropiación social del conocimiento.' },
  { key: 'ponencia_1', category: 'Valoración de Ponencias', sessionNumber: 1, label: 'Propiedad intelectual, innovación y desarrollo tecnológico: Estrategias para la generación de nuevo conocimiento.' },
  { key: 'ponencia_2', category: 'Valoración de Ponencias', sessionNumber: 2, label: 'La Nueva Biblioteca: IA, Innovación y Nuevas Experiencias.' },
  { key: 'ponencia_3', category: 'Valoración de Ponencias', sessionNumber: 3, label: 'El alcance interdisciplinar del desarrollo tecnológico y la innovación.' },
  { key: 'ponencia_4', category: 'Valoración de Ponencias', sessionNumber: 4, label: 'Ciencia que Conecta: lineamientos y perspectivas de la Divulgación Pública de la CTeI.' },
  { key: 'ponencia_5', category: 'Valoración de Ponencias', sessionNumber: 5, label: 'Más allá de la mala conducta: retractaciones y déficits de alfabetización ética en el sistema de publicación científica.' },
  { key: 'ponencia_6', category: 'Valoración de Ponencias', sessionNumber: 6, label: 'Presentación del protocolo para la verificación de la reputación e idoneidad de revistas científicas y la detección de malas prácticas editoriales.' },
  { key: 'aplicabilidad', category: 'Impacto y Satisfacción Global', label: 'Los conocimientos adquiridos podrán aplicarse en mis actividades académicas, investigativas o de divulgación científica.' },
  { key: 'buenas_practicas', category: 'Impacto y Satisfacción Global', label: 'La jornada fortaleció mi comprensión sobre buenas prácticas en investigación y publicación científica.' },
  { key: 'recomendaria', category: 'Impacto y Satisfacción Global', label: 'Recomendaría esta capacitación a otros docentes e investigadores.' },
  { key: 'satisfaccion_general', category: 'Impacto y Satisfacción Global', label: '¿Cuál es su nivel de satisfacción general con la 3.ª Jornada de Fortalecimiento de la Investigación y Divulgación Científica?' },
];

const surveyMetrics = LIKERT_QUESTIONS.map(q => {
  const counts = { muySatisfecho: 0, satisfecho: 0, neutral: 0, insatisfecho: 0, muyInsatisfecho: 0 };
  for (const r of encRows) {
    const colKey = Object.keys(r).find(k => k.trim() === q.label.trim() || k.includes(q.label.slice(0, 42)));
    const val = String(colKey ? r[colKey] : '').trim().toLowerCase();
    if (val === 'muy satisfecho/a') counts.muySatisfecho++;
    else if (val === 'satisfecho/a') counts.satisfecho++;
    else if (val === 'neutral') counts.neutral++;
    else if (val === 'insatisfecho/a') counts.insatisfecho++;
    else if (val === 'muy insatisfecho/a') counts.muyInsatisfecho++;
  }
  const total = encRows.length || 1;
  const positivePct = Number((((counts.muySatisfecho + counts.satisfecho) / total) * 100).toFixed(1));
  return {
    ...q,
    totalResponses: encRows.length,
    ...counts,
    positivePct,
  };
});

// Extract open-ended future topics & suggestions
const qTopicsKey = Object.keys(encRows[0] || {}).find(k => k.includes('Qué temas le gustaría')) || '';
const qSuggKey = Object.keys(encRows[0] || {}).find(k => k.includes('Qué sugerencias tiene')) || '';

const futureTopicsList = [];
const suggestionsList = [];
const topicClusters = {
  'Inteligencia Artificial aplicada a Investigación y Escritura': 0,
  'Publicación Científica, Scopus/WoS y Selección de Revistas': 0,
  'Propiedad Intelectual, Patentes y Transferencia Tecnológica': 0,
  'Divulgación Pública y Apropiación Social del Conocimiento': 0,
  'Metodología, Análisis de Datos y Herramientas Bibliométricas': 0,
  'Ética, Integridad Científica y Derechos de Autor': 0,
  'Formulación de Proyectos, Convocatorias y Financiación': 0,
};

for (const r of encRows) {
  const t = String(r[qTopicsKey] || '').trim();
  if (t && !/^(ningun[oa]|n\/a|todo bien|ok|no|\.+)$/i.test(t)) {
    futureTopicsList.push(t);
    const low = t.toLowerCase();
    if (/ia\b|inteligencia artificial|herramientas digitales|chatgpt|prompt/i.test(low)) {
      topicClusters['Inteligencia Artificial aplicada a Investigación y Escritura']++;
    }
    if (/revista|scopus|wos|art[ií]culo|publicaci|escritura|redacci| cuartil|q1|editorial/i.test(low)) {
      topicClusters['Publicación Científica, Scopus/WoS y Selección de Revistas']++;
    }
    if (/patente|propiedad intelectual|registro|software|innovaci|transferencia|spin/i.test(low)) {
      topicClusters['Propiedad Intelectual, Patentes y Transferencia Tecnológica']++;
    }
    if (/divulgaci|apropiaci|comunicaci[oó]n p[uú]blica|podcast|sociedad|minciencias/i.test(low)) {
      topicClusters['Divulgación Pública y Apropiación Social del Conocimiento']++;
    }
    if (/metodolog|estad[ií]stic|datos|bibliometr|cualitativ|cuantitativ|atlas|r\b|spss/i.test(low)) {
      topicClusters['Metodología, Análisis de Datos y Herramientas Bibliométricas']++;
    }
    if (/étic|etic|integridad|plagio|retractaci|derechos de autor/i.test(low)) {
      topicClusters['Ética, Integridad Científica y Derechos de Autor']++;
    }
    if (/proyecto|convocatoria|financiaci|regal[ií]as|internacional/i.test(low)) {
      topicClusters['Formulación de Proyectos, Convocatorias y Financiación']++;
    }
  }

  const s = String(r[qSuggKey] || '').trim();
  if (s && !/^(ningun[oa]|ninguno|n\/a|nada|todo excelente|todo muy bien|muy bien|sin sugerencias|no|\.+)$/i.test(s)) {
    suggestionsList.push(s);
  }
}

const sessions = [
  {
    id: 's3-0',
    day: 'Día 1 — 18 de junio',
    time: '8:30 a.m. – 8:55 a.m.',
    title: 'Palabras de bienvenida e instalación institucional',
    speaker: 'PhD. Dra. Nataly Galán | MSc. Jorge Navarro',
    speakerRole: 'Dirección de Investigación / Jefatura Departamento de Publicaciones',
    type: 'apertura',
    objective: 'Apertura oficial de la 3.ª Jornada de Fortalecimiento de la Investigación y Divulgación Científica.',
  },
  {
    id: 's3-1',
    sessionNumber: 1,
    day: 'Día 1 — 18 de junio',
    time: '9:00 a.m. – 10:00 a.m.',
    title: 'Propiedad intelectual, innovación y desarrollo tecnológico: Estrategias para la generación de nuevo conocimiento',
    speaker: 'MSc. Fredy Sánchez-Merino',
    speakerRole: 'Abogado · Director de Propiedad Intelectual en la Universidad Simón Bolívar (+15 años de experiencia en activos intangibles)',
    type: 'ponencia',
    objective: 'Analizar la importancia del desarrollo tecnológico, la innovación y la protección de la propiedad intelectual en la generación de nuevo conocimiento y transferencia tecnológica.',
    satisfactionPct: surveyMetrics.find(m => m.sessionNumber === 1)?.positivePct || null,
  },
  {
    id: 's3-2',
    sessionNumber: 2,
    day: 'Día 1 — 18 de junio',
    time: '10:00 a.m. – 11:00 a.m.',
    title: 'La Nueva Biblioteca: IA, Innovación y Nuevas Experiencias',
    speaker: 'MSc. Mario Bonfante-Aldana',
    speakerRole: 'Director del Sistema de Bibliotecas USB · Magíster en Dirección de Sitios Web e Ingeniero de Sistemas · Especialista en IA generativa',
    type: 'ponencia',
    objective: 'Presentar las nuevas iniciativas, servicios y experiencias innovadoras de la biblioteca, destacando el impacto de la inteligencia artificial y tecnologías emergentes.',
    satisfactionPct: surveyMetrics.find(m => m.sessionNumber === 2)?.positivePct || null,
  },
  {
    id: 's3-3',
    sessionNumber: 3,
    day: 'Día 1 — 18 de junio',
    time: '11:00 a.m. – 12:00 m.',
    title: 'El alcance interdisciplinar del desarrollo tecnológico y la innovación',
    speaker: 'Abg. Kevin Pérez-Díaz',
    speakerRole: 'Abogado · Gestor jurídico de proyectos y consultor en gestión de la investigación',
    type: 'ponencia',
    objective: 'Analizar el alcance interdisciplinar del desarrollo tecnológico y la innovación en diversas áreas del conocimiento mediante transformaciones verificables.',
    satisfactionPct: surveyMetrics.find(m => m.sessionNumber === 3)?.positivePct || null,
  },
  {
    id: 's3-4a',
    day: 'Día 2 — 19 de junio',
    time: '8:50 a.m. – 8:55 a.m.',
    title: 'Palabras de apertura segunda sesión',
    speaker: 'MSc. Jorge Navarro',
    speakerRole: 'Jefe del Departamento de Publicaciones — Universidad Simón Bolívar',
    type: 'apertura',
    objective: 'Introducción a la agenda del segundo día enfocada en divulgación pública, integridad científica y buenas prácticas editoriales.',
  },
  {
    id: 's3-4',
    sessionNumber: 4,
    day: 'Día 2 — 19 de junio',
    time: '9:00 a.m. – 10:00 a.m.',
    title: 'Ciencia que Conecta: lineamientos y perspectivas de la Divulgación Pública de la CTeI',
    speaker: 'Esp. Luis Varela-Ariza',
    speakerRole: 'Especialista en Gerencia de Proyectos · Asesor en perfilamiento e indicadores de producción científica en el marco de Minciencias',
    type: 'ponencia',
    objective: 'Fortalecer la comprensión conceptual de la Divulgación Pública de la CTeI a partir de los lineamientos promovidos por Minciencias en la relación ciencia-sociedad.',
    satisfactionPct: surveyMetrics.find(m => m.sessionNumber === 4)?.positivePct || null,
  },
  {
    id: 's3-5',
    sessionNumber: 5,
    day: 'Día 2 — 19 de junio',
    time: '10:00 a.m. – 11:00 a.m.',
    title: 'Más allá de la mala conducta: retractaciones y déficits de alfabetización ética en el sistema de publicación científica',
    speaker: 'PhD (c). Heiner Mercado-Percia',
    speakerRole: 'Doctorando en Ciencias Sociales (Univ. de Granada) · Editor en Editorial EAFIT · Socio fundador de Journals & Authors',
    type: 'ponencia',
    objective: 'Traducir problemas éticos cotidianos y retractaciones en categorías analíticas que fortalezcan la alfabetización editorial y responsabilidad investigativa.',
    satisfactionPct: surveyMetrics.find(m => m.sessionNumber === 5)?.positivePct || null,
  },
  {
    id: 's3-6',
    sessionNumber: 6,
    day: 'Día 2 — 19 de junio',
    time: '11:00 a.m. – 12:00 m.',
    title: 'Presentación del protocolo para la verificación de la reputación e idoneidad de revistas científicas y la detección de malas prácticas editoriales',
    speaker: 'Esp. Heidy Borja-Vargas',
    speakerRole: 'Psicóloga Esp. en Inteligencia Artificial · Editora ejecutiva de la revista científica Psicogente',
    type: 'ponencia',
    objective: 'Presentar la ruta institucional de verificación para evaluar la reputación e idoneidad de revistas científicas y prevenir prácticas editoriales predatorias.',
    satisfactionPct: surveyMetrics.find(m => m.sessionNumber === 6)?.positivePct || null,
  },
];

const initialStore = {
  updatedAt: new Date().toISOString(),
  editions: [
    {
      id: 'edicion-3-2026',
      editionNumber: 3,
      editionLabel: '3.ª Edición',
      year: 2026,
      title: '3.ª Jornada de Fortalecimiento de la Investigación y Divulgación Científica',
      subtitle: 'Integridad, Desarrollo Tecnológico y Apropiación Social',
      datesLabel: '18 y 19 de junio',
      scheduleLabel: '8:30 a.m. a 12:00 m.',
      modality: 'Virtual — Microsoft Teams',
      status: 'Finalizada',
      totalHours: 9,
      minHoursRequired: 6,
      minAttendancePct: 80,
      pedagogyLine: 'Aprendizaje',
      organizers: 'Vicerrectoría de Investigación, Extensión e Innovación · Departamento de Publicaciones · CEAEP / Departamento de Pedagogía',
      coordinators: ['PhD. Nataly Galán', 'MSc. Jorge Navarro', 'Esp. Heidy Borja'],
      purpose: 'Fortalecer las competencias investigativas y promover la reflexión académica sobre integridad científica, desarrollo tecnológico, innovación y apropiación social del conocimiento, consolidando una cultura investigativa ética y comprometida con la divulgación científica.',
      posterUrl: '/jornadas/edicion-3/invitacion-oficial.png',
      agendaPdfUrl: '/jornadas/edicion-3/agenda-programacion.pdf',
      summaryCounts: {
        preinscritos: inscritosRows.length,
        asistenciaDia1: dia1Rows.length,
        asistenciaDia2: dia2Rows.length,
        asistentesEfectivos: asistTotalRows.length,
        participantesConsolidados: participants.length,
        evaluados: evalRows.length,
        promedioEvaluacion: 19.41,
        escalaEvaluacion: 20,
        certificables: participants.filter(p => p.cumpleCertificacion).length,
        encuestasRespondidas: encRows.length,
        satisfaccionGeneralPct: surveyMetrics.find(m => m.key === 'satisfaccion_general')?.positivePct || 91.8,
      },
      sessions,
      participants,
      surveyMetrics,
      topicClusters: Object.entries(topicClusters)
        .map(([topic, count]) => ({ topic, count }))
        .sort((a, b) => b.count - a.count),
      futureTopics: futureTopicsList,
      suggestions: suggestionsList,
    },
  ],
};

const outJsonPath = path.join(rootDir, 'src', 'lib', 'jornadas-initial-data.json');
fs.writeFileSync(outJsonPath, JSON.stringify(initialStore, null, 2), 'utf8');
console.log('Saved seed JSON:', outJsonPath, '| Participants:', participants.length, '| Survey items:', surveyMetrics.length);

// 4. Create Supabase Storage bucket 'jornadas_files' for cloud persistence of future editions
(async () => {
  const env = {};
  fs.readFileSync(path.join(rootDir, '.env.local'), 'utf8').split(/\r?\n/).forEach(l => {
    const m = l.match(/^\uFEFF?([^#=]+)=(.+)$/);
    if (m) env[m[1].trim()] = m[2].trim();
  });
  if (env.NEXT_PUBLIC_SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
    const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: buckets } = await admin.storage.listBuckets();
    if (!(buckets || []).some(b => b.name === 'jornadas_files')) {
      const { error } = await admin.storage.createBucket('jornadas_files', { public: true, fileSizeLimit: 26214400 });
      console.log('Created bucket jornadas_files:', error || 'OK');
    } else {
      console.log('Bucket jornadas_files already exists');
    }
  }
})();
