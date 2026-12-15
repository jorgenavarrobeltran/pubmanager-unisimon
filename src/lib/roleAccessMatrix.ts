export type Role =
  | 'admin'
  | 'vicerrector'
  | 'director'
  | 'decano_facultad'
  | 'coord_proyectos'
  | 'gestor_firmas'
  | 'editor_libros'
  | 'editor_revista'
  | 'editor_jefe'
  | 'admin_ojs'
  | 'coord_libros'
  | 'mentor'
  | 'asistente'
  | 'apoyo_metrik'
  | 'apoyo_biblioteca'
  | 'apoyo_aliado'
  | 'investigador';

// Matriz única de permisos por rol (compartida entre cliente y servidor)
export const ACCESS_MATRIX: Record<Role, Record<string, 'full' | 'read' | false>> = {
  // Jorge Armando Navarro Beltrán — Jefe del Departamento de Publicaciones
  admin: {
    'mi-panel': 'full', solicitar: 'full', dashboard: 'full', scopus: 'full', articulos: 'full', similitud: 'full', planner: 'full', journals: 'full', books: 'full', finances: 'full',
    aprobaciones: 'full', certificates: 'full', 'solicitar-certificado': 'full', policies: 'full', 'editors-school': 'full', jornadas: 'full',
    reports: 'full', settings: 'full', team: 'full', mentorias: 'full', apc: 'full', traducciones: 'full', docentes: 'full', 'auditoria-retorno': 'full',
  },
  // Dr. Luis Eduardo Ortiz Ospino (Vicerrector de Investigación, Extensión e Innovación) — Acceso a los 24 módulos (consulta ejecutiva + acción activa en Firmas/VoBo, Certificados y Panel Docente)
  vicerrector: {
    'mi-panel': 'full', solicitar: 'full', dashboard: 'read', scopus: 'read', articulos: 'full', similitud: 'read', planner: 'read', journals: 'read', books: 'read', finances: 'read',
    aprobaciones: 'full', certificates: 'read', 'solicitar-certificado': 'full', policies: 'read', 'editors-school': 'read', jornadas: 'read',
    reports: 'read', settings: 'read', team: 'read', mentorias: 'read', apc: 'read', traducciones: 'read', docentes: 'read', 'auditoria-retorno': 'read',
  },
  // Dra. Nataly Galán (Directora de Investigación) e Ing. Ivon Romero (Metri-K) — Vista Ejecutiva + Planificador Colaborativo + Docente Investigadora (Revistas solo en vista general /journals)
  director: {
    'mi-panel': 'full', solicitar: 'full', dashboard: 'read', scopus: 'read', articulos: 'full', similitud: 'read', planner: 'full', journals: 'read', books: 'read', finances: false,
    aprobaciones: false, certificates: false, 'solicitar-certificado': 'full', policies: false, 'editors-school': false, jornadas: false,
    reports: false, settings: false, team: false, mentorias: false, apc: 'read', traducciones: 'read', docentes: 'read', 'auditoria-retorno': 'read',
  },
  // Decanatura / Dirección de las 6 Facultades y Departamento Oficiales (ve únicamente su facultad en Mi Panel 360°)
  decano_facultad: {
    'mi-panel': 'full', solicitar: false, dashboard: false, scopus: false, articulos: false, similitud: false, planner: false, journals: false, books: false, finances: false,
    aprobaciones: false, certificates: false, 'solicitar-certificado': false, policies: false, 'editors-school': false, jornadas: false,
    reports: false, settings: false, team: false, mentorias: false, apc: false, traducciones: false, docentes: false, 'auditoria-retorno': false,
  },
  // Fernando Alberto Peñaranda — Coordinador de Proyectos (Bloque completo Artículos y Apoyos: Expedientes, Similitud, Traducciones ENAGO, Pagos APC, Auditoría y Retorno y Producción Scopus)
  coord_proyectos: {
    'mi-panel': false, solicitar: false, dashboard: false, scopus: 'full', articulos: 'full', similitud: 'full', planner: 'full', journals: false, books: false, finances: false,
    aprobaciones: false, certificates: false, 'solicitar-certificado': false, policies: false, 'editors-school': false, jornadas: false,
    reports: 'read', settings: false, team: false, mentorias: false, apc: 'full', traducciones: 'full', docentes: false, 'auditoria-retorno': 'full',
  },
  // Lizyany Coronado Martínez — Gestión de Firmas y Autorizaciones Vicerrectoría
  gestor_firmas: {
    'mi-panel': 'full', solicitar: 'read', dashboard: false, scopus: false, articulos: 'read', similitud: false, planner: false, journals: false, books: 'read', finances: false,
    aprobaciones: 'full', certificates: 'full', 'solicitar-certificado': 'read', policies: 'read', 'editors-school': false, jornadas: false,
    reports: false, settings: false, team: false, mentorias: false, apc: false, traducciones: false, docentes: false, 'auditoria-retorno': false,
  },
  // Yessica del Carmen Muñoz Reyes — Gestora Editorial
  editor_libros: {
    'mi-panel': 'full', solicitar: 'full', dashboard: 'read', scopus: 'read', articulos: 'full', similitud: 'full', planner: 'full', journals: 'full', books: 'full', finances: false,
    aprobaciones: 'full', certificates: 'full', 'solicitar-certificado': 'full', policies: 'read', 'editors-school': 'full', jornadas: 'full',
    reports: false, settings: false, team: false, mentorias: 'full', apc: false, traducciones: false, docentes: false, 'auditoria-retorno': false,
  },
  // Alejandro, Heidy, Jair, Wendy, Danilo y Sede Cúcuta — Coeditores de Revista y Gestores por Facultad
  editor_revista: {
    'mi-panel': 'full', solicitar: 'full', dashboard: 'read', scopus: 'read', articulos: 'full', similitud: 'full', planner: 'full', journals: 'full', books: 'read', finances: false,
    aprobaciones: false, certificates: false, 'solicitar-certificado': 'full', policies: 'read', 'editors-school': 'full', jornadas: 'full',
    reports: false, settings: false, team: false, mentorias: 'full', apc: false, traducciones: false, docentes: false, 'auditoria-retorno': false,
  },
  // Sharon Andrea Benítez Ayala — Administradora OJS Transversal
  admin_ojs: {
    'mi-panel': 'full', solicitar: 'full', dashboard: 'read', scopus: 'read', articulos: 'full', similitud: 'full', planner: 'full', journals: 'full', books: 'read', finances: false,
    aprobaciones: false, certificates: false, 'solicitar-certificado': 'full', policies: 'read', 'editors-school': 'full', jornadas: 'full',
    reports: false, settings: false, team: false, mentorias: 'full', apc: false, traducciones: false, docentes: false, 'auditoria-retorno': false,
  },
  // Ronald Prieto, Yurley Hernández, Paola Sánchez, Sandra Díaz, Wilmar Pineda — Editores en Jefe
  editor_jefe: {
    'mi-panel': 'full', solicitar: 'full', dashboard: false, scopus: 'read', articulos: false, similitud: false, planner: 'full', journals: 'full', books: false, finances: false,
    aprobaciones: false, certificates: false, 'solicitar-certificado': 'full', policies: 'read', 'editors-school': 'read', jornadas: false,
    reports: false, settings: false, team: false, mentorias: false, apc: false, traducciones: false, docentes: false, 'auditoria-retorno': false,
  },
  // Juan Fernando Piñerez — Líder Transversal de Similitud Compilatio y Divulgación
  asistente: {
    'mi-panel': 'full', solicitar: 'full', dashboard: 'read', scopus: 'read', articulos: 'full', similitud: 'full', planner: 'full', journals: 'read', books: 'read', finances: false,
    aprobaciones: false, certificates: false, 'solicitar-certificado': 'full', policies: 'read', 'editors-school': 'full', jornadas: 'full',
    reports: false, settings: false, team: false, mentorias: 'full', apc: false, traducciones: false, docentes: false, 'auditoria-retorno': false,
  },
  // Equipo Aliado Metri-K (gestor1_metrik, gestor2_metrik, gestor3_metrik) — Producción Scopus, Evaluador Anti-Depredadoras y seguimiento de sus tareas asignadas en Planificador
  apoyo_metrik: {
    'mi-panel': false, solicitar: false, dashboard: false, scopus: 'read', articulos: false, similitud: false, planner: 'full', journals: false, books: false, finances: false,
    aprobaciones: false, certificates: false, 'solicitar-certificado': false, policies: false, 'editors-school': false, jornadas: false,
    reports: false, settings: false, team: false, mentorias: false, apc: false, traducciones: false, docentes: false, 'auditoria-retorno': false,
  },
  apoyo_biblioteca: {
    'mi-panel': 'full', solicitar: false, dashboard: 'read', scopus: 'read', articulos: false, similitud: false, planner: 'full', journals: 'read', books: 'read', finances: false,
    aprobaciones: false, certificates: false, 'solicitar-certificado': 'read', policies: 'read', 'editors-school': false, jornadas: 'read',
    reports: false, settings: false, team: false, mentorias: false, apc: false, traducciones: false, docentes: false, 'auditoria-retorno': false,
  },
  apoyo_aliado: {
    'mi-panel': 'full', solicitar: false, dashboard: 'read', scopus: 'read', articulos: false, similitud: false, planner: 'full', journals: 'read', books: 'read', finances: false,
    aprobaciones: false, certificates: false, 'solicitar-certificado': 'read', policies: 'read', 'editors-school': false, jornadas: 'read',
    reports: false, settings: false, team: false, mentorias: false, apc: false, traducciones: false, docentes: false, 'auditoria-retorno': false,
  },
  coord_libros: {
    'mi-panel': 'full', solicitar: 'full', dashboard: 'read', scopus: 'read', articulos: 'read', similitud: 'read', planner: 'full', journals: false, books: 'full', finances: false,
    aprobaciones: false, certificates: 'full', 'solicitar-certificado': 'full', policies: 'read', 'editors-school': false, jornadas: 'read',
    reports: false, settings: false, team: false, mentorias: 'full', apc: false, traducciones: false, docentes: false, 'auditoria-retorno': false,
  },
  mentor: {
    'mi-panel': 'full', solicitar: false, dashboard: false, scopus: false, articulos: 'read', similitud: false, planner: false, journals: false, books: false, finances: false,
    aprobaciones: false, certificates: false, 'solicitar-certificado': false, policies: false, 'editors-school': false, jornadas: false,
    reports: false, settings: false, team: false, mentorias: 'full', apc: false, traducciones: false, docentes: false, 'auditoria-retorno': false,
  },
  investigador: {
    'mi-panel': 'full', solicitar: 'full', dashboard: false, scopus: false, articulos: false, similitud: false, planner: false, journals: false, books: false, finances: false,
    aprobaciones: false, certificates: false, 'solicitar-certificado': 'full', policies: false, 'editors-school': false, jornadas: false,
    reports: false, settings: false, team: false, mentorias: false, apc: false, traducciones: false, docentes: false, 'auditoria-retorno': false,
  },
};

