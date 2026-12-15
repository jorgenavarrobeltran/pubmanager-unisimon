import { normalizeAppRole } from '@/lib/roleAccessMatrix';

export const CURRENT_PRIVACY_POLICY_VERSION = '2026.1' as const;

/**
 * Interruptor de despliegue gradual:
 * - `true`: el bloqueo obligatorio de aceptación solo se activa para el rol `admin`
 *   durante revisión y validación piloto en vivo.
 * - `false`: activa la exigencia obligatoria de aceptación para todos los usuarios autenticados de SIGED.
 */
export const PRIVACY_PILOT_ONLY_ADMIN = false;
export const PRIVACY_PILOT_ONLY_JORGE = PRIVACY_PILOT_ONLY_ADMIN;

export const UNISIMON_HABEAS_DATA_EMAIL = 'habeasdata@unisimon.edu.co' as const;
export const UNISIMON_OFFICIAL_PRIVACY_URL = 'https://www.unisimon.edu.co' as const;
export const UNISIMON_LEGAL_ENTITY = 'Universidad Simón Bolívar · NIT 890.104.633-9' as const;

export type PrivacyConsentScope =
  | 'titular_y_encargado_confidencialidad'
  | 'titular_docente';

export interface PrivacyPolicySection {
  id: string;
  number: string;
  heading: string;
  paragraphs: string[];
  bullets?: string[];
}

export interface PrivacyPolicyDocument {
  version: string;
  scope: PrivacyConsentScope;
  audienceLabel: string;
  title: string;
  subtitle: string;
  shortSummary: string;
  shortCheckboxLabel: string;
  sections: PrivacyPolicySection[];
  checkboxDeclaration: string;
  auditFooterNotice: string;
}

export function resolvePrivacyConsentScope(role?: string | null): PrivacyConsentScope {
  if (!role || normalizeAppRole(role) === 'investigador') {
    return 'titular_docente';
  }
  return 'titular_y_encargado_confidencialidad';
}

export function isPrivacyAdminRole(role?: string | null): boolean {
  return Boolean(role && normalizeAppRole(role) === 'admin');
}

export function isPrivacyConsentGateApplicableForUser(role?: string | null): boolean {
  if (!role) return false;
  if (PRIVACY_PILOT_ONLY_ADMIN) {
    return isPrivacyAdminRole(role);
  }
  return Boolean(role);
}

export function shouldEnforcePrivacyConsent(params: {
  role?: string | null;
  acceptedVersion?: string | null;
  email?: string | null;
}): boolean {
  void params.email;
  if (params.role !== undefined) {
    if (!isPrivacyConsentGateApplicableForUser(params.role)) {
      return false;
    }
  } else if (PRIVACY_PILOT_ONLY_ADMIN) {
    return false;
  }
  return params.acceptedVersion !== CURRENT_PRIVACY_POLICY_VERSION;
}

