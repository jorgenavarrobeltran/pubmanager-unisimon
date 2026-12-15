import { OFFICIAL_UNISIMON_FACULTIES, normalizeUnisimonFaculty } from './unisimonFaculties';

export type QuartileType = 'Q1' | 'Q2' | 'Q3' | 'Q4' | 'S/C';

export type PredatoryVerdict = 'IDONEA' | 'SEGUNDA_VERIFICACION' | 'NO_IDONEA';

export type ComplianceValue = 'CUMPLE' | 'NO_CUMPLE' | 'NO_APLICA' | 'PENDIENTE';

export type SimilarityStatus =
  | 'NO_SOLICITADO'
  | 'SOLICITADO'
  | 'EN_REVISION'
  | 'DEVUELTO_FORMAL'
  | 'REQUIERE_AJUSTES'
  | 'APROBADO'
  | 'RECHAZADO_MAX_INTENTOS'
  | 'RECHAZADO_PUBLICACIONES';

export type TranslationStatus =
  | 'NO_SOLICITADO'
  | 'SOLICITADO'
  | 'COTIZANDO_ENAGO'
  | 'PENDIENTE_VOBO_DIRECCION'
  | 'DEVUELTA_CORRECCION'
  | 'APROBADA_DIRECCION'
  | 'RECHAZADA_PUBLICACIONES'
  | 'RECHAZADA_DIRECCION'
  | 'EN_TRADUCCION_PROVEEDOR'
  | 'ENTREGADA_AUTOR'
  | 'REQUIERE_AJUSTE_PROVEEDOR'
  | 'FINALIZADA';

export type ApcStatus =
  | 'NO_SOLICITADO'
  | 'SOLICITADO'
  | 'EN_REVISION_PUBLICACIONES'
  | 'EN_REVISION_PROYECTOS'
  | 'PENDIENTE_VOBO_DIRECCION'
  | 'PENDIENTE_AUTORIZACION_VICERRECTORIA'
  | 'EN_GESTION_PAGO_TESORERIA'
  | 'PAGADO'
  | 'DEVUELTO_CORRECCION'
  | 'RECHAZADO';

export type PublicationReportStatus =
  | 'NO_REPORTADO'
  | 'RECIBIDA'
  | 'OBSERVADA'
  | 'VALIDADA'
  | 'REPORTADA_METRIK';

export type ArticleStage =
  | 'EN_PREPARACION'
  | 'POSTULADO'
  | 'ACEPTADO'
  | 'PUBLICADO'
  | 'INDEXADO';

export interface PredatoryQuestionDef {
  id: string;
  number: number;
  category: string;
  question: string;
  idealAnswer: 'SI' | 'NO';
  criticalIfWrong: boolean;
  warningLabel: string;
}

export interface PredatoryCheckRecord {
  completed: boolean;
  completedAt?: string;
  evaluatedBy?: string;
  responsibilityAccepted: boolean;
  answers: Record<string, 'SI' | 'NO'>;
  verdict: PredatoryVerdict;
  favorableCount: number;
  criticalFailures: string[];
  warnings: string[];
  notes?: string;
}

export interface SimilarityAttempt {
  attemptNumber: 1 | 2 | 3;
  submittedAt: string;
  manuscriptUrl?: string;
  manuscriptName?: string;
  authorNotes?: string;
  reviewedAt?: string;
  reviewedBy?: string;
  similarityPct?: number | null;
  reportPdfUrl?: string;
  reportPdfName?: string;
  observations?: string;
  passed?: boolean;
}

export interface ServiceDecisionHistoryEntry {
  stage: string;
  decidedBy: string;
  decidedByEmail: string;
  decidedAt: string;
  disposition: string;
  comments?: string;
}

export interface SimilarityServiceRecord {
  active: boolean;
  status: SimilarityStatus;
  requestedAt?: string;
  currentAttempt: number; // max 3 per Procedimientos_14marzo24
  latestPercentage: number | null;
  attempts: SimilarityAttempt[];
  formalReturn?: {
    returnedBy: string;
    returnedByEmail: string;
    returnedAt: string;
    disposition: 'DEVUELTO_FORMAL' | 'RECHAZADO_PUBLICACIONES';
    comments: string;
  };
  decisionHistory?: ServiceDecisionHistoryEntry[];
}

export interface MentorEnrichmentSheet {
  // Información adicional del Investigador, Grupo y Histórico (diligenciada/verificada por el Mentor)
  mincienciasCategory?: string; // Senior | Asociado | Junior | Sin categoría
  groupNameVerified?: string;
  groupCategory?: string; // A1 | A | B | C | Reconocido
  cvlacGruplacLinked?: string; // Sí | No | En verificación
  priorSupportsSummary?: string; // Ej: "0 traducciones y 1 APC previos en la vigencia"
  correspondingAuthorUsb?: string; // Sí | No
  institutionalAffiliationOk?: string; // Sí | No
  // Verificación Técnica de la Revista y Manuscrito (Mentor)
  verifiedJournal?: string;
  verifiedIssn?: string;
  verifiedPublisher?: string;
  scopusCoverageStatus?: string; // Vigente Activa | En revisión | Discontinuada
  quartileScopus?: string; // Q1 | Q2 | Q3 | Q4 | S/C
  quartileWosOrPublindex?: string; // Q1 | Q2 | A1 | A2 | N/A
  openAccessModality?: string; // Open Access Gold | Híbrida / Vía Verde Bonga | Suscripción
  predatoryVerdict?: string; // Idónea | Segunda verificación | No idónea
  similarityPctVerified?: number | null;
  // Concepto y Recomendación del Mentor para Dirección de Investigación (Dra. Nataly Galán)
  paymentSourceLabel?: string; // Paquete Prepagado ENAGO | Bolsa Institucional APC | Proyecto Externo
  mentorRecommendation?: string; // Cumple lineamientos — Se recomienda aprobar | Excepción justificada | No cumple
  mentorNotesForDirector?: string;
  completedBy?: string;
  completedByEmail?: string;
  completedAt?: string;
}

export interface TranslationServiceRecord {
  active: boolean;
  status: TranslationStatus;
  requestedAt?: string;
  serviceType: 'Traducción + Edición' | 'Corrección de estilo' | 'Edición sustantiva' | 'Servicios varios';
  manuscriptUrl?: string;
  manuscriptName?: string;
  authorNotes?: string;
  inquiryCode?: string; // Etapa 1: Código cotización inicial ENAGO (INQ-...)
  wordCount?: number | null;
  quotedAmountUSD?: number | null;
  quoteFileUrl?: string;
  quoteFileName?: string;
  quotedBy?: string;
  quotedAt?: string;
  mentorSheet?: MentorEnrichmentSheet;
  publicationsReview?: {
    reviewedBy: string;
    reviewedByEmail: string;
    reviewedAt: string;
    approved: boolean;
    disposition?: 'APROBADO' | 'DEVUELTA_CORRECCION' | 'RECHAZADA_PUBLICACIONES';
    comments?: string;
  };
  directorDecision?: {
    decidedBy: string;
    decidedByEmail: string;
    decidedAt: string;
    approved: boolean;
    disposition?: 'APROBADA' | 'DEVUELTA_CORRECCION' | 'RECHAZADA_DIRECCION';
    comments?: string;
  };
  unisilCode?: string; // Etapa 2 (post-aprobación cotización INQ): Código UNISIL-XXX generado por ENAGO
  unisilConfirmedAt?: string;
  translatedFileUrl?: string;
  translatedFileName?: string;
  deliveredAt?: string;
  adjustmentNotes?: string;
  policyAlerts: string[];
  syncedToTranslationsModule?: boolean;
  decisionHistory?: ServiceDecisionHistoryEntry[];
}