export const ALLOWED_REPORTS_BY_ROLE: Record<Role, string[]> = {
  admin: ['articulos', 'apc', 'translations', 'jornadas', 'books', 'journals', 'mentoring', 'finances', 'certificates', 'team', 'editors_school', 'executive', 'custom'],
  vicerrector: ['articulos', 'apc', 'translations', 'jornadas', 'books', 'journals', 'mentoring', 'finances', 'certificates', 'team', 'editors_school', 'executive', 'custom'],
  director: [],
  decano_facultad: ['articulos', 'apc', 'translations', 'jornadas', 'mentoring'],
  coord_proyectos: ['articulos', 'apc', 'translations'],
  gestor_firmas: ['certificates'],
  editor_libros: ['articulos', 'books', 'journals', 'jornadas', 'certificates', 'mentoring'],
  editor_revista: ['articulos', 'journals', 'jornadas', 'mentoring'],
  admin_ojs: ['journals'],
  editor_jefe: ['journals'],
  asistente: ['articulos', 'journals', 'books', 'jornadas', 'mentoring'],
  apoyo_metrik: [],
  apoyo_biblioteca: ['books', 'journals'],
  apoyo_aliado: ['books', 'journals'],
  coord_libros: ['books', 'jornadas', 'certificates'],
  mentor: ['mentoring'],
  investigador: [],
};

