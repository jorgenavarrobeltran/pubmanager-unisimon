/**
 * Motor de Clasificación y Conciliación Bilingüe (ES ↔ EN) para Traducciones ENAGO
 * Frente 2 — Auditoría y Retorno Institucional (`/auditoria-retorno`)
 *
 * Cruza encargos nominales de `translation_orders` (en español o borrador en inglés)
 * contra las publicaciones indexadas del mismo investigador en `scopus_institutional_publications`,
 * contemplando traducción académica multidisciplinar, raíces grecolatinas/cognados científicos,
 * rescate en `abstract_text` + `auth_keywords` (términos recortados en evaluación por pares)
 * y sugerencias semánticas persistidas por Gemini (`payload.ai_scopus_suggestion`).
 */

export type TranslationAuditScope =
  | 'MANUSCRITO_DOCENTE'
  | 'PROPIA_REVISTA_OJS'
  | 'DOCUMENTO_INSTITUCIONAL'
  | 'HISTORICO_SIN_TITULO';

export type BilingualConfidenceTier = 'ALTA' | 'PROBABLE' | 'BAJA';

export interface ConfirmedScopusMeta {
  eid: string;
  doi: string | null;
  title: string;
  journal: string;
  year: number;
  quartile: string;
  citations: number;
}

export interface TranslationAuditReconciliationPayload {
  status?: string | null;
  unlinked?: boolean;
  scopeOverride?: TranslationAuditScope | string | null;
  trackingStatus?: string | null;
  scopusEid?: string | null;
  reportedDoi?: string | null;
  notes?: string | null;
  confirmedScopus?: ConfirmedScopusMeta | null;
  confirmedBy?: string | null;
  confirmedAt?: string | null;
  updatedBy?: string | null;
  updatedAt?: string | null;
}

export interface TranslationAiScopusSuggestionPayload {
  matchedEid?: string | null;
  confidence?: number | null;
  reason?: string | null;
  evaluatedAt?: string | null;
  evaluatedBy?: string | null;
}

export interface TranslationOrderPayload {
  cedula?: string | null;
  docente_id?: string | null;
  facultad?: string | null;
  scopus_author_id?: string | null;
  manuscript_id?: string | null;
  audit_reconciliation?: TranslationAuditReconciliationPayload | null;
  ai_scopus_suggestion?: TranslationAiScopusSuggestionPayload | null;
  ai_scopus_evaluated_at?: string | null;
  [key: string]: unknown;
}

export interface TranslationOrderLike {
  id: string;
  assignment_number?: string | null;
  year?: number | null;
  manuscript_title?: string | null;
  journal?: string | null;
  notes?: string | null;
  payload?: TranslationOrderPayload | null;
}

export interface ScopusAuthorPubLike {
  eid: string;
  doi?: string | null;
  title: string;
  journal_name?: string | null;
  pub_year?: number | null;
  scimago_quartile?: string | null;
  cited_by_count?: number | null;
  abstract_text?: string | null;
  auth_keywords?: string | null;
}

export interface BilingualCandidateMatch {
  eid: string;
  doi: string | null;
  title: string;
  journal: string;
  year: number;
  quartile: string;
  citations: number;
  score: number;
  confidenceTier: BilingualConfidenceTier;
  matchedSignals: string[];
  titleHits: number;
  abstractOrKeywordHits: number;
  journalMatched: boolean;
  aiConfirmed: boolean;
  aiConfidence: number | null;
  aiReason: string | null;
}

export interface BilingualMatchResult {
  bestMatch: BilingualCandidateMatch | null;
  candidates: BilingualCandidateMatch[];
}

const VALID_SCOPES = new Set<TranslationAuditScope>([
  'MANUSCRITO_DOCENTE',
  'PROPIA_REVISTA_OJS',
  'DOCUMENTO_INSTITUCIONAL',
  'HISTORICO_SIN_TITULO',
]);

/**
 * Normaliza texto eliminando tildes/diacríticos, convirtiendo a minúsculas y colapsando espacios.
 */
