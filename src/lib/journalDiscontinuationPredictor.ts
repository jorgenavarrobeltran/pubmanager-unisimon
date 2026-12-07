import {
  OFFICIAL_UNISIMON_FACULTIES,
  normalizeUnisimonFaculty,
  type OfficialUnisimonFaculty,
} from './unisimonFaculties';

export type PredictiveRiskTier =
  | 'VERDE_SEGURA'
  | 'NIVEL_X_OBSERVACION'
  | 'ROJO_CRITICO_O_DESCONTINUADA';

export interface PredictiveRiskFactor {
  key:
    | 'coverage_tracker'
    | 'volume_surge'
    | 'peer_performance'
    | 'scope_coherence'
    | 'governance_concentration';
  label: string;
  methodologyRef: string;
  status: 'ok' | 'warning' | 'danger' | 'neutral';
  pointsAdded: number;
  maxPoints: number;
  metricValue: string;
  explanation: string;
}

export interface JournalPredictiveRiskResult {
  score: number; // 0..100
  tier: PredictiveRiskTier;
  tierLabel: string; // 'Nivel Verde · Cobertura Sólida' | 'Nivel X · En Observación Preventiva' | 'Riesgo Crítico / Excluida de Scopus'
  summaryVerdict: string;
  volumeSurgeRatio: number | null; // totalDocsYear / (totalDocs3Years / 3)
  scopeMismatch: boolean;
  factors: PredictiveRiskFactor[];
}

export interface JournalDiscontinuationRiskInput {
  inScopus: boolean;
  scopusActive: boolean;
  discontinuedReason?: string | null;
  hijackAlert?: string | null;
  quartile?: string | null;
  bestPercentile?: number | null;
  citeScoreCurrent?: number | null;
  citeScoreTracker?: number | null;
  /**
   * Indica si se consultó en vivo la API Serial Title de Elsevier para verificar CiteScore Tracker.
   * Por defecto es `true`. Cuando se evalúa en lote desde el catálogo offline SCImago (`false`),
   * no se penaliza la ausencia del campo `citeScoreTracker` en fuentes activas.
   */
  trackerCheckedLive?: boolean;
  totalDocsYear?: number | null;
  totalDocs3Years?: number | null;
  publisher?: string | null;
  inDoaj?: boolean;
  openAccess?: boolean;
  openAccessDiamond?: boolean;
  subjectAreaNames?: string[];
  targetFaculty?: string | null;
  unisimonDocsRecent?: number | null;
}

type CanonicalQuartile = 'Q1' | 'Q2' | 'Q3' | 'Q4' | 'S/C';

const OFFICIAL_FACULTY_SET = new Set<string>(OFFICIAL_UNISIMON_FACULTIES);