/**
 * Mario Alfonso Bonfante Aldana (Director de Biblioteca — Cédula 73193163):
 * Opera con perfil `investigador` y recibe acceso adicional ÚNICAMENTE a `/auditoria-retorno`
 * restringido a las pestañas `tab=afid` y `tab=apc-watchlist` sin ningún monto financiero ($ COP / $ USD).
 */
export function isMarioBonfanteScopusAuditor(
  email?: string | null,
  docId?: string | null,
): boolean {
  const cleanMail = (email || '').toLowerCase().trim();
  const cleanDoc = String(docId || '').replace(/\D/g, '');
  return (
    cleanMail === 'mario.bonfante@unisimon.edu.co' ||
    cleanMail === 'mbonfante@unisimon.edu.co' ||
    cleanMail === 'cc.73193163@docentes.unisimon.edu.co' ||
    cleanDoc === '73193163'
  );
}

/**
 * Perfiles con acceso a `/auditoria-retorno` únicamente en modo Scopus sin inversión
 * (`tab=afid` Recuperación AF-ID + `tab=apc-watchlist` APC No Indexados, 0 montos $ COP / $ USD):
 *  - Mario Alfonso Bonfante Aldana (Director de Biblioteca)
 *  - Ing. Ivon Catherine Romero Pérez (Directora Metri-K / cuentas `director` no financieras)
 */