export interface ApcServiceRecord {
  active: boolean;
  status: ApcStatus;
  requestedAt?: string;
  beneficiaryPublisher?: string;
  invoiceNumber?: string;
  currency?: string;
  invoiceAmountOriginal?: number | null;
  paidAmountCOP?: number | null;
  withholdingCOP?: number | null;
  purchaseOrder?: string;
  acceptanceLetterUrl?: string;
  acceptanceLetterName?: string;
  invoiceFileUrl?: string;
  invoiceFileName?: string;
  pg01TransferFileUrl?: string;
  pg01TransferFileName?: string;
  paymentSupportUrl?: string;
  paymentSupportName?: string;
  authorNotes?: string;
  mentorSheet?: MentorEnrichmentSheet;
  publicationsReview?: {
    reviewedBy: string;
    reviewedByEmail: string;
    reviewedAt: string;
    approved: boolean;
    disposition?: 'APROBADO' | 'DEVUELTO_CORRECCION' | 'RECHAZADO';
    comments?: string;
  };
  projectsReview?: {
    reviewedBy: string;
    reviewedByEmail: string;
    reviewedAt: string;
    bankVerified: boolean;
    disposition?: 'APROBADO' | 'DEVUELTO_CORRECCION' | 'RECHAZADO';
    comments?: string;
  };
  directorVoBo?: {
    decidedBy: string;
    decidedByEmail: string;
    decidedAt: string;
    approved: boolean;
    disposition?: 'APROBADO' | 'DEVUELTO_CORRECCION' | 'RECHAZADO';
    comments?: string;
  };
  vicerrectoriaAuth?: {
    decidedBy: string;
    decidedByEmail: string;
    decidedAt: string;
    authorized: boolean;
    disposition?: 'APROBADO' | 'DEVUELTO_CORRECCION' | 'RECHAZADO';
    comments?: string;
  };
  paidAt?: string;
  policyAlerts: string[];
  syncedToApcModule?: boolean;
  decisionHistory?: ServiceDecisionHistoryEntry[];
}

export interface PublicationReportRecord {
  active: boolean;
  status: PublicationReportStatus;
  reportedAt?: string;
  articleStage: ArticleStage;
  publicationYear?: number | null;
  publicationMonth?: string;
  volume?: string;
  issue?: string;
  pages?: string;
  doi?: string;
  publicUrl?: string;
  eidScopus?: string;
  bongaRepositoryUrl?: string;
  publishedPdfUrl?: string;
  publishedPdfName?: string;
  observations?: string;
  validatedBy?: string;
  validatedByEmail?: string;
  validatedAt?: string;
  metrikReportedAt?: string;
  metrikCutoff?: string;
  decisionHistory?: ServiceDecisionHistoryEntry[];
}

export interface ArticleAuditEntry {
  id: string;
  at: string;
  actorName: string;
  actorEmail: string;
  actorRole: string;
  service: 'EXPEDIENTE' | 'REVISTA' | 'SIMILITUD' | 'TRADUCCION' | 'APC' | 'REPORTE_METRIK';
  action: string;
  detail?: string;
}

export interface ScientificArticle {
  id: string;
  articleCode: string; // ART-2026-0001
  createdAt: string;
  updatedAt: string;
  year: number;
  semesterCutoff: string; // '2026-1 (Corte Mayo)' | '2026-2 (Corte Noviembre)'

  // Datos del Investigador Principal (ingresados una única vez / autocompletados de BD)
  researcherId?: string | null;
  docId: string;
  authorName: string;
  authorEmail: string;
  scopusAuthorId?: string;
  orcid?: string;
  cvlac?: string;
  googleScholar?: string;
  campus: 'Barranquilla' | 'Cúcuta';
  faculty: string;
  program: string;
  researchCenter?: string;
  groupCode?: string;
  groupName?: string;
  mincienciasCategory?: string;
  authorRoleInArticle: string; // Autor principal | Autor de correspondencia | Coautor
  authorFunction: string; // Profesor Investigador | Joven Investigador | Administrativo

  // Coautoría, Liderazgo y Estudiantes
  correspondingAuthorName: string;
  correspondingAuthorIsUSB: boolean;
  nationalLeadership: boolean;
  internationalCoauthorship: boolean;
  internationalLeadership: boolean;
  coauthorsText?: string;
  hasStudentCoauthors: boolean;
  studentNames?: string;
  studentPrograms?: string;

  // Datos del Proyecto y Financiación
  hasProject: boolean;
  projectName?: string;
  fundingEntity?: string;
  fundingType: 'Interna' | 'Externa' | 'Sin financiación específica' | 'Otra';

  // Datos del Artículo y Revista Destino
  title: string;
  originalTitle?: string;
  titleHistory?: Array<{ title: string; language?: string; service: string; changedAt: string }>;
  language: 'Inglés' | 'Español' | 'Portugués' | 'Otro';
  journalName: string;
  publisher?: string;
  issn?: string;
  journalCountry?: string;
  journalUrl?: string;
  indexing: 'Scopus' | 'WoS' | 'Scopus y WoS' | 'Publindex' | 'Otra';
  quartile: QuartileType;
  journalActiveCoverage: boolean;
  isOpenAccess: boolean;
  usesConsorcioColombia?: boolean;

  // Vínculos opcionales a antecedentes previos (Compilatio / ENAGO / Histórico)
  simId?: string;
  transId?: string;
  historicoDossierId?: string;

  // Profesional de Publicaciones asignado automáticamente según Lineamiento 2026
  assignedProfessionalName: string;
  assignedProfessionalEmail: string;
  assignedArea: string;

  // Verificación de Idoneidad Editorial (Protocolo 15 preguntas)
  predatoryCheck?: PredatoryCheckRecord;

  // Auditoría de los 10 Lineamientos Institucionales
  complianceChecklist: Record<string, ComplianceValue>;
  suggestedAffiliation?: string;
  internalComments?: string;

  // Los 4 Servicios Institucionales (en cualquier orden, todos o ninguno)
  similarityService: SimilarityServiceRecord;
  translationService: TranslationServiceRecord;
  apcService: ApcServiceRecord;
  publicationReport: PublicationReportRecord;

  // Trazabilidad Financiera Acumulada (Traducción USD + APC COP; Similitud = $0)
  translationCostUSD: number;
  apcCostCOP: number;

  // Bitácora Inmutable
  auditTrail: ArticleAuditEntry[];
}