const FACULTY_SCOPE_KEYWORDS: Record<OfficialUnisimonFaculty, readonly string[]> = {
  'Ciencias de la Salud': [
    'medicine',
    'nursing',
    'health',
    'public health',
    'dentistry',
    'pharmacology',
    'psychology',
    'neuroscience',
    'clinical',
    'psychiatry',
    'rehabilitation',
    'epidemiology',
    'genetics',
    'biochemistry',
    'immunology',
    // Especialidades clínicas ASJC / SCImago cuyo nombre no siempre incluye "medicine"
    'cardiology',
    'oncology',
    'endocrinology',
    'diabetes',
    'metabolism',
    'pediatrics',
    'perinatology',
    'obstetrics',
    'gynecology',
    'surgery',
    'dermatology',
    'neurology',
    'infectious diseases',
    'gastroenterology',
    'hepatology',
    'hematology',
    'nephrology',
    'ophthalmology',
    'orthopedics',
    'otorhinolaryngology',
    'pathology',
    'radiology',
    'urology',
    'anesthesiology',
    'physiology',
    'toxicology',
    'nutrition',
    'dietetics',
    'geriatrics',
    'gerontology',
    'medical',
    'biomedical',
    'physical therapy',
    'optometry',
    'pharmacy',
    'pharmaceutical',
    'virology',
    'microbiology',
    'parasitology',
    'medicina',
    'salud',
    'enfermeria',
  ],
  'Ciencias Básicas y Biomédicas': [
    'biochemistry',
    'genetics',
    'molecular',
    'biology',
    'chemistry',
    'physics',
    'mathematics',
    'microbiology',
    'immunology',
    'neuroscience',
    'environmental',
    'agricultural',
    'materials',
    'pharmacology',
    'medicine',
    // Subcategorías ASJC / SCImago de ciencias básicas y de la vida
    'biotechnology',
    'cancer research',
    'physiology',
    'toxicology',
    'virology',
    'parasitology',
    'ecology',
    'evolution',
    'biodiversity',
    'plant science',
    'agronomy',
    'animal science',
    'aquatic',
    'forestry',
    'food science',
    'insect',
    'soil science',
    'spectroscopy',
    'catalysis',
    'colloid',
    'electrochemistry',
    'surfaces',
    'condensed matter',
    'optics',
    'acoustics',
    'astronomy',
    'algebra',
    'geometry',
    'analysis',
    'statistics',
    'probability',
    'biomedical',
    'biophysics',
    'bioinformatics',
    'earth and planetary',
    'geology',
    'oceanography',
    'atmospheric',
    'water science',
    'biologia',
    'quimica',
    'fisica',
    'matematicas',
  ],
  'Facultad de Ingenierías': [
    'engineering',
    'computer',
    'energy',
    'materials',
    'mathematics',
    'decision sciences',
    'chemical',
    'industrial',
    'software',
    'artificial intelligence',
    'networks',
    'environmental',
    'physics',
    // Subcategorías ASJC / SCImago de ingeniería y tecnologías
    'information systems',
    'hardware',
    'architecture',
    'signal processing',
    'computational',
    'control and systems',
    'control and optimization',
    'electrical',
    'electronic',
    'mechanical',
    'civil',
    'structural',
    'automotive',
    'aerospace',
    'manufacturing',
    'safety, risk, reliability',
    'media technology',
    'building and construction',
    'transportation',
    'fuel',
    'renewable',
    'sustainability',
    'polymers',
    'ceramics',
    'metals and alloys',
    'nanoscience',
    'nanotechnology',
    'biomaterials',
    'statistics',
    'probability',
    'operations research',
    'management science',
    'instrumentation',
    'robotics',
    'automation',
    'telecommunications',
    'data science',
    'pollution',
    'waste management',
    'water science',
    'ingenieria',
    'sistemas',
  ],
  'Administración y Negocios': [
    'business',
    'management',
    'accounting',
    'economics',
    'econometrics',
    'finance',
    'decision sciences',
    'social sciences',
    'marketing',
    'tourism',
    'industrial',
    'strategy',
    // Subcategorías ASJC / SCImago de negocios y economía
    'organizational',
    'human resource',
    'leadership',
    'innovation',
    'industrial relations',
    'public administration',
    'operations research',
    'statistics',
    'development',
    'trade',
    'hospitality',
    'logistics',
    'supply chain',
    'entrepreneurship',
    'banking',
    'urban studies',
    'geography, planning',
    'sustainability',
    'administracion',
    'negocios',
    'economia',
    'contabilidad',
  ],
  'Ciencias Jurídicas y Sociales': [
    'social sciences',
    'law',
    'psychology',
    'political',
    'sociology',
    'education',
    'arts and humanities',
    'philosophy',
    'communication',
    'public administration',
    'criminology',
    'gender',
    'development',
    // Subcategorías ASJC / SCImago de ciencias jurídicas y sociales
    'international relations',
    'human rights',
    'legal',
    'justice',
    'anthropology',
    'cultural',
    'demography',
    'urban studies',
    'geography, planning',
    'life-span',
    'social work',
    'neuropsychology',
    'history',
    'linguistics',
    'public policy',
    'migration',
    'derecho',
    'juridic',
    'psicologia',
    'ciencias sociales',
  ],
  'Departamento de Ciencias Sociales y Humanas': [
    'social sciences',
    'psychology',
    'arts and humanities',
    'education',
    'philosophy',
    'linguistics',
    'language',
    'communication',
    'history',
    'cultural',
    'anthropology',
    // Subcategorías ASJC / SCImago de humanidades y estudios sociales
    'sociology',
    'literature',
    'literary',
    'visual arts',
    'performing arts',
    'music',
    'classics',
    'religious',
    'gender',
    'development',
    'life-span',
    'human factors',
    'media',
    'library and information',
    'humanidades',
    'educacion',
    'filosofia',
  ],
};