export function isZeroPriceTwoTabAuditor(
  role?: string | null,
  email?: string | null,
  docId?: string | null,
): boolean {
  if (isMarioBonfanteScopusAuditor(email, docId)) return true;
  if (role === 'director' && !canViewProfessorFinancialInvestment(role, email)) {
    return true;
  }
  return false;
}

const DANILO_RESTRICTED_MODULES = new Set<string>([
  'dashboard',
  'books',
  'journals',
  'jornadas',
  'editors-school',
]);

/**
 * Danilo Valenzuela Luna (Gestor Metri-K · Responsable Depto. Ciencias Sociales y Humanas):
 * Perfil personalizado único sin acceso a Dashboard, Libros, Revistas, Jornadas de Capacitación
 * ni Escuela de Editores (ni módulos financieros de inversión por artículo).
 */
export function isDaniloValenzuelaAccount(email?: string | null): boolean {
  return (email || '').toLowerCase().trim() === 'danilo.valenzuela@unisimon.edu.co';
}

export function roleHasModuleAccess(
  role: string | null | undefined,
  moduleKey: string,
  email?: string | null,
  docId?: string | null,
): boolean {
  const cleanMail = (email || '').toLowerCase().trim();
  if (cleanMail === 'jorge.navarro@unisimon.edu.co' || cleanMail === 'luis.ortizo@unisimon.edu.co') {
    return true;
  }
  if (isDaniloValenzuelaAccount(cleanMail) && DANILO_RESTRICTED_MODULES.has(moduleKey)) {
    return false;
  }
  if (moduleKey === 'aprobaciones' && cleanMail === 'nataly.galan@unisimon.edu.co') {
    return true;
  }
  if (moduleKey === 'auditoria-retorno' && isMarioBonfanteScopusAuditor(cleanMail, docId)) {
    return true;
  }
  // Restricción estricta de inversión por artículo/docente: solo para Luis Ortiz, Nataly Galán, Fernando Peñaranda y Jorge Navarro
  if (
    (moduleKey === 'docentes' || moduleKey === 'apc' || moduleKey === 'traducciones') &&
    !canViewProfessorFinancialInvestment(role, cleanMail)
  ) {
    return false;
  }
  if (
    role === 'director' &&
    (moduleKey === 'dashboard' ||
      moduleKey === 'docentes' ||
      moduleKey === 'similitud' ||
      moduleKey === 'apc' ||
      moduleKey === 'traducciones' ||
      moduleKey === 'finances') &&
    !canViewProfessorFinancialInvestment(role, cleanMail)
  ) {
    return false;
  }
  if (!role || !(role in ACCESS_MATRIX)) return false;
  return Boolean(ACCESS_MATRIX[role as Role]?.[moduleKey]);
}

/**
 * Supervisión ejecutiva transversal de los 24 módulos (Jefatura de Publicaciones + Vicerrectoría de Investigación).
 * Nota: Las mutaciones críticas de administración técnica siguen exigiendo `role === 'admin'`.
 */
export function isExecutiveSupervisorRole(role?: string | null, email?: string | null): boolean {
  const cleanMail = (email || '').toLowerCase().trim();
  if (cleanMail === 'jorge.navarro@unisimon.edu.co' || cleanMail === 'luis.ortizo@unisimon.edu.co') {
    return true;
  }
  return role === 'admin' || role === 'vicerrector';
}