const STAFF_AND_ALLIES_POLICY: PrivacyPolicyDocument = {
  version: CURRENT_PRIVACY_POLICY_VERSION,
  scope: 'titular_y_encargado_confidencialidad',
  audienceLabel: 'Equipo Editorial, Directivos, Decanaturas y Aliados Institucionales',
  title:
    'Autorización de Tratamiento de Datos Personales y Compromiso Institucional de Confidencialidad',
  subtitle:
    'Sistema de Gestión Editorial de Libros y Revistas Científicas (SIGED) · Departamento de Publicaciones',
  shortSummary:
    'Tus datos institucionales se tratan exclusivamente para la operación y trazabilidad de SIGED (Ley 1581 de 2012). Por los permisos de tu rol, el acceso conlleva deber de reserva sobre registros internos, manuscritos y datos personales consultados.',
  shortCheckboxLabel:
    'Acepto la Política de Tratamiento de Datos Personales de Unisimón (v2026.1) y el compromiso institucional de confidencialidad.',
  sections: [
    {
      id: 'responsable',
      number: '01',
      heading: 'Responsable del Tratamiento y Marco Normativo Colombiano',
      paragraphs: [
        'La Universidad Simón Bolívar (NIT 890.104.633-9), institución de educación superior con domicilios principales en Barranquilla (Cra. 59 No. 59-65) y Cúcuta (Av. 3 No. 13-34, La Playa), actúa como Responsable del Tratamiento de los datos registrados en SIGED, en cumplimiento del Artículo 15 de la Constitución Política de Colombia, la Ley Estatutaria 1581 de 2012, el Decreto Único Reglamentario 1074 de 2015 (Capítulo 25), las Circulares Externas 002 de 2024 y 003 de 2025 de la Superintendencia de Industria y Comercio (SIC) y la Política Institucional de Tratamiento de Datos Personales.',
      ],
    },
    {
      id: 'finalidades',
      number: '02',
      heading: 'Finalidades del Tratamiento de sus Datos como Usuario Autorizado',
      paragraphs: [
        'Sus datos de identificación institucional (nombre completo, documento, correo @unisimon.edu.co, cargo, dependencia o facultad, identificadores académicos y bitácora de actuaciones en la plataforma) son tratados exclusivamente para:',
      ],
      bullets: [
        'Autenticación segura, control de acceso basado en roles (RBAC), cierre preventivo de sesión por inactividad y auditoría de seguridad informática.',
        'Gestión trazable de procesos editoriales, vistos buenos electrónicos, asignación de tareas y emisión o validación por código QR de certificados y avales bajo lineamientos Minciencias.',
        'Consolidación de analítica bibliométrica, seguimiento presupuestal e indicadores institucionales de acreditación e investigación.',
      ],
    },
    {
      id: 'confidencialidad',
      number: '03',
      heading: 'Compromiso de Confidencialidad, Reserva y Circulación Restringida',
      paragraphs: [
        'En razón de los privilegios asignados a su rol directivo, editorial, administrativo o de aliado técnico, usted accede a registros internos de circulación restringida. Como condición de acceso, usted se obliga a:',
      ],
      bullets: [
        'Guardar estricta reserva sobre números de identificación, manuscritos inéditos, informes de similitud (Compilatio), órdenes de traducción (ENAGO), apoyos APC, ejecución financiera y expedientes docentes (Art. 4 lit. h de la Ley 1581 de 2012).',
        'Abstenerse de compartir credenciales, descargar bases de datos para fines ajenos a su cargo o divulgar información reservada a terceros no autorizados, conforme al régimen de protección de datos e información de la Ley 1273 de 2009.',
        'Cumplir el principio de minimización de datos y abstenerse de ingresar documentos inéditos de terceros o listados con datos personales en servicios externos de inteligencia artificial no autorizados por la Universidad (Circular Externa 002 de 2024 SIC).',
      ],
    },
    {
      id: 'derechos',
      number: '04',
      heading: 'Derechos de Habeas Data y Canal Oficial de Atención',
      paragraphs: [
        'Como titular puede conocer, actualizar y rectificar sus datos, solicitar prueba de esta autorización o formular consultas y reclamos gratuitos ante la Oficina Jurídica — Área de Protección de Datos Personales en el correo oficial habeasdata@unisimon.edu.co o consultando la política institucional vigente en www.unisimon.edu.co.',
      ],
    },
  ],
  checkboxDeclaration:
    'He leído y acepto de manera previa, expresa e informada la Política de Tratamiento de Datos Personales de la Universidad Simón Bolívar (Versión 2026.1), autorizo el tratamiento de mis datos institucionales en SIGED y asumo el Compromiso de Confidencialidad y Reserva sobre la información a la que acceda desde mi perfil.',
  auditFooterNotice:
    'Conforme al Artículo 2.2.2.25.2.5 del Decreto 1074 de 2015 (Prueba de la Autorización), al confirmar se registrará constancia electrónica auditable con fecha, hora exacta, versión de política, dirección IP y huella criptográfica SHA-256.',
};