export interface PreviousManuscriptItem {
  key: string; // 'op:<id>' | 'hist:<id>' | 'trans:<id>' | 'sim:<id>'
  sourceKind: 'operativo' | 'historico_consolidado' | 'translation_order' | 'compilatio';
  operationalArticleId: string | null;
  sourceRecordId: string;
  code: string;
  title: string;
  originalTitle?: string | null;
  journalName: string | null;
  publisher?: string | null;
  issn: string | null;
  quartile: QuartileType | null;
  language: 'Español' | 'Inglés' | 'Portugués' | 'Otro';
  year: number;
  serviceSummary: {
    hasSimilarity: boolean;
    similarityPct: number | null;
    similarityStatus: string | null;
    hasTranslation: boolean;
    unisilCode: string | null;
    translationStatus: string | null;
    translationFeeUsd: number | null;
    translationWordCount: number | null;
    hasApc: boolean;
    apcStatus: string | null;
    inScopus: boolean;
    publicationStatus: string | null;
    doi: string | null;
  };
  linkRefs: {
    simId?: string | null;
    transId?: string | null;
    historicoDossierId?: string | null;
  };
}

/* ============================================================================
 * 1. ASIGNACIÓN OFICIAL DE PROFESIONALES POR FACULTAD Y SEDE (Lineamiento 2026, pág. 4)
 * ============================================================================ */
export interface FacultyAssignmentDef {
  key: string;
  canonicalFaculty: string;
  campus: 'Barranquilla' | 'Cúcuta';
  professionalName: string;
  professionalEmail: string;
  aliases: string[];
}

export const OFFICIAL_FACULTY_ASSIGNMENTS: FacultyAssignmentDef[] = [
  {
    key: 'ingenierias',
    canonicalFaculty: 'Facultad de Ingenierías',
    campus: 'Barranquilla',
    professionalName: 'Alejandro Corrales Barrera',
    professionalEmail: 'alejandro.corrales@unisimon.edu.co',
    aliases: ['ingenieria', 'ingenierias', 'audacia'],
  },
  {
    key: 'administracion',
    canonicalFaculty: 'Administración y Negocios',
    campus: 'Barranquilla',
    professionalName: 'Yessica del Carmen Muñoz Reyes',
    professionalEmail: 'yessica.munoz@unisimon.edu.co',
    aliases: ['administracion', 'negocios', 'economicas', 'contables', 'fan'],
  },
  {
    key: 'basicas',
    canonicalFaculty: 'Ciencias Básicas y Biomédicas',
    campus: 'Barranquilla',
    professionalName: 'Jair Antonio Padilla García',
    professionalEmail: 'jair.padillag@unisimon.edu.co',
    aliases: ['basicas', 'biomedica', 'biomedicas', 'ciencias de la vida', 'cicv'],
  },
  {
    key: 'salud',
    canonicalFaculty: 'Ciencias de la Salud',
    campus: 'Barranquilla',
    professionalName: 'Wendy Johana Almendrales Escobar',
    professionalEmail: 'wendy.almendrales@unisimon.edu.co',
    aliases: ['salud', 'medicina', 'enfermeria', 'fisioterapia'],
  },
  {
    key: 'juridicas',
    canonicalFaculty: 'Ciencias Jurídicas y Sociales',
    campus: 'Barranquilla',
    professionalName: 'Heidy Milena Borja Vargas',
    professionalEmail: 'heidy.borja@unisimon.edu.co',
    aliases: ['juridica', 'juridicas', 'ciiso', 'derecho', 'psicologia', 'trabajo social'],
  },
  {
    key: 'humanas',
    canonicalFaculty: 'Departamento de Ciencias Sociales y Humanas',
    campus: 'Barranquilla',
    professionalName: 'Danilo Valenzuela Luna',
    professionalEmail: 'danilo.valenzuela@unisimon.edu.co',
    aliases: ['sociales y humanas', 'humanas', 'piea', 'educacion'],
  },
  {
    key: 'cucuta',
    canonicalFaculty: 'Sede Cúcuta (Todas las Facultades)',
    campus: 'Cúcuta',
    professionalName: 'Coordinación Investigación Sede Cúcuta',
    professionalEmail: 'investigacioncucuta@unisimon.edu.co',
    aliases: ['cucuta'],
  },
];

export const CANONICAL_FACULTIES: string[] = [...OFFICIAL_UNISIMON_FACULTIES];