/**
 * Regla institucional estricta de confidencialidad financiera:
 * La inversión financiera ($ COP / $ USD) de cada artículo/investigador es visible
 * EXCLUSIVAMENTE para:
 *  - Jorge Armando Navarro Beltrán (Jefe Depto. Publicaciones — jorge.navarro@unisimon.edu.co)
 *  - Dr. Luis Eduardo Ortiz Ospino (Vicerrector de Investigación — luis.ortizo@unisimon.edu.co)
 *  - Dra. Nataly Julieth Galán Freyle (Directora de Investigación — nataly.galan@unisimon.edu.co)
 *  - Fernando Alberto Peñaranda (Coordinador de Proyectos APC/ENAGO — fernando.penaranda@unisimon.edu.co)
 */
const ARTICLE_INVESTMENT_AUTHORIZED_EMAILS = new Set<string>([
  'jorge.navarro@unisimon.edu.co',
  'luis.ortizo@unisimon.edu.co',
  'nataly.galan@unisimon.edu.co',
  'fernando.penaranda@unisimon.edu.co',
]);

export function canViewProfessorFinancialInvestment(role?: string | null, email?: string | null): boolean {
  const cleanMail = (email || '').toLowerCase().trim();
  if (ARTICLE_INVESTMENT_AUTHORIZED_EMAILS.has(cleanMail)) {
    return true;
  }
  return (role === 'admin' || role === 'coord_proyectos') && !cleanMail;
}

/**
 * Remueve menciones monetarias ($ USD / $ COP) de textos de bitácora antes de enviarlos a un profesor.
 */
export function scrubMonetaryMentions(text?: string | null): string {
  if (!text) return '';
  return String(text)
    .replace(/\(\s*\$\s*[\d.,]+\s*(?:USD|COP|EUR|GBP)?\s*\)/gi, '')
    .replace(/\$\s*[\d.,]+\s*(?:USD|COP|EUR|GBP)\b/gi, 'monto reservado')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Sanitiza un expediente `ScientificArticle` para que ningún monto invertido ($ USD / $ COP)
 * viaje en JSON hacia el navegador de un profesor o consulta pública.
 */
export function sanitizeScientificArticleFinancials<T extends object>(art: T): T {
  const rec = art as Record<string, unknown>;
  const clone: Record<string, unknown> = {
    ...rec,
    translationCostUSD: 0,
    apcCostCOP: 0,
  };
  if (rec.translationService && typeof rec.translationService === 'object') {
    clone.translationService = {
      ...(rec.translationService as Record<string, unknown>),
      quotedAmountUSD: undefined,
    };
  }
  if (rec.apcService && typeof rec.apcService === 'object') {
    clone.apcService = {
      ...(rec.apcService as Record<string, unknown>),
      paidAmountCOP: undefined,
      withholdingCOP: undefined,
      invoiceAmountOriginal: undefined,
    };
  }
  if (Array.isArray(rec.auditTrail)) {
    clone.auditTrail = (rec.auditTrail as Array<Record<string, unknown>>).map((entry) => ({
      ...entry,
      action: typeof entry?.action === 'string' ? scrubMonetaryMentions(entry.action) : entry?.action,
      detail: typeof entry?.detail === 'string' ? scrubMonetaryMentions(entry.detail) : entry?.detail,
      note: typeof entry?.note === 'string' ? scrubMonetaryMentions(entry.note) : entry?.note,
    }));
  }
  return clone as T;
}

const INTERNAL_PREDICTIVE_RADAR_ROLES = new Set<string>([
  'admin',
  'vicerrector',
  'director',
  'coord_proyectos',
  'gestor_firmas',
  'editor_libros',
  'editor_revista',
  'admin_ojs',
  'coord_libros',
  'asistente',
  'apoyo_metrik',
  'apoyo_biblioteca',
  'apoyo_aliado',
]);

/**
 * El Radar Predictivo del Portafolio Activo (`?tab=radar-activas` e Índice Predictivo 0–100)
 * es una metodología interna aún no aprobada formalmente por Vicerrectoría de Investigación,
 * por lo que permanece oculta para profesores (`investigador`, `mentor`, `editor_jefe`,
 * `decano_facultad`) y consultas públicas sin sesión iniciada.
 */
export function canViewPredictiveJournalRadar(role?: string | null): boolean {
  if (!role) return false;
  return INTERNAL_PREDICTIVE_RADAR_ROLES.has(role);
}