const RESEARCHER_POLICY: PrivacyPolicyDocument = {
  version: CURRENT_PRIVACY_POLICY_VERSION,
  scope: 'titular_docente',
  audienceLabel: 'Docentes, Investigadores y Autores Institucionales',
  title:
    'Autorización de Tratamiento de Datos Personales y Gestión de Producción Académica',
  subtitle:
    'Sistema de Gestión Editorial de Libros y Revistas Científicas (SIGED) · Departamento de Publicaciones',
  shortSummary:
    'Tus datos personales y académicos se tratan conforme a la Política Oficial de la Universidad Simón Bolívar (Ley 1581 de 2012) para trámites editoriales, analítica bibliométrica y expedición de certificados con código QR.',
  shortCheckboxLabel:
    'Acepto la Política de Tratamiento de Datos Personales de la Universidad Simón Bolívar (v2026.1) para el uso de SIGED.',
  sections: [
    {
      id: 'responsable',
      number: '01',
      heading: 'Responsable del Tratamiento y Marco Normativo Colombiano',
      paragraphs: [
        'La Universidad Simón Bolívar (NIT 890.104.633-9), institución de educación superior con domicilios principales en Barranquilla (Cra. 59 No. 59-65) y Cúcuta (Av. 3 No. 13-34, La Playa), actúa como Responsable del Tratamiento de los datos personales y académicos registrados en SIGED, conforme al Artículo 15 de la Constitución Política, la Ley Estatutaria 1581 de 2012, el Decreto Único Reglamentario 1074 de 2015, la Circular Externa 002 de 2024 de la SIC y la Política Institucional de Tratamiento de Datos Personales.',
      ],
    },
    {
      id: 'finalidades',
      number: '02',
      heading: 'Finalidades Académicas, Editoriales y Bibliométricas',
      paragraphs: [
        'Sus datos de identificación institucional y perfil académico (nombre, documento de identidad, correo @unisimon.edu.co, facultad, grupo de investigación, códigos ORCID / Scopus Author ID / CvLAC y metadatos de sus obras) serán tratados para:',
      ],
      bullets: [
        'Gestionar sus solicitudes editoriales y de apoyo a la publicación: evaluación de similitud (Compilatio Magister+), traducción o corrección de estilo (ENAGO), financiación APC, mentorías científicas, libros, capítulos y revistas OJS.',
        'Expedir certificados oficiales y avales editoriales con firma institucional y código QR público de verificación de autenticidad.',
        'Consolidar indicadores bibliométricos, clasificación en Objetivos de Desarrollo Sostenible (ODS) e informes de acreditación (CNA) y medición de grupos (Minciencias), cruzando metadatos públicos con bases científicas (Scopus, Dimensions AI, OpenAlex y Repositorio Bonga).',
      ],
    },
    {
      id: 'ia_y_seguridad',
      number: '03',
      heading: 'Datos Sensibles, Uso Responsable de IA y Protección de Cuenta',
      paragraphs: [
        'SIGED no exige el suministro de datos personales sensibles para trámites editoriales; cuando excepcionalmente se consulten datos de enfoque diferencial o accesibilidad, su respuesta será enteramente facultativa (Art. 6 de la Ley 1581 de 2012). Los procesos automatizados de clasificación temática operan sobre metadatos académicos publicados bajo criterios de minimización (Circular Externa 002 de 2024 SIC) y su sesión cuenta con desconexión automática por inactividad.',
      ],
    },
    {
      id: 'derechos',
      number: '04',
      heading: 'Derechos del Titular (Habeas Data) y Canal Oficial',
      paragraphs: [
        'Usted tiene derecho a conocer, actualizar y rectificar sus datos personales, solicitar prueba de la autorización otorgada, conocer el uso dado a su información y radicar consultas o reclamos gratuitos ante la Oficina Jurídica — Área de Protección de Datos Personales al correo habeasdata@unisimon.edu.co o en el portal oficial www.unisimon.edu.co.',
      ],
    },
  ],
  checkboxDeclaration:
    'He leído y acepto de manera previa, expresa e informada la Política de Tratamiento de Datos Personales de la Universidad Simón Bolívar (Versión 2026.1) y autorizo el tratamiento de mis datos personales y académicos para las finalidades editoriales, bibliométricas y de certificación del sistema SIGED.',
  auditFooterNotice:
    'Conforme al Artículo 2.2.2.25.2.5 del Decreto 1074 de 2015 (Prueba de la Autorización), al confirmar se registrará constancia electrónica auditable con fecha, hora exacta, versión de política, dirección IP y huella criptográfica SHA-256.',
};

export function getPrivacyPolicyDocument(scope: PrivacyConsentScope): PrivacyPolicyDocument {
  return scope === 'titular_docente' ? RESEARCHER_POLICY : STAFF_AND_ALLIES_POLICY;
}

export function buildCanonicalPolicyPlainText(scope: PrivacyConsentScope): string {
  const doc = getPrivacyPolicyDocument(scope);
  const lines: string[] = [
    UNISIMON_LEGAL_ENTITY,
    `VERSION:${doc.version}`,
    `SCOPE:${doc.scope}`,
    `TITLE:${doc.title}`,
    `SUBTITLE:${doc.subtitle}`,
  ];
  for (const section of doc.sections) {
    lines.push(`[${section.number}] ${section.heading}`);
    for (const p of section.paragraphs) {
      lines.push(p);
    }
    if (section.bullets) {
      for (const b of section.bullets) {
        lines.push(`- ${b}`);
      }
    }
  }
  lines.push(`SHORT_SUMMARY:${doc.shortSummary}`);
  lines.push(`SHORT_CHECKBOX:${doc.shortCheckboxLabel}`);
  lines.push(`DECLARATION:${doc.checkboxDeclaration}`);
  return lines.join('\n');
}