export function normalizeAsciiText(raw?: string | null): string {
  if (!raw) return '';
  return String(raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Clasifica el alcance institucional de cada orden de traducción ENAGO.
 * Respeta primero cualquier `scopeOverride` guardado en `order.payload.audit_reconciliation`.
 */
export function classifyTranslationScope(order: TranslationOrderLike): TranslationAuditScope {
  const manualOverride = order?.payload?.audit_reconciliation?.scopeOverride as
    | TranslationAuditScope
    | undefined;
  if (manualOverride && VALID_SCOPES.has(manualOverride)) {
    return manualOverride;
  }

  const rawTitle = String(order?.manuscript_title || '').trim();
  const jNorm = normalizeAsciiText(order?.journal);
  const tNorm = normalizeAsciiText(rawTitle);
  const nNorm = normalizeAsciiText(order?.notes);
  const combined = `${jNorm} | ${tNorm} | ${nNorm}`;

  // 1. Revistas institucionales propias Unisimón (OJS) o lotes editoriales ("Artículo 1, 2 y 3")
  const isUnisimonOjsJournal =
    combined.includes('psicogente') ||
    combined.includes('educacion y humanismo') ||
    combined.includes('desarrollo gerencial') ||
    combined.includes('ciencia e innovacion en salud') ||
    jNorm === 'justicia' ||
    jNorm === 'revista justicia' ||
    tNorm === 'justicia' ||
    nNorm === 'justicia' ||
    /\brevista\s+justicia\b/.test(combined) ||
    /^articulos?\s+\d/i.test(tNorm);

  if (isUnisimonOjsJournal) {
    return 'PROPIA_REVISTA_OJS';
  }

  // 2. Documentos institucionales, informes UNESCO, convenios, acreditación o proyectos macro
  const tnCombined = `${tNorm} | ${nNorm}`;
  const isInstitutionalDoc =
    jNorm === 'proyecto' ||
    jNorm === 'proyectos' ||
    tnCombined.includes('informe de renovacion') ||
    tnCombined.includes('unesco') ||
    tnCombined.includes('convenio') ||
    tnCombined.includes('proyecto institucional') ||
    tnCombined.includes('acreditacion');

  if (isInstitutionalDoc) {
    return 'DOCUMENTO_INSTITUCIONAL';
  }

  // 3. Órdenes históricas pre-nominales (2021–2023 y registros tempranos sin título)
  if (!rawTitle) {
    return 'HISTORICO_SIN_TITULO';
  }

  // 4. Manuscrito científico nominal de docente investigador
  return 'MANUSCRITO_DOCENTE';
}

/* ─── Stopwords Bilingües (ES + EN) ──────────────────────────────────────── */

const STOPWORDS = new Set<string>([
  // Español
  'de', 'del', 'la', 'las', 'el', 'los', 'en', 'un', 'una', 'unos', 'unas', 'por', 'para',
  'con', 'sin', 'sobre', 'entre', 'hacia', 'desde', 'ante', 'bajo', 'tras', 'mediante',
  'traves', 'segun', 'como', 'mas', 'menos', 'muy', 'este', 'esta', 'estos', 'estas',
  'ese', 'esa', 'esos', 'esas', 'su', 'sus', 'se', 'al', 'lo', 'le', 'les', 'que', 'cual',
  'cuales', 'quien', 'donde', 'cuando', 'pero', 'sino', 'aunque', 'porque', 'pues', 'ya',
  'no', 'si', 'ni', 'o', 'u', 'y', 'e', 'uso', 'nivel', 'tipo', 'basado', 'basada',
  'dentro', 'fuera', 'antes', 'despues', 'durante',
  // Inglés
  'the', 'of', 'in', 'on', 'at', 'for', 'with', 'without', 'from', 'by', 'to', 'into',
  'onto', 'upon', 'among', 'between', 'within', 'through', 'during', 'before', 'after',
  'under', 'over', 'above', 'below', 'about', 'against', 'across', 'towards', 'toward',
  'and', 'or', 'nor', 'but', 'yet', 'so', 'as', 'an', 'a', 'is', 'are', 'was', 'were',
  'be', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did', 'can', 'could',
  'may', 'might', 'will', 'would', 'shall', 'should', 'that', 'this', 'these', 'those',
  'their', 'its', 'our', 'using', 'based', 'used', 'new', 'two', 'three', 'five',
]);

/**
 * Términos metodológicos o geográficos muy frecuentes en toda la producción Unisimón:
 * aportan contexto pero tienen peso reducido (`0.35`) y por sí solos no disparan match `'PROBABLE'`.
 */
const LOW_SPECIFICITY_TOKENS = new Set<string>([
  'estudio', 'study', 'analisis', 'analysis', 'revision', 'review', 'evaluacion',
  'evaluation', 'assessment', 'desarrollo', 'development', 'investigacion', 'research',
  'resultados', 'results', 'modelo', 'modelos', 'model', 'models', 'caso', 'casos',
  'case', 'reporte', 'report', 'colombia', 'colombiano', 'colombiana', 'colombian',
  'norte', 'northern', 'north', 'region', 'contexto', 'contextos', 'context',
  'factores', 'factors', 'asociados', 'asociado', 'associated', 'efecto', 'efectos',
  'effect', 'effects', 'impacto', 'impact', 'enfoque', 'approach', 'aplicacion',
  'application', 'applications', 'estrategia', 'estrategias', 'strategy', 'strategies',
  'sistema', 'sistemas', 'system', 'systems', 'proceso', 'procesos', 'process',
  'programa', 'program', 'estado', 'status', 'perspectiva', 'perspective',
]);

/* ─── Diccionario Académico Multidisciplinar ES → EN (~170 entradas) ─────── */

const ES_TO_EN_ACADEMIC_DICT: Record<string, string[]> = {
  // Ciencias Sociales, Frontera, Paz, Migración y Género
  acciones: ['actions', 'action', 'interventions', 'measures'],
  accion: ['action', 'actions'],
  reducir: ['reduce', 'reducing', 'reduction', 'mitigate', 'decrease'],
  reduccion: ['reduction', 'reducing', 'decrease'],
  condiciones: ['conditions', 'living conditions'],
  percibidas: ['perceived', 'perception'],
  percibida: ['perceived', 'perception'],
  percepcion: ['perception', 'perceived'],
  habitantes: ['inhabitants', 'residents', 'citizens', 'population'],
  violencia: ['violence', 'violent'],
  urbana: ['urban', 'city'],
  urbano: ['urban'],
  empoderamiento: ['empowerment', 'empowering'],
  mujeres: ['women', 'female', 'womens'],
  mujer: ['woman', 'women', 'female'],
  femenina: ['female', 'women', 'headed'],
  hombres: ['men', 'male'],
  rurales: ['rural'],
  rural: ['rural'],
  cacao: ['cocoa', 'cacao', 'theobroma'],
  cafetalera: ['coffee'],
  cafe: ['coffee'],
  inmigrantes: ['immigrants', 'migrants', 'immigrant', 'migration'],
  migrantes: ['migrants', 'immigrants', 'migrant'],
  migracion: ['migration', 'migratory'],
  venezolanos: ['venezuelan', 'venezuelans', 'venezuela'],
  venezolano: ['venezuelan', 'venezuela'],
  venezolana: ['venezuelan', 'venezuela'],
  discriminacion: ['discrimination', 'discriminatory'],
  ambito: ['workplace', 'environment', 'setting', 'sphere'],
  laboral: ['workplace', 'labor', 'labour', 'work', 'occupational', 'employment'],
  trabajo: ['work', 'labor', 'labour', 'workplace', 'job'],
  trabajadores: ['workers', 'employees', 'workforce'],
  asentados: ['settled', 'residing', 'living', 'hosted'],
  paz: ['peace', 'peacebuilding'],
  construyendo: ['building', 'peacebuilding', 'constructing'],
  reincorporacion: ['reincorporation', 'reintegration'],
  comunitaria: ['community'],
  comunidad: ['community', 'communities'],
  conflicto: ['conflict', 'armed'],
  victimas: ['victims', 'survivors'],
  jefatura: ['headed', 'leadership', 'headship', 'female-headed'],
  familiar: ['family', 'household', 'familial'],
  familia: ['family', 'families'],
  transnacionalidad: ['transnationality', 'transnational'],
  frontera: ['border', 'borderland', 'borderlands', 'cross-border'],
  fronterizos: ['border', 'borderlands'],
  transfronteriza: ['cross-border', 'transborder', 'borderland', 'border'],
  narrativas: ['narratives', 'narrative'],
  identidad: ['identity', 'identities'],
  identitarios: ['identity'],
  territorio: ['territory', 'territorial'],
  afrodescendiente: ['afro-descendant', 'afrodescendant', 'african'],
  bienestar: ['wellbeing', 'well-being', 'welfare'],
  interseccionalidad: ['intersectionality', 'intersectional'],
  equidad: ['equity', 'equality'],
  genero: ['gender'],
  vulnerabilidad: ['vulnerability', 'vulnerable'],
  discapacidad: ['disability', 'disabilities', 'disabled'],
  derechos: ['rights', 'law'],
  juridico: ['legal', 'juridical', 'law'],

  // Salud, Biomedicina, Psicología, Neurociencias y Deporte
  muscular: ['muscle', 'muscular', 'skeletal'],
  composicion: ['composition', 'body'],
  corporal: ['body', 'corporal'],
  cognicion: ['cognition', 'cognitive'],
  cognitivo: ['cognitive', 'cognition'],
  cognitiva: ['cognitive', 'cognition'],
  deterioro: ['impairment', 'decline', 'deterioration'],
  adultos: ['adults', 'older'],
  mayores: ['older', 'elderly', 'aged', 'adults', 'seniors'],
  personas: ['older', 'people', 'adults', 'individuals', 'persons'],
  vejez: ['aging', 'ageing', 'elderly', 'geriatric'],
  susceptibilidad: ['susceptibility', 'resistance'],
  organofosforados: ['organophosphates', 'organophosphate', 'insecticides'],
  cardiopatias: ['congenital heart', 'heart disease', 'cardiopathy', 'cardiac'],
  congenitas: ['congenital'],
  oximetria: ['oximetry', 'pulse'],
  pulso: ['pulse'],
  neonatos: ['neonates', 'newborns', 'neonatal', 'infants'],
  deteccion: ['detection', 'screening'],
  temprana: ['early'],
  embarazo: ['pregnancy', 'pregnant', 'adolescent'],
  gestante: ['pregnant', 'pregnancy', 'maternal', 'gestational'],
  adolescentes: ['adolescents', 'adolescent', 'teenagers'],
  enfermeria: ['nursing', 'nurses', 'nurse'],
  enfermeros: ['nurses', 'nursing'],
  cuidados: ['care', 'nursing'],
  glucemia: ['glycemia', 'glycemic', 'glucose', 'blood sugar'],
  inestable: ['unstable', 'instability'],
  hipertension: ['hypertension', 'blood pressure'],
  arterial: ['arterial', 'blood pressure', 'hypertension'],
  prevalencia: ['prevalence'],
  renal: ['renal', 'kidney'],
  cronica: ['chronic'],
  enfermedad: ['disease', 'illness', 'kidney'],
  pacientes: ['patients', 'patient'],
  paciente: ['patient', 'patients'],
  quemados: ['burn', 'burns', 'burned'],
  rodilla: ['knee'],
  corredoras: ['runners', 'running'],
  fuerza: ['strength', 'force', 'workforce'],
  caidas: ['falls', 'fall'],
  riesgo: ['risk', 'risks'],
  sedentario: ['sedentary'],
  comportamiento: ['behavior', 'behaviour', 'sedentary'],
  trastornos: ['disorders', 'disorder'],
  mentales: ['mental', 'psychiatric', 'psychological'],
  salud: ['health', 'healthcare'],
  depresion: ['depression', 'depressive'],
  resistente: ['resistant', 'treatment-resistant'],
  tratamiento: ['treatment', 'therapy', 'therapeutic'],
  terapeutica: ['therapeutic', 'therapy'],
  ketamina: ['ketamine'],
  psiquiatria: ['psychiatry', 'psychiatric'],
  actitud: ['attitude', 'attitudes'],
  intencion: ['intention', 'intentions', 'intent'],
  intension: ['intention', 'intentions'],
  escoger: ['choose', 'choosing', 'career', 'specialty'],
  especialidad: ['specialty', 'specialisation', 'specialization'],
  pasantia: ['clerkship', 'internship', 'rotation'],
  clinica: ['clinical', 'clinic'],
  clinico: ['clinical'],
  hospital: ['hospital'],
  asistencial: ['healthcare', 'clinical', 'care'],
  rotacion: ['turnover', 'rotation'],
  terapias: ['therapies', 'therapy', 'contextual'],
  consumo: ['use', 'consumption', 'abuse', 'substance'],
  sustancias: ['substance', 'substances', 'drug'],
  consumidores: ['consumers', 'users'],
  contenido: ['content'],
  pornografico: ['pornography', 'pornographic'],
  tumor: ['tumor', 'tumour', 'neoplasm'],
  cerebral: ['brain', 'cerebral'],
  hemisferio: ['hemisphere'],
  derecho: ['right', 'law'],
  intraoperatoria: ['intraoperative', 'awake'],
  neuropsicologica: ['neuropsychological', 'neuropsychology'],
  amnesia: ['amnesia'],
  transitoria: ['transient', 'global'],
  recuerdos: ['memories', 'memory'],
  ablacion: ['ablation'],
  ecocardiografia: ['echocardiography', 'intracardiac'],
  intracardiaca: ['intracardiac'],
  antropometrico: ['anthropometric'],
  fisiologico: ['physiological'],
  lactato: ['lactate'],
  sensibilidad: ['sensitivity'],
  especificidad: ['specificity'],
  signos: ['signs', 'symptoms'],
  escala: ['scale', 'inventory'],
  trauma: ['trauma', 'traumatic'],
  psicosocial: ['psychosocial'],

  // Ingeniería, Ciencias Básicas, Computación, IA y Sostenibilidad
  comparativo: ['comparative', 'comparison'],
  filtros: ['filters', 'filtering', 'filter'],
  estadisticos: ['statistical'],
  preprocesamiento: ['preprocessing', 'pre-processing'],
  imagenes: ['images', 'image', 'imaging'],
  imagen: ['image', 'imaging'],
  tomografia: ['tomography', 'ct'],
  computarizada: ['computed', 'computerized', 'ct'],
  inteligencia: ['intelligence', 'ai'],
  artificial: ['artificial', 'ai'],
  redes: ['networks', 'network'],
  neuronales: ['neural'],
  clasificar: ['classify', 'classification', 'classifying'],
  predecir: ['predict', 'prediction', 'predicting'],
  vision: ['vision'],
  computadora: ['computer'],
  computacional: ['computational'],
  pensamiento: ['thinking', 'computational'],
  agua: ['water'],
  electroactivada: ['electroactivated', 'electro-activated', 'electrolyzed'],
  sanitizacion: ['sanitization', 'sanitation', 'disinfection', 'washing'],
  frutas: ['fruits', 'fruit'],
  verduras: ['vegetables', 'vegetable', 'produce'],
  suelos: ['soils', 'soil'],
  microorganismos: ['microorganisms', 'microbial', 'bacteria'],
  quitosano: ['chitosan'],
  grafeno: ['graphene'],
  polimeros: ['polymers', 'polymer'],
  sostenibilidad: ['sustainability', 'sustainable'],
  sostenible: ['sustainable', 'sustainability'],
  cadena: ['chain', 'supply', 'value'],
  productiva: ['productive', 'production', 'value', 'supply'],
  agroproductiva: ['agricultural', 'agro-productive', 'agri-food', 'coffee'],
  incertidumbre: ['uncertainty'],
  informacion: ['information'],
  mutua: ['mutual'],

  // Educación, Administración, Negocios e Innovación
  gestion: ['management', 'managing', 'governance'],
  administrativa: ['administrative', 'management'],
  conocimiento: ['knowledge'],
  educacion: ['education', 'educational'],
  educativo: ['educational', 'education'],
  superior: ['higher'],
  inicial: ['early childhood', 'initial', 'preschool'],
  universidad: ['university', 'higher education'],
  privada: ['private'],
  instituciones: ['institutions', 'higher education'],
  docente: ['teacher', 'teachers', 'teaching', 'faculty'],
  docentes: ['teachers', 'faculty', 'educators'],
  estudiantes: ['students', 'undergraduate', 'medical students'],
  medicina: ['medical', 'medicine'],
  formacion: ['training', 'education', 'development'],
  ensenanza: ['teaching', 'instruction', 'education'],
  aprendizaje: ['learning'],
  matematicas: ['mathematics', 'math'],
  pedagogico: ['pedagogical', 'pedagogy'],
  pedagogicas: ['pedagogical', 'teaching'],
  pedagogicos: ['pedagogical'],
  practicas: ['practices', 'practice'],
  brecha: ['gap', 'divide', 'digital divide'],
  digital: ['digital'],
  digitales: ['digital'],
  ludica: ['playful', 'game-based', 'gamified', 'ludic'],
  analogica: ['analog', 'unplugged'],
  ecologias: ['ecologies', 'ecology'],
  innovacion: ['innovation', 'innovative'],
  capacidades: ['capabilities', 'capacity'],
  sector: ['sector', 'industry'],
  contenidos: ['content', 'digital'],
  capital: ['capital', 'social capital'],
  emprendedora: ['entrepreneurial', 'entrepreneurship'],
  emprendimiento: ['entrepreneurship', 'entrepreneurial'],
  pymes: ['smes', 'small', 'enterprises', 'firms'],
  internacionalizacion: ['internationalization', 'internationalisation'],
  lideradas: ['led', 'women-led', 'leadership'],
  talento: ['talent', 'human resource'],
  motivacion: ['motivation', 'intrinsic'],
  intrinseca: ['intrinsic'],
  cuadruple: ['quadruple'],
  meta: ['aim', 'quadruple aim'],
  direccionamiento: ['strategic', 'management', 'direction'],
  estrategico: ['strategic'],
  desempeno: ['performance', 'job', 'professional'],
  egresados: ['graduates', 'alumni'],
  produccion: ['production', 'output', 'scientific'],
  cientifica: ['scientific', 'research'],

  // Métodos de Investigación y Geografía
  sistematica: ['systematic', 'scoping'],
  metaanalisis: ['meta-analysis', 'metaanalysis'],
  bibliometrico: ['bibliometric', 'scientometric'],
  exploratorio: ['exploratory'],
  descriptivo: ['descriptive'],
  transversal: ['cross-sectional', 'transversal'],
  analitico: ['analytical', 'analytic'],
  validacion: ['validation', 'validating'],
  validez: ['validity'],
  consecuencial: ['consequential'],
  adaptacion: ['adaptation', 'validation'],
  propiedades: ['properties', 'psychometric'],
  psicometricas: ['psychometric'],
  indice: ['index', 'composite'],
  compuesto: ['composite'],
  multidimensional: ['multidimensional'],
  protocolo: ['protocol'],
  efectividad: ['effectiveness', 'efficacy'],
  determinantes: ['determinants', 'predictors', 'factors'],
  evolucion: ['evolution', 'trends', 'monthly'],
  mensual: ['monthly'],
  sesgo: ['bias', 'risk of bias'],
  caribe: ['caribbean'],
  barranquilla: ['barranquilla'],
  atlantico: ['atlantico', 'atlantic'],
  cucuta: ['cucuta'],
  sardinata: ['sardinata'],
  santander: ['santander'],
  peru: ['peru', 'peruvian'],
  mexico: ['mexico', 'mexican'],
};

/**
 * Extrae tokens alfanuméricos limpios (>= 3 letras y no stopwords) de un texto.
 */
function extractSignificantTokens(raw?: string | null): string[] {
  const norm = normalizeAsciiText(raw).replace(/[^a-z0-9\s]/g, ' ');
  if (!norm) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of norm.split(/\s+/)) {
    if (part.length < 3) continue;
    if (/^\d+$/.test(part)) continue;
    if (STOPWORDS.has(part)) continue;
    if (!seen.has(part)) {
      seen.add(part);
      out.push(part);
    }
  }
  return out;
}

/**
 * Normalización fonética/ortográfica grecolatina para comparar raíces científicas ES ↔ EN
 * (ej. `neuropsicologica` ↔ `neuropsychological`, `organofosforados` ↔ `organophosphates`,
 * `nefrologia` ↔ `nephrology`, `susceptibilidad` ↔ `susceptibility`, `aegypti` ↔ `aegypti`).
 */
function toCognateStem(token: string): string {
  return token
    .replace(/psych/g, 'psic')
    .replace(/ph/g, 'f')
    .replace(/th/g, 't')
    .replace(/ch/g, 'c')
    .replace(/qu/g, 'k')
    .replace(/y/g, 'i')
    .replace(/z/g, 's')
    .replace(/([a-z])\1+/g, '$1');
}

function sharedPrefixLength(a: string, b: string): number {
  const lim = Math.min(a.length, b.length);
  let i = 0;
  while (i < lim && a.charCodeAt(i) === b.charCodeAt(i)) {
    i++;
  }
  return i;
}

function matchesCognateRoot(srcTok: string, targetTokens: string[]): string | null {
  if (srcTok.length < 5) return null;
  const stemA = toCognateStem(srcTok);
  if (stemA.length < 5) return null;

  for (const tgt of targetTokens) {
    if (tgt.length < 5) continue;
    const stemB = toCognateStem(tgt);
    if (stemB.length < 5) continue;

    if (stemA === stemB) return tgt;

    const pref = sharedPrefixLength(stemA, stemB);
    const minLen = Math.min(stemA.length, stemB.length);
    if (pref >= 6 && pref / minLen >= 0.65) {
      return tgt;
    }
  }
  return null;
}

function containsWholeTerm(normHaystack: string, haystackSet: Set<string>, term: string): boolean {
  const cleanTerm = normalizeAsciiText(term);
  if (!cleanTerm) return false;
  if (!cleanTerm.includes(' ')) {
    return haystackSet.has(cleanTerm);
  }
  return normHaystack.includes(cleanTerm);
}

function checkJournalSimilarity(orderJournal?: string | null, pubJournal?: string | null): boolean {
  const jA = normalizeAsciiText(orderJournal).replace(/\([^)]*\)/g, '').trim();
  const jB = normalizeAsciiText(pubJournal).replace(/\([^)]*\)/g, '').trim();
  if (!jA || !jB || jA.length < 4 || jB.length < 4) return false;
  if (jA === jB || jA.includes(jB) || jB.includes(jA)) return true;

  const toksA = extractSignificantTokens(jA);
  const toksB = new Set(extractSignificantTokens(jB));
  if (toksA.length === 0 || toksB.size === 0) return false;

  let overlap = 0;
  for (const t of toksA) {
    if (toksB.has(t)) overlap++;
  }
  return overlap >= 2 && overlap / Math.min(toksA.length, toksB.size) >= 0.65;
}