const UNIVERSITY_OR_SOCIETY_PATTERNS: readonly string[] = [
  'universit',
  'universidad',
  'oxford',
  'cambridge',
  'society',
  'association',
  'academy',
  'ieee',
  'american',
  'royal',
  'instituto',
];

const CONSOLIDATED_PUBLISHER_PATTERNS: readonly string[] = [
  'elsevier',
  'springer',
  'biomed central',
  'wiley',
  'blackwell',
  'taylor & francis',
  'taylor and francis',
  'routledge',
  'sage',
  'nature',
  'palgrave',
  'iop',
  'frontiers',
  'mdpi',
  'plos',
  'public library of science',
  'bmj',
  'lippincott',
  'wolters kluwer',
  'emerald',
  'acm',
  'acs',
  'rsc',
];

function normalizeAscii(raw?: string | null): string {
  if (!raw) return '';
  return String(raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function toFiniteNumber(val?: number | null): number | null {
  if (val == null) return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

function resolveCanonicalQuartile(
  rawQuartile?: string | null,
  bestPercentile?: number | null
): CanonicalQuartile {
  const q = (rawQuartile || '').trim().toUpperCase();
  if (q === 'Q1' || q === 'Q2' || q === 'Q3' || q === 'Q4') {
    return q;
  }
  if (q === 'S/C' || q === 'SIN CUARTIL' || q === 'SIN_CUARTIL' || q === 'SC') {
    return 'S/C';
  }
  if (bestPercentile != null) {
    if (bestPercentile >= 75) return 'Q1';
    if (bestPercentile >= 50) return 'Q2';
    if (bestPercentile >= 25) return 'Q3';
    return 'Q4';
  }
  return 'S/C';
}

function isMultidisciplinaryCategory(normCat: string): boolean {
  return normCat === 'multidisciplinary' || normCat.startsWith('multidisciplinary ');
}

function isClosedClinicalCategory(normCat: string): boolean {
  if (normCat.includes('engineering') || normCat.includes('social science')) {
    return false;
  }
  return /\b(dentistry|oral surgery|prosthodont|orthodont|periodont|endodont|surgery|obstetrics|gynecology|urology|ophthalmology|otorhinolaryngology|dermatology|anesthesiology)\b/.test(
    normCat
  );
}

function isClosedHumanitiesOrArcheoCategory(normCat: string): boolean {
  if (
    normCat.includes('medicine') ||
    normCat.includes('health') ||
    normCat.includes('medical') ||
    normCat.includes('psychology') ||
    normCat.includes('nursing')
  ) {
    return false;
  }
  return /\b(archeology|archaeology|visual arts|performing arts|history|classics|literature|literary|numismatics|museology|conservation)\b/.test(
    normCat
  );
}

function resolveCanonicalTargetFaculty(
  rawFaculty?: string | null
): OfficialUnisimonFaculty | null {
  if (!rawFaculty || !rawFaculty.trim()) return null;
  const normalized = normalizeUnisimonFaculty(rawFaculty, '', { fallback: '' });
  if (OFFICIAL_FACULTY_SET.has(normalized)) {
    return normalized as OfficialUnisimonFaculty;
  }
  return null;
}

export function computeJournalDiscontinuationRisk(
  input: JournalDiscontinuationRiskInput
): JournalPredictiveRiskResult {
  const inScopus = Boolean(input.inScopus);
  const scopusActive = Boolean(input.scopusActive);
  const discontinuedReason = input.discontinuedReason?.trim() || null;
  const hijackAlert = input.hijackAlert?.trim() || null;
  const isBlockedOrDiscontinued = !inScopus || !scopusActive || Boolean(discontinuedReason);

  const bestPercentile = toFiniteNumber(input.bestPercentile);
  const citeScoreCurrent = toFiniteNumber(input.citeScoreCurrent);
  const citeScoreTracker = toFiniteNumber(input.citeScoreTracker);
  const trackerCheckedLive = input.trackerCheckedLive ?? true;
  const totalDocsYear = toFiniteNumber(input.totalDocsYear);
  const totalDocs3Years = toFiniteNumber(input.totalDocs3Years);
  const unisimonDocsRecent = toFiniteNumber(input.unisimonDocsRecent);
  const effectiveQuartile = resolveCanonicalQuartile(input.quartile, bestPercentile);

  // 1. COVERAGE & CITESCORE TRACKER (Elsevier CSAB)
  let covStatus: PredictiveRiskFactor['status'] = 'ok';
  let covPoints = 0;
  const covMaxPoints = isBlockedOrDiscontinued ? 100 : 25;
  let covMetric = 'Cobertura activa';
  let covExplanation =
    'La fuente mantiene indexación seriada vigente en Scopus sin alertas de suspensión CSAB.';

  if (isBlockedOrDiscontinued) {
    covStatus = 'danger';
    covPoints = 100;
    covMetric = !inScopus ? 'No indexada en Scopus' : 'Cobertura descontinuada / inactiva';
    const reasonText =
      discontinuedReason ||
      (!inScopus
        ? 'Fuente fuera del índice oficial Scopus.'
        : 'Cobertura cancelada o suspendida por reevaluación CSAB.');
    covExplanation = hijackAlert ? `${reasonText} ${hijackAlert}` : reasonText;
  } else if (hijackAlert) {
    covStatus = 'danger';
    covPoints = 25;
    covMetric = 'Alerta de clonación (Hijacked)';
    covExplanation = hijackAlert;
  } else if (
    citeScoreTracker != null &&
    citeScoreCurrent != null &&
    citeScoreCurrent > 0
  ) {
    if (citeScoreTracker < citeScoreCurrent * 0.7) {
      const dropPct = Math.round((1 - citeScoreTracker / citeScoreCurrent) * 100);
      covStatus = 'warning';
      covPoints = 15;
      covMetric = `Tracker ${citeScoreTracker.toFixed(1)} vs. CiteScore ${citeScoreCurrent.toFixed(1)} (-${dropPct}%)`;
      covExplanation =
        'Caída superior al 30 % en el CiteScore Tracker mensual frente al CiteScore vigente; posible contracción abrupta de impacto o dilución por volumen.';
    } else {
      covStatus = 'ok';
      covPoints = 0;
      covMetric = `CiteScore ${citeScoreCurrent.toFixed(1)} · Tracker ${citeScoreTracker.toFixed(1)}`;
      covExplanation =
        'CiteScore Tracker mensual activo y estable respecto al cierre anual de Scopus.';
    }
  } else if (citeScoreTracker != null) {
    covStatus = 'ok';
    covPoints = 0;
    covMetric = `Tracker activo (${citeScoreTracker.toFixed(1)})`;
    covExplanation =
      'Fuente con CiteScore Tracker mensual vigente en Scopus.';
  } else if (trackerCheckedLive) {
    covStatus = 'warning';
    covPoints = 10;
    covMetric = 'Activa sin CiteScore Tracker aún';
    covExplanation =
      'La revista figura activa en Scopus pero aún no consolida CiteScore Tracker mensual (admisión reciente o ventana de transición métrica).';
  } else {
    covStatus = 'ok';
    covPoints = 0;
    covMetric = 'Activa en catálogo Scopus / SCImago';
    covExplanation =
      'Cobertura vigente confirmada en el catálogo maestro institucional (sin reporte de exclusión en el escudo CSAB).';
  }

  const coverageFactor: PredictiveRiskFactor = {
    key: 'coverage_tracker',
    label: 'Cobertura Scopus y CiteScore Tracker',
    methodologyRef: 'Elsevier CSAB / CiteScore Tracker',
    status: covStatus,
    pointsAdded: covPoints,
    maxPoints: covMaxPoints,
    metricValue: covMetric,
    explanation: covExplanation,
  };

  // 2. VOLUME SURGE (Algoritmo Radar · Hanson et al. 2024)
  const avgPrev =
    totalDocs3Years != null && totalDocs3Years > 0 ? totalDocs3Years / 3 : null;
  const volumeSurgeRatio =
    avgPrev != null && totalDocsYear != null
      ? Number((totalDocsYear / avgPrev).toFixed(2))
      : null;

  let volStatus: PredictiveRiskFactor['status'] = 'neutral';
  let volPoints = 0;
  let volMetric = 'Sin serie trienal SCImago';
  let volExplanation =
    'No se dispone de serie trienal de documentos en SCImago para contrastar inflación anual de artículos.';

  if (volumeSurgeRatio != null && totalDocsYear != null) {
    const avgRounded = Math.round(avgPrev ?? 0);
    if (totalDocsYear >= 60 && volumeSurgeRatio >= 2.3) {
      volStatus = 'danger';
      volPoints = 30;
      volMetric = `${volumeSurgeRatio.toFixed(2)}x (${totalDocsYear} vs. prom. ${avgRounded}/año)`;
      volExplanation =
        'Explosión de volumen >= 2,3x con >= 60 artículos/año: patrón crítico de inflación editorial o proliferación de Special Issues vigilado por Scopus Radar.';
    } else if (totalDocsYear >= 60 && volumeSurgeRatio >= 1.65) {
      volStatus = 'warning';
      volPoints = 16;
      volMetric = `${volumeSurgeRatio.toFixed(2)}x (${totalDocsYear} vs. prom. ${avgRounded}/año)`;
      volExplanation =
        'Expansión acelerada >= 1,65x respecto al promedio trienal previo; verificar que no corresponda a números especiales masivos.';
    } else {
      volStatus = 'ok';
      volPoints = 0;
      volMetric = `${volumeSurgeRatio.toFixed(2)}x (${totalDocsYear} docs/año)`;
      volExplanation =
        'Ritmo de publicación anual coherente con su capacidad editorial histórica de los últimos 3 años.';
    }
  }

  const volumeFactor: PredictiveRiskFactor = {
    key: 'volume_surge',
    label: 'Inflación de Volumen Anual (Volume Surge)',
    methodologyRef: 'Algoritmo Radar · Hanson et al. (2024)',
    status: volStatus,
    pointsAdded: volPoints,
    maxPoints: 30,
    metricValue: volMetric,
    explanation: volExplanation,
  };

  // 3. PEER PERFORMANCE (Regla CSAB <= 50% de pares por 2 años)
  let peerStatus: PredictiveRiskFactor['status'] = 'ok';
  let peerPoints = 0;
  const pctSuffix =
    bestPercentile != null ? ` · Percentil ${Math.round(bestPercentile)}` : '';
  let peerMetric = `${effectiveQuartile}${pctSuffix}`;
  let peerExplanation =
    'Ubicación sólida en la mitad superior de su categoría temática frente a revistas pares.';

  if ((bestPercentile != null && bestPercentile < 15) || effectiveQuartile === 'S/C') {
    peerStatus = 'danger';
    peerPoints = 20;
    peerMetric =
      effectiveQuartile === 'S/C' && bestPercentile == null
        ? 'Sin cuartil vigente (S/C)'
        : `${effectiveQuartile}${pctSuffix} (< P15 crítico)`;
    peerExplanation =
      'Desempeño muy por debajo del benchmark CSAB (<= 50 % de impacto frente a pares); alta exposición a reevaluación por Outlier Underperformance.';
  } else if ((bestPercentile != null && bestPercentile < 30) || effectiveQuartile === 'Q4') {
    peerStatus = 'warning';
    peerPoints = 12;
    peerMetric = `${effectiveQuartile}${pctSuffix}`;
    peerExplanation =
      'Ubicada en Q4 / tercio inferior de citación frente a sus pares; requiere vigilancia de permanencia bajo la regla bianual CSAB.';
  } else if (effectiveQuartile === 'Q3') {
    peerStatus = 'ok';
    peerPoints = 5;
    peerMetric = `Q3${pctSuffix}`;
    peerExplanation =
      'Desempeño intermedio (Q3); riesgo moderado-bajo siempre que conserve coherencia temática y estabilidad editorial.';
  }

  const peerFactor: PredictiveRiskFactor = {
    key: 'peer_performance',
    label: 'Desempeño Relativo frente a Pares',
    methodologyRef: 'Benchmark CSAB <=50% Pares',
    status: peerStatus,
    pointsAdded: peerPoints,
    maxPoints: 20,
    metricValue: peerMetric,
    explanation: peerExplanation,
  };

  // 4. SCOPE COHERENCE (Scope Drift ASJC vs. Facultad Unisimón)
  const canonicalFaculty = resolveCanonicalTargetFaculty(input.targetFaculty);
  const rawSubjectNames = (input.subjectAreaNames || [])
    .map((s) => String(s || '').trim())
    .filter((s) => s.length > 0 && !/^Categor[ií]a\s+\d+$/i.test(s));
  const normCategories = rawSubjectNames.map((s) => normalizeAscii(s)).filter(Boolean);
  const hasMultidisciplinary = normCategories.some((c) => isMultidisciplinaryCategory(c));
  const nonMultiCats = normCategories.filter((c) => !isMultidisciplinaryCategory(c));

  let scopeMismatch = false;
  let scopeStatus: PredictiveRiskFactor['status'] = 'neutral';
  let scopePoints = 0;
  let scopeMetric = 'Seleccione facultad para validar';
  let scopeExplanation =
    'Seleccione la facultad del manuscrito para verificar coherencia entre las áreas ASJC de la revista y la disciplina del autor.';

  if (canonicalFaculty) {
    if (normCategories.length === 0) {
      scopeStatus = 'neutral';
      scopePoints = 0;
      scopeMetric = 'Sin categorías ASJC disponibles';
      scopeExplanation =
        'No se reportaron subcategorías temáticas ASJC/SCImago para contrastar contra la facultad seleccionada.';
    } else if (hasMultidisciplinary && nonMultiCats.length === 0) {
      scopeStatus = 'ok';
      scopePoints = 0;
      scopeMetric = `Multidisciplinar · Compatible con ${canonicalFaculty}`;
      scopeExplanation =
        'Revista clasificada oficialmente en Multidisciplinary (ASJC 1000), apta para manuscritos transversales de cualquier facultad.';
    } else if (hasMultidisciplinary) {
      scopeStatus = 'ok';
      scopePoints = 0;
      scopeMetric = `Multidisciplinar (${rawSubjectNames.slice(0, 2).join(', ')})`;
      scopeExplanation =
        'La fuente incluye alcance multidisciplinar acreditado en Scopus/SCImago sin alerta de desviación temática.';
    } else {
      const closedClinicalTrap =
        canonicalFaculty !== 'Ciencias de la Salud' &&
        nonMultiCats.length > 0 &&
        nonMultiCats.every((c) => isClosedClinicalCategory(c));

      const closedHumanitiesArcheoTrap =
        canonicalFaculty === 'Ciencias de la Salud' &&
        nonMultiCats.length > 0 &&
        nonMultiCats.every((c) => isClosedHumanitiesOrArcheoCategory(c));

      const expectedKeywords = FACULTY_SCOPE_KEYWORDS[canonicalFaculty];
      const hasKeywordMatch = nonMultiCats.some((cat) =>
        expectedKeywords.some((kw) => cat.includes(kw))
      );

      if (closedClinicalTrap || closedHumanitiesArcheoTrap || !hasKeywordMatch) {
        scopeMismatch = true;
        scopeStatus = 'danger';
        scopePoints = 25;
        const sampleCats = rawSubjectNames.slice(0, 2).join(' · ');
        scopeMetric = `Desalineada (${sampleCats})`;
        scopeExplanation = closedClinicalTrap
          ? `Alerta anti-Scope Drift: todas las categorías (${sampleCats}) son clínicas cerradas (ej. Odontología/Cirugía) pero la facultad seleccionada es ${canonicalFaculty}.`
          : closedHumanitiesArcheoTrap
            ? `Alerta anti-Scope Drift: la revista pertenece exclusivamente a Arqueología/Historia/Humanidades (${sampleCats}), incompatible con manuscritos clínicos de ${canonicalFaculty}.`
            : `Las áreas temáticas de la revista (${sampleCats}) no guardan correspondencia con las líneas ASJC esperadas para ${canonicalFaculty}; publicar fuera de alcance es causal prioritaria de descontinuación CSAB.`;
      } else {
        scopeMismatch = false;
        scopeStatus = 'ok';
        scopePoints = 0;
        scopeMetric = `Alineada (${rawSubjectNames.slice(0, 2).join(' · ')})`;
        scopeExplanation = `Categorías ASJC/SCImago coherentes con el perfil disciplinar de ${canonicalFaculty}.`;
      }
    }
  }

  const scopeFactor: PredictiveRiskFactor = {
    key: 'scope_coherence',
    label: 'Coherencia Temática ASJC vs. Facultad',
    methodologyRef: 'Scope Drift ASJC vs. Facultad',
    status: scopeStatus,
    pointsAdded: scopePoints,
    maxPoints: 25,
    metricValue: scopeMetric,
    explanation: scopeExplanation,
  };

  // 5. GOVERNANCE & INSTITUTIONAL CONCENTRATION (Norwegian Register Level X)
  const normPublisher = normalizeAscii(input.publisher);
  const isUniversityOrSociety =
    normPublisher.length > 0 &&
    UNIVERSITY_OR_SOCIETY_PATTERNS.some((p) => normPublisher.includes(p));
  const isConsolidatedPublisher =
    normPublisher.length > 0 &&
    CONSOLIDATED_PUBLISHER_PATTERNS.some((p) => normPublisher.includes(p));
  const isDiamondOa = Boolean(input.openAccessDiamond);
  const hasConsolidatedBacking =
    isUniversityOrSociety || isConsolidatedPublisher || isDiamondOa;

  const chargesUnbackedApc =
    !hasConsolidatedBacking &&
    Boolean(input.openAccess) &&
    !isDiamondOa &&
    !input.inDoaj;

  let govRawPoints = 0;
  const govReasons: string[] = [];

  if (chargesUnbackedApc) {
    govRawPoints += 12;
    govReasons.push(
      'editorial de acceso abierto sin registro DOAJ ni respaldo universitario/sello auditado'
    );
  }

  const recentCount = unisimonDocsRecent ?? 0;
  const isQ3Q4OrSc =
    effectiveQuartile === 'Q3' ||
    effectiveQuartile === 'Q4' ||
    effectiveQuartile === 'S/C';

  if (recentCount >= 20 && isQ3Q4OrSc) {
    govRawPoints += 12;
    govReasons.push(
      `sobreconcentración institucional (${recentCount} artículos Unisimón 2023–2026 en fuente ${effectiveQuartile})`
    );
  } else if (recentCount >= 10 && effectiveQuartile === 'Q4') {
    govRawPoints += 8;
    govReasons.push(
      `concentración elevada (${recentCount} artículos Unisimón 2023–2026 en cuartil Q4)`
    );
  }

  const govPoints = Math.min(20, govRawPoints);
  let govStatus: PredictiveRiskFactor['status'] = 'ok';
  if (govPoints >= 16 || (recentCount >= 20 && isQ3Q4OrSc)) {
    govStatus = 'danger';
  } else if (govPoints > 0) {
    govStatus = 'warning';
  } else if (!normPublisher && unisimonDocsRecent == null) {
    govStatus = 'neutral';
  }

  const backingLabel = isDiamondOa
    ? 'Acceso Abierto Diamante'
    : isUniversityOrSociety
      ? 'Prensa universitaria / Sociedad científica'
      : isConsolidatedPublisher
        ? 'Sello editorial auditado'
        : input.inDoaj
          ? 'Indexada en DOAJ'
          : normPublisher
            ? 'Editorial independiente'
            : 'Editorial sin verificar';

  const govMetric =
    unisimonDocsRecent != null && unisimonDocsRecent > 0
      ? `${backingLabel} · ${unisimonDocsRecent} docs USB (2023–26)`
      : backingLabel;

  const govExplanation =
    govReasons.length > 0
      ? `Señal preventiva Nivel X: ${govReasons.join(' y ')}.`
      : hasConsolidatedBacking
        ? 'Respaldo editorial reconocido (universidad, sociedad científica, sello internacional auditado o modelo Diamante) sin sobreconcentración riesgosa.'
        : 'Sin alertas de cobro APC no auditado ni sobreconcentración institucional en cuartiles bajos.';

  const governanceFactor: PredictiveRiskFactor = {
    key: 'governance_concentration',
    label: 'Gobernanza Editorial y Concentración',
    methodologyRef: 'Registro Noruego Nivel X · Gobernanza',
    status: govStatus,
    pointsAdded: govPoints,
    maxPoints: 20,
    metricValue: govMetric,
    explanation: govExplanation,
  };

  const factors: PredictiveRiskFactor[] = [
    coverageFactor,
    volumeFactor,
    peerFactor,
    scopeFactor,
    governanceFactor,
  ];

  const summedPoints = factors.reduce((acc, f) => acc + f.pointsAdded, 0);
  const score = isBlockedOrDiscontinued
    ? 100
    : Math.min(100, Math.max(0, summedPoints));

  let tier: PredictiveRiskTier;
  let tierLabel: string;
  if (!inScopus || !scopusActive || score >= 65) {
    tier = 'ROJO_CRITICO_O_DESCONTINUADA';
    tierLabel = 'Riesgo Crítico / Excluida de Scopus';
  } else if (score >= 30) {
    tier = 'NIVEL_X_OBSERVACION';
    tierLabel = 'Nivel X · En Observación Preventiva';
  } else {
    tier = 'VERDE_SEGURA';
    tierLabel = 'Nivel Verde · Cobertura Sólida';
  }

  let summaryVerdict: string;
  if (isBlockedOrDiscontinued) {
    summaryVerdict = !inScopus
      ? 'Fuente sin indexación activa en Scopus: bloqueada preventivamente para solicitudes de Pago APC y Traducción institucional.'
      : 'Revista con cobertura descontinuada o inactiva en Scopus: cualquier artículo publicado tras la fecha de corte queda fuera del índice (Out of Scope).';
  } else if (tier === 'ROJO_CRITICO_O_DESCONTINUADA') {
    const activeRedFlags = factors
      .filter((f) => f.pointsAdded > 0)
      .map((f) => f.label.toLowerCase());
    summaryVerdict = `Riesgo crítico de reevaluación CSAB (${score}/100) por convergencia en ${activeRedFlags.join(', ')}. Se recomienda abstenerse de comprometer recursos APC.`;
  } else if (tier === 'NIVEL_X_OBSERVACION') {
    const watchFlags = factors
      .filter((f) => f.pointsAdded > 0)
      .map((f) => f.label.toLowerCase());
    summaryVerdict = `Clasificación preventiva Nivel X (${score}/100): atención en ${watchFlags.join(', ')}. Postular únicamente en números regulares tras validar rigor de arbitraje por pares.`;
  } else {
    summaryVerdict = `Cobertura sólida en Scopus (${score}/100): métricas estables frente a pares, volumen editorial controlado y gobernanza adecuada.`;
  }

  return {
    score,
    tier,
    tierLabel,
    summaryVerdict,
    volumeSurgeRatio,
    scopeMismatch,
    factors,
  };
}