function normText(s: string): string {
  return (s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function normalizeCanonicalFaculty(rawFaculty: string): string {
  return normalizeUnisimonFaculty(rawFaculty, '', { fallback: 'Ciencias de la Salud' });
}

export function resolveAssignedProfessional(faculty: string, campus: string): {
  professionalName: string;
  professionalEmail: string;
  assignedArea: string;
} {
  const cNorm = normText(campus);
  if (cNorm.includes('cucuta')) {
    return {
      professionalName: 'Coordinación Investigación Sede Cúcuta',
      professionalEmail: 'investigacioncucuta@unisimon.edu.co',
      assignedArea: 'Sede Cúcuta (Todas las Facultades)',
    };
  }
  const fNorm = normText(faculty);
  if (fNorm.includes('sociales y humanas') || fNorm.includes('piea')) {
    return {
      professionalName: 'Danilo Valenzuela Luna',
      professionalEmail: 'danilo.valenzuela@unisimon.edu.co',
      assignedArea: 'Departamento de Ciencias Sociales y Humanas',
    };
  }
  for (const item of OFFICIAL_FACULTY_ASSIGNMENTS) {
    if (item.key === 'cucuta' || item.key === 'humanas') continue;
    if (item.aliases.some((alias) => fNorm.includes(alias))) {
      return {
        professionalName: item.professionalName,
        professionalEmail: item.professionalEmail,
        assignedArea: item.canonicalFaculty,
      };
    }
  }
  return {
    professionalName: 'Heidy Milena Borja Vargas',
    professionalEmail: 'heidy.borja@unisimon.edu.co',
    assignedArea: faculty || 'Asignación General Publicaciones',
  };
}

export function buildSuggestedAffiliation(faculty: string, center: string | undefined, campus: string): string {
  const cleanCenter = (center || '').trim();
  const city = normText(campus).includes('cucuta') ? 'Cúcuta' : 'Barranquilla';
  const parts = ['Universidad Simón Bolívar', normalizeCanonicalFaculty(faculty)];
  if (cleanCenter) parts.push(cleanCenter);
  parts.push(`${city}, Colombia.`);
  return parts.join(', ');
}

/* ============================================================================
 * 2. LOS 10 LINEAMIENTOS INSTITUCIONALES DE AUDITORÍA (Formatos Revisión / Traducción / Pago)
 * ============================================================================ */
export interface InstitutionalLineamientoDef {
  id: string;
  number: number;
  mandatory: boolean;
  label: string;
  helper: string;
}

export const INSTITUTIONAL_LINEAMIENTOS: InstitutionalLineamientoDef[] = [
  {
    id: 'L1_AFILIACION',
    number: 1,
    mandatory: true,
    label: 'Cumplimiento de la normalización del nombre institucional (https://www.unisimon.edu.co/iie/afiliacion)',
    helper: 'Universidad Simón Bolívar, Facultad..., Centro..., Barranquilla/Cúcuta, Colombia.',
  },
  {
    id: 'L2_INDEXACION',
    number: 2,
    mandatory: true,
    label: 'Indexación vigente en Web of Science (WoS) o Scopus',
    helper: 'Verificar cobertura activa en Master Journal List o Scopus Sources.',
  },
  {
    id: 'L3_CUARTIL',
    number: 3,
    mandatory: true,
    label: 'Cuartil de la revista acorde al servicio solicitado (Q1/Q2 para Traducción y APC; Q1–Q4 en Revisión)',
    helper: 'Solicitudes Q3/Q4 en Traducción o APC requieren justificación/excepción expresa o Consorcio con estudiantes.',
  },
  {
    id: 'L4_VIGENCIA',
    number: 4,
    mandatory: true,
    label: 'Vigencia activa de la revista (coverage active y sin discontinuación reciente)',
    helper: 'Confirmar que la revista no aparezca como "coverage discontinued in Scopus".',
  },
  {
    id: 'L5_SIMILITUD',
    number: 5,
    mandatory: true,
    label: 'Porcentaje de similitud menor o igual al 20% (iThenticate)',
    helper: 'Tope máximo institucional: ≤ 20% excluyendo bibliografía y citas debidamente referenciadas.',
  },
  {
    id: 'L6_OPEN_ACCESS',
    number: 6,
    mandatory: false,
    label: 'La revista es de Acceso Abierto (Open Access) o permite Vía Verde (Res. 0773 de 2021)',
    helper: 'Obligatorio en solicitudes de Pago APC (salvo VoBo especial) y embargo ≤ 12 meses para repositorio Bonga.',
  },
  {
    id: 'L7_ROL_AUTOR',
    number: 7,
    mandatory: false,
    label: 'El autor declara explícitamente su rol en el artículo (CRediT / Autoría)',
    helper: 'Verificar declaración de contribución de autores en el manuscrito o formulario.',
  },
  {
    id: 'L8_CORRESPONDENCIA_USB',
    number: 8,
    mandatory: false,
    label: 'El autor de correspondencia tiene filiación principal Universidad Simón Bolívar',
    helper: 'Requisito esencial para patrocinio institucional de Traducción ENAGO y Pago APC.',
  },
  {
    id: 'L9_CREDITOS_PROYECTO',
    number: 9,
    mandatory: false,
    label: 'En los créditos/agradecimientos se incluye el nombre o código del proyecto (si aplica)',
    helper: 'Aplica cuando el artículo deriva de un proyecto interno o externo financiado.',
  },
  {
    id: 'L10_ENTIDAD_FINANCIADORA',
    number: 10,
    mandatory: false,
    label: 'En los créditos se incluye la entidad financiadora o patrocinadora (si aplica)',
    helper: 'Reconocimiento explícito a la Universidad Simón Bolívar y/o ente cofinanciador.',
  },
];

export function createEmptyComplianceChecklist(): Record<string, ComplianceValue> {
  const out: Record<string, ComplianceValue> = {};
  for (const l of INSTITUTIONAL_LINEAMIENTOS) {
    out[l.id] = 'PENDIENTE';
  }
  return out;
}

/* ============================================================================
 * 3. PROTOCOLO ANTI-REVISTAS DEPREDADORAS (15 PREGUNTAS OFICIALES + CLÁUSULA)
 * ============================================================================ */
export const VERIFICATION_ROUTE_STEPS = [
  {
    step: 1,
    title: 'Identificación y Origen del Contacto',
    desc: 'Desconfíe de invitaciones masivas por correo gratuito (@gmail, @yahoo), tono adulador o promesas de publicación express (< 60 días).',
  },
  {
    step: 2,
    title: 'Triangulación de URL y Detección de Clonación (Hijacking)',
    desc: 'Ingrese siempre a la revista desde el enlace oficial "Source Homepage" en Scopus o WoS Master Journal List, nunca desde enlaces recibidos por correo.',
  },
  {
    step: 3,
    title: 'Validación en Listas Blancas y Negras',
    desc: 'Confirme cobertura activa en Scopus/WoS/DOAJ/Publindex y descarte alertas en Beall’s List y Retraction Watch Hijacked Journal Checker.',
  },
  {
    step: 4,
    title: 'Auditoría de Métricas, Comité Editorial e IA',
    desc: 'Descarte métricas falsas (Global Impact Factor, SJIF); verifique ORCID del comité editorial y políticas éticas sobre IA e integridad de imágenes.',
  },
  {
    step: 5,
    title: 'Análisis de Volumen y Retractaciones',
    desc: 'Revise en SCImago que la revista no haya duplicado inexplicablemente su volumen de artículos en los últimos 2 años ni acumule retractaciones masivas.',
  },
  {
    step: 6,
    title: 'Transparencia Financiera y Ciencia Abierta (Res. 0773/2021)',
    desc: 'Verifique claridad de tarifas APC desde el inicio y que permita retener derechos / autoarchivo en el repositorio institucional Bonga (embargo ≤ 12 meses).',
  },
];

export const TRIANGULATION_LINKS = [
  { label: 'Scopus Sources', url: 'https://www.scopus.com/sources', tag: 'Lista Blanca' },
  { label: 'WoS Master Journal List', url: 'https://mjl.clarivate.com', tag: 'Lista Blanca' },
  { label: 'SCImago Journal Rank (SJR)', url: 'https://www.scimagojr.com', tag: 'Cuartiles y Volumen' },
  { label: 'DOAJ (Open Access)', url: 'https://doaj.org', tag: 'Acceso Abierto' },
  { label: 'ISSN Portal Oficial', url: 'https://portal.issn.org', tag: 'Identidad ISSN' },
  { label: 'Retraction Watch Hijacked Checker', url: 'https://retractionwatch.com/the-retraction-watch-hijacked-journal-checker/', tag: 'Clonación / Alerta' },
  { label: "Beall's List", url: 'https://beallslist.net', tag: 'Lista Negra' },
  { label: 'Open Policy Finder (Sherpa Romeo)', url: 'https://openpolicyfinder.jisc.ac.uk', tag: 'Vía Verde ≤12m' },
];

export const RESPONSIBILITY_CLAUSE_POINTS = [
  '1. He verificado directamente la URL oficial de la revista desde bases primarias (Scopus Sources o Master Journal List de Web of Science) para descartar portales clonados (hijacked journals).',
  '2. He comprobado que la revista mantiene cobertura vigente ("coverage active") y no utiliza métricas apócrifas como Global Impact Factor o SJIF.',
  '3. Conozco que la postulación en revistas depredadoras o clonadas compromete el buen nombre científico de la Universidad Simón Bolívar y no será objeto de financiación APC ni reconocimiento institucional.',
  '4. He revisado las condiciones de derechos patrimoniales y autoarchivo conforme a la Política Nacional de Ciencia Abierta (Resolución 0773 de 2021 — depósito en repositorio institucional Bonga con embargo máximo de 12 meses).',
  '5. Asumo como autor(a) principal / de correspondencia la veracidad de las respuestas consignadas en esta Lista de Verificación de 15 criterios.',
];

export const PREDATORY_QUESTIONS: PredatoryQuestionDef[] = [
  {
    id: 'Q1',
    number: 1,
    category: '1. Contacto y Promesas Editoriales',
    question: '¿La invitación a publicar llegó mediante correo masivo (spam), desde un dominio gratuito (@gmail, @yahoo), con tono excesivamente adulador o en un área ajena a su especialidad?',
    idealAnswer: 'NO',
    criticalIfWrong: false,
    warningLabel: 'Captación agresiva o spam editorial detectado (P1).',
  },
  {
    id: 'Q2',
    number: 2,
    category: '2. Identidad Web y Clonación',
    question: '¿La URL del sitio web de la revista coincide exactamente con el enlace oficial ("Source Homepage") registrado en Scopus, Web of Science o ISSN Portal?',
    idealAnswer: 'SI',
    criticalIfWrong: true,
    warningLabel: 'CRÍTICO: La URL no coincide con la fuente oficial — alto riesgo de revista secuestrada/clonada (P2).',
  },
  {
    id: 'Q3',
    number: 3,
    category: '1. Contacto y Promesas Editoriales',
    question: '¿La revista promete tiempos de revisión por pares, aceptación o publicación inusualmente rápidos (menores a 60 días o "fast-track" garantizado)?',
    idealAnswer: 'NO',
    criticalIfWrong: false,
    warningLabel: 'Promesa de aceptación express (< 60 días) incompatible con arbitraje riguroso (P3).',
  },
  {
    id: 'Q4',
    number: 4,
    category: '2. Identidad Web y Clonación',
    question: '¿El sitio web presenta errores ortográficos/gramaticales graves, logotipos o imágenes distorsionadas, enlaces rotos o publicidad comercial intrusiva?',
    idealAnswer: 'NO',
    criticalIfWrong: false,
    warningLabel: 'Deficiencias severas de calidad e identidad digital en el portal web (P4).',
  },
  {
    id: 'Q5',
    number: 5,
    category: '2. Identidad Web y Clonación',
    question: '¿El título de la revista imita de forma confusa a una revista prestigiosa agregando prefijos genéricos como "International", "Global", "World" o "American"?',
    idealAnswer: 'NO',
    criticalIfWrong: false,
    warningLabel: 'Posible mimetismo nominal con revista consolidada (P5).',
  },
  {
    id: 'Q6',
    number: 6,
    category: '3. Indexación e Indicadores Bibliométricos',
    question: '¿La revista se encuentra actualmente ACTIVA ("coverage active") en Listas Blancas reconocidas (Scopus, Web of Science, DOAJ o Publindex)?',
    idealAnswer: 'SI',
    criticalIfWrong: true,
    warningLabel: 'CRÍTICO: La revista no presenta indexación activa verificada en Listas Blancas (P6).',
  },
  {
    id: 'Q7',
    number: 7,
    category: '3. Indexación e Indicadores Bibliométricos',
    question: '¿La revista o su casa editorial aparece reportada en Listas Negras o alertas (Beall’s List, Predatory Journals List o Retraction Watch Hijacked Journal Checker)?',
    idealAnswer: 'NO',
    criticalIfWrong: true,
    warningLabel: 'CRÍTICO: Reportada en listas negras o verificador de revistas secuestradas (P7).',
  },
  {
    id: 'Q8',
    number: 8,
    category: '3. Indexación e Indicadores Bibliométricos',
    question: '¿El portal exhibe indicadores bibliométricos falsos o engañosos (como "Global Impact Factor", "Universal Impact Factor", "SJIF" o "Index Copernicus" como factor de impacto)?',
    idealAnswer: 'NO',
    criticalIfWrong: true,
    warningLabel: 'CRÍTICO: Uso de métricas depredadoras o factores de impacto apócrifos (P8).',
  },
  {
    id: 'Q9',
    number: 9,
    category: '4. Integridad Editorial, IA y Volumen',
    question: 'Al verificar aleatoriamente 2 o 3 miembros del comité editorial en ORCID o páginas institucionales, ¿su filiación es real y reconocen pertenecer a la revista?',
    idealAnswer: 'SI',
    criticalIfWrong: false,
    warningLabel: 'Comité editorial no verificable en ORCID o portales institucionales (P9).',
  },
  {
    id: 'Q10',
    number: 10,
    category: '4. Integridad Editorial, IA y Volumen',
    question: '¿La revista declara políticas explícitas sobre detección de manipulación de imágenes/datos y uso ético de Inteligencia Artificial generativa?',
    idealAnswer: 'SI',
    criticalIfWrong: false,
    warningLabel: 'Ausencia de políticas visibles sobre integridad de datos e IA generativa (P10).',
  },
  {
    id: 'Q11',
    number: 11,
    category: '4. Integridad Editorial, IA y Volumen',
    question: 'Según SCImago ("Total Documents"), ¿la revista duplicó o multiplicó abruptamente su volumen anual de artículos en los últimos 2 años sin justificación académica?',
    idealAnswer: 'NO',
    criticalIfWrong: false,
    warningLabel: 'Inflación anómala del volumen anual de artículos publicados — posible fábrica de papers / números especiales masivos (P11).',
  },
  {
    id: 'Q12',
    number: 12,
    category: '4. Integridad Editorial, IA y Volumen',
    question: '¿Registra un número inusualmente alto de retractaciones en los últimos 24 meses según Retraction Watch Database?',
    idealAnswer: 'NO',
    criticalIfWrong: false,
    warningLabel: 'Alta incidencia reciente de retractaciones en los últimos 24 meses (P12).',
  },
  {
    id: 'Q13',
    number: 13,
    category: '4. Integridad Editorial, IA y Volumen',
    question: '¿Detalla claramente su modalidad de evaluación por pares (simple ciego, doble ciego o abierto), políticas antiplagio y adhesión a lineamientos COPE?',
    idealAnswer: 'SI',
    criticalIfWrong: false,
    warningLabel: 'Proceso de arbitraje por pares o adhesión ética COPE poco transparente (P13).',
  },
  {
    id: 'Q14',
    number: 14,
    category: '5. Transparencia Financiera y Ciencia Abierta',
    question: '¿El monto exacto y la moneda del cargo por procesamiento (APC) —o su gratuidad— están publicados con total claridad antes del envío del manuscrito?',
    idealAnswer: 'SI',
    criticalIfWrong: false,
    warningLabel: 'Opacidad en costos editoriales / cargos ocultos de publicación (P14).',
  },
  {
    id: 'Q15',
    number: 15,
    category: '5. Transparencia Financiera y Ciencia Abierta',
    question: '¿Permite conservar derechos de autor mediante licencias abiertas (ej. Creative Commons CC BY) o autoarchivar versión aceptada en Bonga con embargo ≤ 12 meses (Res. 0773/2021)?',
    idealAnswer: 'SI',
    criticalIfWrong: false,
    warningLabel: 'Restricción severa de derechos o embargo superior a 12 meses frente a Res. 0773/2021 (P15).',
  },
];

export const PUBLISHERS_UNDER_REVIEW = ['mdpi', 'frontiers', 'hindawi'];

export function evaluateJournalSuitability(
  answers: Record<string, 'SI' | 'NO'>,
  publisherName?: string,
  quartile?: string
): {
  verdict: PredatoryVerdict;
  favorableCount: number;
  criticalFailures: string[];
  warnings: string[];
} {
  const criticalFailures: string[] = [];
  const warnings: string[] = [];
  let favorableCount = 0;

  for (const q of PREDATORY_QUESTIONS) {
    const ans = answers[q.id];
    if (!ans) continue;
    if (ans === q.idealAnswer) {
      favorableCount++;
    } else if (q.criticalIfWrong) {
      criticalFailures.push(q.warningLabel);
    } else {
      warnings.push(q.warningLabel);
    }
  }

  const pubNorm = normText(publisherName || '');
  if (pubNorm && PUBLISHERS_UNDER_REVIEW.some((p) => pubNorm.includes(p))) {
    warnings.push(
      `Casa editorial (${publisherName}) sujeta a revisión reforzada de números especiales y pertinencia según Lineamiento de Publicación 2026.`
    );
  }

  if (quartile === 'Q3' || quartile === 'Q4') {
    warnings.push(
      `Revista clasificada en ${quartile}: apta para revisión de similitud, pero para patrocinio de Traducción o APC se priorizan Q1 y Q2 salvo excepción autorizada.`
    );
  }

  // Red flags on core operational risk questions (Q1, Q3, Q4, Q5, Q11, Q12)
  const severeWarningIds = ['Q1', 'Q3', 'Q4', 'Q5', 'Q11', 'Q12'];
  const severeRedFlagsCount = severeWarningIds.filter((id) => {
    const def = PREDATORY_QUESTIONS.find((d) => d.id === id)!;
    return answers[id] && answers[id] !== def.idealAnswer;
  }).length;

  let verdict: PredatoryVerdict = 'IDONEA';
  if (criticalFailures.length > 0 || severeRedFlagsCount >= 2) {
    verdict = 'NO_IDONEA';
  } else if (warnings.length > 0 || favorableCount < 15) {
    verdict = 'SEGUNDA_VERIFICACION';
  }

  return {
    verdict,
    favorableCount,
    criticalFailures,
    warnings,
  };
}

export function buildPolicyAlertsForService(
  article: Partial<ScientificArticle>,
  service: 'TRADUCCION' | 'APC'
): string[] {
  const alerts: string[] = [];
  if (article.correspondingAuthorIsUSB === false) {
    alerts.push('El autor de correspondencia no figura con filiación principal Universidad Simón Bolívar.');
  }
  if (article.quartile && article.quartile !== 'Q1' && article.quartile !== 'Q2') {
    alerts.push(
      `La revista está en cuartil ${article.quartile}. El Lineamiento 2026 prioriza revistas Scopus/WoS Q1 y Q2 (requiere revisión de excepción).`
    );
  }
  if (article.indexing && !article.indexing.includes('Scopus') && !article.indexing.includes('WoS')) {
    alerts.push(`Indexación declarada (${article.indexing}): se exige cobertura vigente en Scopus o Web of Science.`);
  }
  if (service === 'APC') {
    if (article.isOpenAccess === false) {
      alerts.push('La revista no está marcada como Open Access (verificar que no sea cobro híbrido no cubierto sin VoBo especial).');
    }
    if (article.hasStudentCoauthors && !article.usesConsorcioColombia) {
      alerts.push(
        'Coautoría con estudiantes detectada: verificar disponibilidad de acuerdos transformativos del Consorcio Colombia antes de desembolso APC.'
      );
    }
    const pubNorm = normText(article.publisher || article.journalName || '');
    if (PUBLISHERS_UNDER_REVIEW.some((p) => pubNorm.includes(p))) {
      alerts.push('Editorial bajo evaluación institucional (ej. MDPI / Frontiers / Hindawi): requiere verificación estricta de reputación.');
    }
    if (article.predatoryCheck?.verdict === 'NO_IDONEA') {
      alerts.push('ALERTA ROJA: El Test de Idoneidad de Revista arrojó resultado "Revista No Idónea".');
    } else if (article.predatoryCheck?.verdict === 'SEGUNDA_VERIFICACION') {
      alerts.push('El Test de Idoneidad de Revista sugiere "Segunda Verificación" por parte del Departamento de Publicaciones.');
    } else if (!article.predatoryCheck?.completed) {
      alerts.push('Aún no se ha diligenciado el Test de 15 preguntas de Idoneidad Editorial de la revista.');
    }
  }
  return alerts;
}

export function recomputeArticleCosts(article: ScientificArticle): ScientificArticle {
  const approvedTranslationStatuses: TranslationStatus[] = [
    'APROBADA_DIRECCION',
    'EN_TRADUCCION_PROVEEDOR',
    'ENTREGADA_AUTOR',
    'REQUIERE_AJUSTE_PROVEEDOR',
    'FINALIZADA',
  ];
  const translationCostUSD =
    article.translationService?.active &&
    approvedTranslationStatuses.includes(article.translationService.status)
      ? Number(article.translationService.quotedAmountUSD || 0)
      : 0;

  const apcCostCOP =
    article.apcService?.active && article.apcService.status === 'PAGADO'
      ? Number(article.apcService.paidAmountCOP || 0)
      : 0;

  return {
    ...article,
    translationCostUSD,
    apcCostCOP,
  };
}

/* ============================================================================
 * 4. DIAGNÓSTICO CANÓNICO DE SUBSANACIÓN Y RECHAZO MOTIVADO POR SERVICIO
 * ============================================================================ */
export interface ArticleServiceDiagnosticItem {
  service: 'SIMILITUD' | 'TRADUCCION' | 'APC' | 'REPORTE_METRIK';
  serviceKey: 'similitud' | 'traduccion' | 'apc' | 'publicacion';
  serviceLabel: string;
  status: string;
  kind: 'SUBSANAR' | 'RECHAZADO';
  stageLabel: string;
  actorName: string;
  at?: string;
  reason: string;
  reportPdfUrl?: string;
  attemptInfo?: string;
}

export interface ArticleActionRequiredSummary {
  hasSubsanacionPending: boolean;
  hasTerminalRejection: boolean;
  primarySubsanarServiceKey: 'similitud' | 'traduccion' | 'apc' | 'publicacion' | null;
  items: ArticleServiceDiagnosticItem[];
}

export function isTerminalRejectedServiceStatus(
  service: 'SIMILITUD' | 'TRADUCCION' | 'APC',
  status?: string | null
): boolean {
  if (!status) return false;
  switch (service) {
    case 'SIMILITUD':
      return status === 'RECHAZADO_MAX_INTENTOS' || status === 'RECHAZADO_PUBLICACIONES';
    case 'TRADUCCION':
      return status === 'RECHAZADA_DIRECCION' || status === 'RECHAZADA_PUBLICACIONES';
    case 'APC':
      return status === 'RECHAZADO';
    default:
      return false;
  }
}

function findLatestServiceAuditEntry(
  auditTrail: ArticleAuditEntry[] | undefined,
  service: ArticleAuditEntry['service']
): ArticleAuditEntry | undefined {
  if (!Array.isArray(auditTrail) || auditTrail.length === 0) return undefined;
  let best: ArticleAuditEntry | undefined;
  let bestTs = -Infinity;
  for (const entry of auditTrail) {
    if (entry?.service !== service) continue;
    const ts = entry.at ? Date.parse(entry.at) : NaN;
    if (!best) {
      best = entry;
      bestTs = Number.isNaN(ts) ? -Infinity : ts;
    } else if (!Number.isNaN(ts) && ts > bestTs) {
      best = entry;
      bestTs = ts;
    }
  }
  return best;
}

export function extractArticleServiceActionRequired(
  article: ScientificArticle
): ArticleActionRequiredSummary {
  const items: ArticleServiceDiagnosticItem[] = [];
  const defaultProfessional = article.assignedProfessionalName?.trim() || 'Departamento de Publicaciones';

  // 1. SIMILITUD
  const ss = article.similarityService;
  if (ss && ss.active !== false) {
    const attempts = Array.isArray(ss.attempts) ? ss.attempts : [];
    const lastAttempt = attempts.length > 0 ? attempts[attempts.length - 1] : undefined;
    const lastSimAudit = findLatestServiceAuditEntry(article.auditTrail, 'SIMILITUD');

    if (ss.status === 'DEVUELTO_FORMAL') {
      const reason =
        ss.formalReturn?.comments?.trim() ||
        lastSimAudit?.detail?.trim() ||
        lastSimAudit?.action?.trim() ||
        'Ajustar formato o archivo adjunto del manuscrito.';
      items.push({
        service: 'SIMILITUD',
        serviceKey: 'similitud',
        serviceLabel: 'Revisión de Similitud (Compilatio)',
        status: ss.status,
        kind: 'SUBSANAR',
        stageLabel: 'Revisión Formal Publicaciones (sin consumir intento)',
        actorName:
          ss.formalReturn?.returnedBy?.trim() ||
          lastSimAudit?.actorName?.trim() ||
          defaultProfessional,
        at: ss.formalReturn?.returnedAt || lastSimAudit?.at || article.updatedAt,
        reason,
      });
    } else if (ss.status === 'REQUIERE_AJUSTES') {
      const attemptNum = lastAttempt?.attemptNumber ?? (ss.currentAttempt > 0 ? ss.currentAttempt : 1);
      const pct = lastAttempt?.similarityPct ?? ss.latestPercentage;
      const fallbackPctText =
        pct != null
          ? `${pct}% > 20% — reducir similitud y cargar nueva versión.`
          : 'Porcentaje > 20% — reducir similitud y cargar nueva versión.';
      items.push({
        service: 'SIMILITUD',
        serviceKey: 'similitud',
        serviceLabel: 'Revisión de Similitud (Compilatio)',
        status: ss.status,
        kind: 'SUBSANAR',
        stageLabel: 'Evaluación Compilatio',
        actorName:
          lastAttempt?.reviewedBy?.trim() ||
          lastSimAudit?.actorName?.trim() ||
          defaultProfessional,
        at: lastAttempt?.reviewedAt || lastSimAudit?.at || article.updatedAt,
        reason: lastAttempt?.observations?.trim() || fallbackPctText,
        reportPdfUrl: lastAttempt?.reportPdfUrl || undefined,
        attemptInfo: `Intento ${attemptNum} de 3`,
      });
    } else if (ss.status === 'RECHAZADO_MAX_INTENTOS' || ss.status === 'RECHAZADO_PUBLICACIONES') {
      const isPubReject = ss.status === 'RECHAZADO_PUBLICACIONES';
      const attemptNum = lastAttempt?.attemptNumber ?? (ss.currentAttempt > 0 ? ss.currentAttempt : 3);
      const reason = isPubReject
        ? ss.formalReturn?.comments?.trim() ||
          lastAttempt?.observations?.trim() ||
          lastSimAudit?.detail?.trim() ||
          'Solicitud de similitud rechazada definitivamente por el Departamento de Publicaciones.'
        : lastAttempt?.observations?.trim() ||
          ss.formalReturn?.comments?.trim() ||
          lastSimAudit?.detail?.trim() ||
          'Se alcanzó el tope máximo de 3 intentos en Compilatio con similitud superior al 20%.';
      items.push({
        service: 'SIMILITUD',
        serviceKey: 'similitud',
        serviceLabel: 'Revisión de Similitud (Compilatio)',
        status: ss.status,
        kind: 'RECHAZADO',
        stageLabel: isPubReject
          ? 'Departamento de Publicaciones'
          : 'Evaluación Compilatio',
        actorName: isPubReject
          ? ss.formalReturn?.returnedBy?.trim() ||
            lastSimAudit?.actorName?.trim() ||
            defaultProfessional
          : lastAttempt?.reviewedBy?.trim() ||
            ss.formalReturn?.returnedBy?.trim() ||
            lastSimAudit?.actorName?.trim() ||
            defaultProfessional,
        at: isPubReject
          ? ss.formalReturn?.returnedAt || lastSimAudit?.at || lastAttempt?.reviewedAt || article.updatedAt
          : lastAttempt?.reviewedAt || ss.formalReturn?.returnedAt || lastSimAudit?.at || article.updatedAt,
        reason,
        reportPdfUrl: lastAttempt?.reportPdfUrl || undefined,
        attemptInfo: isPubReject ? undefined : `Intento ${attemptNum} de 3`,
      });
    }
  }

  // 2. TRADUCCION
  const ts = article.translationService;
  if (ts && ts.active !== false) {
    const lastTransAudit = findLatestServiceAuditEntry(article.auditTrail, 'TRADUCCION');
    if (ts.status === 'DEVUELTA_CORRECCION') {
      const dirNeg = Boolean(ts.directorDecision && ts.directorDecision.approved === false);
      const pubNeg = Boolean(ts.publicationsReview && ts.publicationsReview.approved === false);
      const useDirector =
        dirNeg &&
        (!pubNeg ||
          !ts.publicationsReview?.reviewedAt ||
          !ts.directorDecision?.decidedAt ||
          Date.parse(ts.directorDecision.decidedAt) >= Date.parse(ts.publicationsReview.reviewedAt));

      if (useDirector) {
        items.push({
          service: 'TRADUCCION',
          serviceKey: 'traduccion',
          serviceLabel: 'Traducción / Edición ENAGO',
          status: ts.status,
          kind: 'SUBSANAR',
          stageLabel: 'Dirección de Investigación',
          actorName:
            ts.directorDecision?.decidedBy?.trim() ||
            lastTransAudit?.actorName?.trim() ||
            'Dirección de Investigación',
          at: ts.directorDecision?.decidedAt || lastTransAudit?.at || article.updatedAt,
          reason:
            ts.directorDecision?.comments?.trim() ||
            ts.publicationsReview?.comments?.trim() ||
            lastTransAudit?.detail?.trim() ||
            'Subsanar observaciones de la solicitud de traducción ENAGO.',
        });
      } else {
        items.push({
          service: 'TRADUCCION',
          serviceKey: 'traduccion',
          serviceLabel: 'Traducción / Edición ENAGO',
          status: ts.status,
          kind: 'SUBSANAR',
          stageLabel: 'Departamento de Publicaciones',
          actorName:
            ts.publicationsReview?.reviewedBy?.trim() ||
            lastTransAudit?.actorName?.trim() ||
            defaultProfessional,
          at: ts.publicationsReview?.reviewedAt || lastTransAudit?.at || article.updatedAt,
          reason:
            ts.publicationsReview?.comments?.trim() ||
            lastTransAudit?.detail?.trim() ||
            'Subsanar observaciones de la solicitud de traducción ENAGO.',
        });
      }
    } else if (ts.status === 'RECHAZADA_DIRECCION' || ts.status === 'RECHAZADA_PUBLICACIONES') {
      const isDirReject = ts.status === 'RECHAZADA_DIRECCION';
      items.push({
        service: 'TRADUCCION',
        serviceKey: 'traduccion',
        serviceLabel: 'Traducción / Edición ENAGO',
        status: ts.status,
        kind: 'RECHAZADO',
        stageLabel: isDirReject ? 'Dirección de Investigación' : 'Departamento de Publicaciones',
        actorName: isDirReject
          ? ts.directorDecision?.decidedBy?.trim() ||
            lastTransAudit?.actorName?.trim() ||
            'Dirección de Investigación'
          : ts.publicationsReview?.reviewedBy?.trim() ||
            lastTransAudit?.actorName?.trim() ||
            defaultProfessional,
        at: isDirReject
          ? ts.directorDecision?.decidedAt || lastTransAudit?.at || article.updatedAt
          : ts.publicationsReview?.reviewedAt || lastTransAudit?.at || article.updatedAt,
        reason: isDirReject
          ? ts.directorDecision?.comments?.trim() ||
            ts.publicationsReview?.comments?.trim() ||
            lastTransAudit?.detail?.trim() ||
            'Solicitud de traducción no aprobada por Dirección de Investigación.'
          : ts.publicationsReview?.comments?.trim() ||
            ts.directorDecision?.comments?.trim() ||
            lastTransAudit?.detail?.trim() ||
            'Solicitud de traducción rechazada por el Departamento de Publicaciones.',
      });
    }
  }

  // 3. APC
  const as = article.apcService;
  if (as && as.active !== false && (as.status === 'DEVUELTO_CORRECCION' || as.status === 'RECHAZADO')) {
    const lastApcAudit = findLatestServiceAuditEntry(article.auditTrail, 'APC');
    interface ApcNegativeCandidate {
      stageLabel: string;
      actorName: string;
      at?: string;
      comments?: string;
    }
    const candidates: ApcNegativeCandidate[] = [];
    if (
      as.vicerrectoriaAuth &&
      (!as.vicerrectoriaAuth.authorized ||
        as.vicerrectoriaAuth.disposition === 'DEVUELTO_CORRECCION' ||
        as.vicerrectoriaAuth.disposition === 'RECHAZADO')
    ) {
      candidates.push({
        stageLabel: 'Vicerrectoría de Investigación',
        actorName: as.vicerrectoriaAuth.decidedBy,
        at: as.vicerrectoriaAuth.decidedAt,
        comments: as.vicerrectoriaAuth.comments,
      });
    }
    if (
      as.directorVoBo &&
      (!as.directorVoBo.approved ||
        as.directorVoBo.disposition === 'DEVUELTO_CORRECCION' ||
        as.directorVoBo.disposition === 'RECHAZADO')
    ) {
      candidates.push({
        stageLabel: 'Dirección de Investigación',
        actorName: as.directorVoBo.decidedBy,
        at: as.directorVoBo.decidedAt,
        comments: as.directorVoBo.comments,
      });
    }
    if (
      as.projectsReview &&
      (!as.projectsReview.bankVerified ||
        as.projectsReview.disposition === 'DEVUELTO_CORRECCION' ||
        as.projectsReview.disposition === 'RECHAZADO')
    ) {
      candidates.push({
        stageLabel: 'Coordinación de Proyectos',
        actorName: as.projectsReview.reviewedBy,
        at: as.projectsReview.reviewedAt,
        comments: as.projectsReview.comments,
      });
    }
    if (
      as.publicationsReview &&
      (!as.publicationsReview.approved ||
        as.publicationsReview.disposition === 'DEVUELTO_CORRECCION' ||
        as.publicationsReview.disposition === 'RECHAZADO')
    ) {
      candidates.push({
        stageLabel: 'Departamento de Publicaciones',
        actorName: as.publicationsReview.reviewedBy,
        at: as.publicationsReview.reviewedAt,
        comments: as.publicationsReview.comments,
      });
    }

    let chosen: ApcNegativeCandidate | undefined;
    let chosenTs = -Infinity;
    for (const c of candidates) {
      const tsNum = c.at ? Date.parse(c.at) : NaN;
      if (!chosen) {
        chosen = c;
        chosenTs = Number.isNaN(tsNum) ? -Infinity : tsNum;
      } else if (!Number.isNaN(tsNum) && tsNum > chosenTs) {
        chosen = c;
        chosenTs = tsNum;
      }
    }

    const isReject = as.status === 'RECHAZADO';
    items.push({
      service: 'APC',
      serviceKey: 'apc',
      serviceLabel: 'Apoyo Pago APC',
      status: as.status,
      kind: isReject ? 'RECHAZADO' : 'SUBSANAR',
      stageLabel: chosen?.stageLabel || 'Departamento de Publicaciones',
      actorName:
        chosen?.actorName?.trim() ||
        lastApcAudit?.actorName?.trim() ||
        defaultProfessional,
      at: chosen?.at || lastApcAudit?.at || article.updatedAt,
      reason:
        chosen?.comments?.trim() ||
        lastApcAudit?.detail?.trim() ||
        (isReject
          ? 'Solicitud de apoyo APC no aprobada.'
          : 'Subsanar documentación o datos de la solicitud de apoyo APC.'),
    });
  }

  // 4. REPORTE_METRIK
  const pr = article.publicationReport;
  if (pr?.active && pr.status === 'OBSERVADA') {
    const lastRepAudit = findLatestServiceAuditEntry(article.auditTrail, 'REPORTE_METRIK');
    items.push({
      service: 'REPORTE_METRIK',
      serviceKey: 'publicacion',
      serviceLabel: 'Reporte de Publicación (Metri-K)',
      status: pr.status,
      kind: 'SUBSANAR',
      stageLabel: 'Validación Bibliométrica Publicaciones',
      actorName:
        pr.validatedBy?.trim() ||
        lastRepAudit?.actorName?.trim() ||
        defaultProfessional,
      at: pr.validatedAt || lastRepAudit?.at || article.updatedAt,
      reason: pr.observations?.trim() || 'Verificar metadatos o soporte de publicación.',
    });
  }

  const primarySubsanarServiceKey = items.find((i) => i.kind === 'SUBSANAR')?.serviceKey ?? null;

  return {
    hasSubsanacionPending: primarySubsanarServiceKey !== null,
    hasTerminalRejection: items.some((i) => i.kind === 'RECHAZADO'),
    primarySubsanarServiceKey,
    items,
  };
}