function resolveConfidenceTier(score: number): BilingualConfidenceTier {
  if (score >= 62) return 'ALTA';
  if (score >= 36) return 'PROBABLE';
  return 'BAJA';
}

/**
 * Cruza una orden `'MANUSCRITO_DOCENTE'` contra las publicaciones indexadas en Scopus del mismo autor
 * (`pub_year >= order.year`), evaluando coincidencias exactas, diccionario académico ES → EN,
 * raíces de cognados científicos, rescate en `abstract_text` + `auth_keywords` y sugerencias Gemini.
 */
export function matchTranslationToAuthorScopus(
  order: TranslationOrderLike,
  authorScopusPubs: ScopusAuthorPubLike[]
): BilingualMatchResult {
  const rawOrderTitle = String(order?.manuscript_title || '').trim();
  if (!rawOrderTitle || !Array.isArray(authorScopusPubs) || authorScopusPubs.length === 0) {
    return { bestMatch: null, candidates: [] };
  }

  const minYear = Number(order?.year || 2021);
  const eligiblePubs = authorScopusPubs.filter((p) => Number(p?.pub_year || 0) >= minYear);
  if (eligiblePubs.length === 0) {
    return { bestMatch: null, candidates: [] };
  }

  const srcTokens = extractSignificantTokens(rawOrderTitle);
  if (srcTokens.length === 0) {
    return { bestMatch: null, candidates: [] };
  }

  const aiSug = order?.payload?.ai_scopus_suggestion;
  const aiMatchedEid = aiSug?.matchedEid ? String(aiSug.matchedEid).trim() : null;
  const aiConfidence = aiSug?.confidence != null ? Number(aiSug.confidence) : null;
  const aiReason = aiSug?.reason ? String(aiSug.reason).trim() : null;

  // Peso total ponderado de los tokens del título en Enago
  let totalPossibleWeight = 0;
  for (const tok of srcTokens) {
    totalPossibleWeight += LOW_SPECIFICITY_TOKENS.has(tok) ? 0.35 : 1.0;
  }
  if (totalPossibleWeight <= 0) totalPossibleWeight = 1;

  const scoredCandidates: BilingualCandidateMatch[] = [];

  for (const pub of eligiblePubs) {
    const pubTitleNorm = normalizeAsciiText(pub.title).replace(/[^a-z0-9\s-]/g, ' ');
    const pubTitleTokens = extractSignificantTokens(pub.title);
    const pubTitleSet = new Set<string>(pubTitleTokens);

    const rescueBlob = `${pub.abstract_text || ''} ${pub.auth_keywords || ''}`;
    const pubRescueNorm = normalizeAsciiText(rescueBlob).replace(/[^a-z0-9\s-]/g, ' ');
    const pubRescueTokens = extractSignificantTokens(rescueBlob);
    const pubRescueSet = new Set<string>(pubRescueTokens);

    let titleHits = 0;
    let abstractOrKeywordHits = 0;
    let topicalHits = 0;
    let matchedWeight = 0;
    const matchedSignals: string[] = [];

    for (const tok of srcTokens) {
      const tokWeight = LOW_SPECIFICITY_TOKENS.has(tok) ? 0.35 : 1.0;
      const isTopical = !LOW_SPECIFICITY_TOKENS.has(tok);
      const dictEquivs = ES_TO_EN_ACADEMIC_DICT[tok] || [];

      // A) Búsqueda en `pub.title` (peso principal = 1.0x)
      let hitInTitle: string | null = null;
      if (pubTitleSet.has(tok)) {
        hitInTitle = tok;
      } else {
        for (const eq of dictEquivs) {
          if (containsWholeTerm(pubTitleNorm, pubTitleSet, eq)) {
            hitInTitle = `${tok}→${eq}`;
            break;
          }
        }
        if (!hitInTitle) {
          const cog = matchesCognateRoot(tok, pubTitleTokens);
          if (cog) hitInTitle = `${tok}≈${cog}`;
        }
      }

      if (hitInTitle) {
        titleHits++;
        if (isTopical) topicalHits++;
        matchedWeight += tokWeight;
        if (matchedSignals.length < 8) matchedSignals.push(hitInTitle);
        continue;
      }

      // B) Rescate en `pub.abstract_text` + `pub.auth_keywords` (peso = 0.65x)
      if (pubRescueTokens.length > 0) {
        let hitInRescue: string | null = null;
        if (pubRescueSet.has(tok)) {
          hitInRescue = `${tok} (abstract)`;
        } else {
          for (const eq of dictEquivs) {
            if (containsWholeTerm(pubRescueNorm, pubRescueSet, eq)) {
              hitInRescue = `${tok}→${eq} (abstract)`;
              break;
            }
          }
          if (!hitInRescue) {
            const cog = matchesCognateRoot(tok, pubRescueTokens);
            if (cog) hitInRescue = `${tok}≈${cog} (abstract)`;
          }
        }

        if (hitInRescue) {
          abstractOrKeywordHits++;
          if (isTopical) topicalHits++;
          matchedWeight += tokWeight * 0.65;
          if (matchedSignals.length < 8) matchedSignals.push(hitInRescue);
        }
      }
    }

    const journalMatched = checkJournalSimilarity(order.journal, pub.journal_name);
    if (journalMatched && matchedSignals.length < 9) {
      matchedSignals.push(`Revista: ${pub.journal_name}`);
    }

    const coverageRatio = Math.min(1, matchedWeight / totalPossibleWeight);
    let score = Math.round(coverageRatio * 76);

    if (titleHits >= 4) score += 10;
    else if (titleHits >= 3) score += 7;
    else if (titleHits >= 2 && abstractOrKeywordHits >= 1) score += 5;

    if (abstractOrKeywordHits >= 2) score += 4;
    if (journalMatched && (topicalHits >= 1 || titleHits >= 2)) {
      score += 12;
    }

    // Evitar falsos positivos cuando solo coinciden palabras genéricas ("estudio", "Colombia")
    if (topicalHits === 0) {
      score = Math.min(score, 24);
    } else if (topicalHits === 1 && titleHits + abstractOrKeywordHits <= 1 && !journalMatched) {
      score = Math.min(score, 32);
    }

    const isAiMatch = Boolean(aiMatchedEid && aiMatchedEid === pub.eid);
    if (isAiMatch && aiConfidence != null && aiConfidence >= 50) {
      score = Math.max(score, Math.min(99, Math.round(aiConfidence)));
      if (!matchedSignals.includes('IA Gemini bilingüe')) {
        matchedSignals.unshift('IA Gemini bilingüe');
      }
    }

    score = Math.max(0, Math.min(99, score));

    if (score >= 18 || isAiMatch) {
      scoredCandidates.push({
        eid: pub.eid,
        doi: pub.doi || null,
        title: pub.title,
        journal: pub.journal_name || 'Revista indexada en Scopus',
        year: Number(pub.pub_year || 0),
        quartile: pub.scimago_quartile || 'S/C',
        citations: Number(pub.cited_by_count || 0),
        score,
        confidenceTier: resolveConfidenceTier(score),
        matchedSignals,
        titleHits,
        abstractOrKeywordHits,
        journalMatched,
        aiConfirmed: isAiMatch,
        aiConfidence: isAiMatch ? aiConfidence : null,
        aiReason: isAiMatch ? aiReason : null,
      });
    }
  }

  scoredCandidates.sort(
    (a, b) => b.score - a.score || b.citations - a.citations || b.year - a.year
  );

  const topCandidates = scoredCandidates.slice(0, 3);
  return {
    bestMatch: topCandidates[0] || null,
    candidates: topCandidates,
  };
}
