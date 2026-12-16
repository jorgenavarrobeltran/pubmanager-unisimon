export type Role =
  | 'admin'
  | 'vicerrector'
  | 'director'
  | 'directora_metrik'
  | 'coord_proyectos'
  | 'gestor_firmas'
  | 'dir_biblioteca'
  | 'gestor_mentoria'
  | 'editor_libros'
  | 'editor_revista'
  | 'admin_ojs'
  | 'asistente'
  | 'editor_jefe'
  | 'decano_facultad'
  | 'apoyo_metrik'
  | 'investigador';

export const OFFICIAL_ROLES: readonly Role[] = [
  'admin',
  'vicerrector',
  'director',
  'directora_metrik',
  'coord_proyectos',
  'gestor_firmas',
  'dir_biblioteca',
  'gestor_mentoria',
  'editor_libros',
  'editor_revista',
  'admin_ojs',
  'asistente',
  'editor_jefe',
  'decano_facultad',
  'apoyo_metrik',
  'investigador',
] as const;

export const ROLE_LABELS: Record<Role, string> = {
  admin: 'Administrador',
  vicerrector: 'Vicerrectoría de Inv.',
  director: 'Dirección de Investigación',
  directora_metrik: 'Dirección Metri-K',
  coord_proyectos: 'Coord. de Proyectos',
  gestor_firmas: 'Firmas Vicerrectoría',
  dir_biblioteca: 'Dir. Biblioteca · Scopus',
  gestor_mentoria: 'Gestor de Mentoría',
  editor_libros: 'Gestora Editorial',
  editor_revista: 'Coeditor(a) Revista',
  admin_ojs: 'Admin. OJS (5 Revistas)',
  asistente: 'Apoyo Editorial',
  editor_jefe: 'Editor(a) en Jefe',
  decano_facultad: 'Decanatura / Facultad',
  apoyo_metrik: 'Gestor Metri-K',
  investigador: 'Docente Investigador',
};

const OFFICIAL_ROLES_SET = new Set<string>(OFFICIAL_ROLES);

const LEGACY_ROLE_MAP: Record<string, Role> = {
  coord_libros: 'coord_proyectos',
  mentor: 'gestor_mentoria',
  apoyo_biblioteca: 'dir_biblioteca',
  apoyo_aliado: 'apoyo_metrik',
};

export function isOfficialRole(raw?: string | null): raw is Role {
  return Boolean(raw && typeof raw === 'string' && OFFICIAL_ROLES_SET.has(raw));
}

export function normalizeAppRole(raw?: string | null): Role {
  const cleaned = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (!cleaned) return 'investigador';
  if (cleaned in LEGACY_ROLE_MAP) {
    return LEGACY_ROLE_MAP[cleaned];
  }
  if (isOfficialRole(cleaned)) {
    return cleaned;
  }
  return 'investigador';
}

// Matriz única de permisos por rol (compartida entre cliente y servidor)
export const ACCESS_MATRIX: Record<Role, Record<string, 'full' | 'read' | false>> = {
  // Jefatura del Departamento de Publicaciones
  admin: {
    'mi-panel': 'full', solicitar: 'full', dashboard: 'full', scopus: 'full', articulos: 'full', similitud: 'full', planner: 'full', journals: 'full', books: 'full', finances: 'full',
    aprobaciones: 'full', certificates: 'full', 'solicitar-certificado': 'full', policies: 'full', 'editors-school': 'full', jornadas: 'full',
    reports: 'full', settings: 'full', team: 'full', mentorias: 'full', apc: 'full', traducciones: 'full', docentes: 'full', 'auditoria-retorno': 'full',
  },
  // Vicerrectoría de Investigación, Extensión e Innovación — Acceso a los 24 módulos (consulta ejecutiva + acción activa en Firmas/VoBo, Certificados y Panel Docente)
  vicerrector: {
    'mi-panel': 'full', solicitar: 'full', dashboard: 'read', scopus: 'read', articulos: 'full', similitud: 'read', planner: 'read', journals: 'read', books: 'read', finances: 'read',
    aprobaciones: 'full', certificates: 'read', 'solicitar-certificado': 'full', policies: 'read', 'editors-school': 'read', jornadas: 'read',
    reports: 'read', settings: 'read', team: 'read', mentorias: 'read', apc: 'read', traducciones: 'read', docentes: 'read', 'auditoria-retorno': 'read',
  },
  // Dirección de Investigación — Vista Ejecutiva + Firmas/VoBo + Planificador Colaborativo + Docente Investigadora (Revistas solo en vista general /journals)
  director: {
    'mi-panel': 'full', solicitar: 'full', dashboard: 'read', scopus: 'read', articulos: 'full', similitud: 'read', planner: 'full', journals: 'read', books: 'read', finances: false,
    aprobaciones: 'full', certificates: false, 'solicitar-certificado': 'full', policies: false, 'editors-school': false, jornadas: false,
    reports: false, settings: false, team: false, mentorias: false, apc: 'read', traducciones: 'read', docentes: 'read', 'auditoria-retorno': 'read',
  },
  // Dirección Metri-K — Seguimiento analítico transversal y Planificador (0 precios / 0 montos financieros)
  directora_metrik: {
    'mi-panel': 'full', solicitar: 'full', dashboard: false, scopus: 'read', articulos: 'full', similitud: false, planner: 'full', journals: 'read', books: 'read', finances: false,
    aprobaciones: false, certificates: false, 'solicitar-certificado': 'full', policies: false, 'editors-school': false, jornadas: false,
    reports: false, settings: false, team: false, mentorias: false, apc: false, traducciones: false, docentes: false, 'auditoria-retorno': 'read',
  },
  // Coordinación de Proyectos — Acceso completo a Expedientes Artículos, Verificador de Revistas, Similitud, Traducciones ENAGO, Pagos APC y Auditoría y Retorno (sin Ventanilla de Servicios ni Producción Scopus)
  coord_proyectos: {
    'mi-panel': false, solicitar: false, dashboard: false, scopus: false, articulos: 'full', similitud: 'full', planner: 'full', journals: false, books: false, finances: false,
    aprobaciones: false, certificates: false, 'solicitar-certificado': false, policies: false, 'editors-school': false, jornadas: false,
    reports: 'read', settings: false, team: false, mentorias: false, apc: 'full', traducciones: 'full', docentes: 'read', 'auditoria-retorno': 'full',
  },
  // Gestión de Firmas y Autorizaciones Vicerrectoría
  gestor_firmas: {
    'mi-panel': 'full', solicitar: 'read', dashboard: false, scopus: false, articulos: 'read', similitud: false, planner: false, journals: false, books: 'read', finances: false,
    aprobaciones: 'full', certificates: 'full', 'solicitar-certificado': 'read', policies: 'read', 'editors-school': false, jornadas: false,
    reports: false, settings: false, team: false, mentorias: false, apc: false, traducciones: false, docentes: false, 'auditoria-retorno': false,
  },
  // Dirección de Biblioteca · Administrador Institucional Scopus — Portal docente + Auditoría y Retorno (2 pestañas Scopus sin montos)
  dir_biblioteca: {
    'mi-panel': 'full', solicitar: 'full', dashboard: false, scopus: false, articulos: false, similitud: false, planner: false, journals: false, books: false, finances: false,
    aprobaciones: false, certificates: false, 'solicitar-certificado': 'full', policies: false, 'editors-school': false, jornadas: false,
    reports: false, settings: false, team: false, mentorias: false, apc: false, traducciones: false, docentes: false, 'auditoria-retorno': 'full',
  },
  // Gestor de Mentoría — 0 precios, acotado a su unidad académica y mentorías/servicios propios
  gestor_mentoria: {
    'mi-panel': 'full', solicitar: 'full', dashboard: false, scopus: false, articulos: 'full', similitud: 'full', planner: 'full', journals: false, books: false, finances: false,
    aprobaciones: false, certificates: false, 'solicitar-certificado': 'full', policies: 'read', 'editors-school': false, jornadas: false,
    reports: false, settings: false, team: false, mentorias: 'full', apc: 'read', traducciones: 'read', docentes: false, 'auditoria-retorno': false,
  },
  // Gestora Editorial (Libros, Revistas y Certificados)
  editor_libros: {
    'mi-panel': 'full', solicitar: 'full', dashboard: 'read', scopus: 'read', articulos: 'full', similitud: 'full', planner: 'full', journals: 'full', books: 'full', finances: false,
    aprobaciones: 'full', certificates: 'full', 'solicitar-certificado': 'full', policies: 'read', 'editors-school': 'full', jornadas: 'full',
    reports: false, settings: false, team: false, mentorias: 'full', apc: 'read', traducciones: 'read', docentes: false, 'auditoria-retorno': false,
  },
  // Coeditores de Revista y Gestores por Facultad
  editor_revista: {
    'mi-panel': 'full', solicitar: 'full', dashboard: 'read', scopus: 'read', articulos: 'full', similitud: 'full', planner: 'full', journals: 'full', books: 'read', finances: false,
    aprobaciones: false, certificates: false, 'solicitar-certificado': 'full', policies: 'read', 'editors-school': 'full', jornadas: 'full',
    reports: false, settings: false, team: false, mentorias: 'full', apc: 'read', traducciones: 'read', docentes: false, 'auditoria-retorno': false,
  },
  // Administradora OJS Transversal (5 Revistas)
  admin_ojs: {
    'mi-panel': 'full', solicitar: 'full', dashboard: 'read', scopus: 'read', articulos: 'full', similitud: 'full', planner: 'full', journals: 'full', books: 'read', finances: false,
    aprobaciones: false, certificates: false, 'solicitar-certificado': 'full', policies: 'read', 'editors-school': 'full', jornadas: 'full',
    reports: false, settings: false, team: false, mentorias: 'full', apc: 'read', traducciones: 'read', docentes: false, 'auditoria-retorno': false,
  },
  // Apoyo Editorial — Líder Transversal de Similitud Compilatio y Divulgación
  asistente: {
    'mi-panel': 'full', solicitar: 'full', dashboard: 'read', scopus: 'read', articulos: 'full', similitud: 'full', planner: 'full', journals: 'read', books: 'read', finances: false,
    aprobaciones: false, certificates: false, 'solicitar-certificado': 'full', policies: 'read', 'editors-school': 'full', jornadas: 'full',
    reports: false, settings: false, team: false, mentorias: 'full', apc: 'read', traducciones: 'read', docentes: false, 'auditoria-retorno': false,
  },
  // Editores en Jefe de las 5 Revistas Científicas
  editor_jefe: {
    'mi-panel': 'full', solicitar: 'full', dashboard: false, scopus: 'read', articulos: false, similitud: false, planner: 'full', journals: 'full', books: false, finances: false,
    aprobaciones: false, certificates: false, 'solicitar-certificado': 'full', policies: 'read', 'editors-school': 'read', jornadas: false,
    reports: false, settings: false, team: false, mentorias: false, apc: false, traducciones: false, docentes: false, 'auditoria-retorno': false,
  },
  // Decanatura / Dirección de las 6 Facultades y Departamento Oficiales (ve únicamente su facultad en Mi Panel 360°)
  decano_facultad: {
    'mi-panel': 'full', solicitar: false, dashboard: false, scopus: false, articulos: false, similitud: false, planner: false, journals: false, books: false, finances: false,
    aprobaciones: false, certificates: false, 'solicitar-certificado': false, policies: false, 'editors-school': false, jornadas: false,
    reports: false, settings: false, team: false, mentorias: false, apc: false, traducciones: false, docentes: false, 'auditoria-retorno': false,
  },
  // Equipo Aliado Metri-K — Producción Scopus, Evaluador Anti-Depredadoras y seguimiento de tareas asignadas en Planificador
  apoyo_metrik: {
    'mi-panel': false, solicitar: false, dashboard: false, scopus: 'read', articulos: false, similitud: false, planner: 'full', journals: false, books: false, finances: false,
    aprobaciones: false, certificates: false, 'solicitar-certificado': false, policies: false, 'editors-school': false, jornadas: false,
    reports: false, settings: false, team: false, mentorias: false, apc: false, traducciones: false, docentes: false, 'auditoria-retorno': false,
  },
  // Docente Investigador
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
  directora_metrik: [],
  coord_proyectos: ['articulos', 'apc', 'translations'],
  gestor_firmas: ['certificates'],
  dir_biblioteca: [],
  gestor_mentoria: [],
  editor_libros: ['articulos', 'books', 'journals', 'jornadas', 'certificates', 'mentoring'],
  editor_revista: ['articulos', 'journals', 'jornadas', 'mentoring'],
  admin_ojs: ['journals'],
  asistente: ['articulos', 'journals', 'books', 'jornadas', 'mentoring'],
  editor_jefe: ['journals'],
  decano_facultad: ['articulos', 'apc', 'translations', 'jornadas', 'mentoring'],
  apoyo_metrik: [],
  investigador: [],
};

export function roleHasModuleAccess(
  role: string | null | undefined,
  moduleKey: string,
  _unusedEmail?: string | null,
  _unusedDocId?: string | null,
): boolean {
  void _unusedEmail;
  void _unusedDocId;
  if (!role) return false;
  const r = normalizeAppRole(role);
  return Boolean(ACCESS_MATRIX[r]?.[moduleKey]);
}

/**
 * Confidencialidad financiera institucional:
 * La inversión financiera ($ COP / $ USD) por artículo o investigador es visible
 * exclusivamente para `admin`, `vicerrector`, `director` y `coord_proyectos`.
 */
export function canViewProfessorFinancialInvestment(
  role?: string | null,
  _unusedEmail?: string | null,
): boolean {
  void _unusedEmail;
  if (!role) return false;
  const r = normalizeAppRole(role);
  return r === 'admin' || r === 'vicerrector' || r === 'director' || r === 'coord_proyectos';
}

/**
 * Invariante de Jefatura / Superusuario (`admin`):
 * Visión 100 % global e irrestricta en todos los módulos, sin recortes por colaborador,
 * unidad académica, etapa histórica previa ni ocultación financiera.
 */
export function isUnrestrictedAdminRole(role?: string | null): boolean {
  if (!role) return false;
  return normalizeAppRole(role) === 'admin';
}

/**
 * Supervisión ejecutiva transversal de los 24 módulos (Jefatura de Publicaciones + Vicerrectoría de Investigación).
 * Nota: Las mutaciones críticas de administración técnica siguen exigiendo `role === 'admin'`.
 */
export function isExecutiveSupervisorRole(
  role?: string | null,
  _unusedEmail?: string | null,
): boolean {
  void _unusedEmail;
  if (!role) return false;
  const r = normalizeAppRole(role);
  return r === 'admin' || r === 'vicerrector';
}

/**
 * Perfiles con acceso a `/auditoria-retorno` únicamente en modo Scopus sin inversión
 * (`tab=afid` Recuperación AF-ID + `tab=apc-watchlist` APC No Indexados, 0 montos $ COP / $ USD):
 * `directora_metrik` y `dir_biblioteca`.
 */
export function isZeroPriceTwoTabAuditor(
  role?: string | null,
  _unusedEmail?: string | null,
  _unusedDocId?: string | null,
): boolean {
  void _unusedEmail;
  void _unusedDocId;
  if (!role) return false;
  const r = normalizeAppRole(role);
  return r === 'directora_metrik' || r === 'dir_biblioteca';
}

/**
 * Roles habilitados para gestionar radicados y seguimiento de tickets AF-ID ante Scopus Support.
 */
export function canManageScopusAfidTickets(role?: string | null): boolean {
  if (!role) return false;
  const r = normalizeAppRole(role);
  return r === 'admin' || r === 'coord_proyectos' || r === 'dir_biblioteca';
}

export function isLibraryScopusDirectorRole(role?: string | null): boolean {
  if (!role) return false;
  return normalizeAppRole(role) === 'dir_biblioteca';
}

export function isUnitLockedOperationalRole(role?: string | null): boolean {
  if (!role) return false;
  const r = normalizeAppRole(role);
  return r === 'gestor_mentoria' || r === 'decano_facultad';
}

export function isOwnMentoringOnlyRole(role?: string | null): boolean {
  if (!role) return false;
  return normalizeAppRole(role) === 'gestor_mentoria';
}

export function canAccessApprovalsInbox(role?: string | null): boolean {
  if (!role) return false;
  const r = normalizeAppRole(role);
  return (
    r === 'admin' ||
    r === 'vicerrector' ||
    r === 'director' ||
    r === 'gestor_firmas' ||
    r === 'editor_libros'
  );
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

const INTERNAL_PREDICTIVE_RADAR_ROLES = new Set<Role>([
  'admin',
  'vicerrector',
  'director',
  'directora_metrik',
  'coord_proyectos',
  'gestor_firmas',
  'dir_biblioteca',
  'gestor_mentoria',
  'editor_libros',
  'editor_revista',
  'admin_ojs',
  'asistente',
  'apoyo_metrik',
]);

/**
 * El Radar Predictivo del Portafolio Activo (`?tab=radar-activas` e Índice Predictivo 0–100)
 * es una metodología interna aún no aprobada formalmente por Vicerrectoría de Investigación,
 * por lo que permanece oculta para profesores (`investigador`, `editor_jefe`,
 * `decano_facultad`) y consultas públicas sin sesión iniciada.
 */
export function canViewPredictiveJournalRadar(role?: string | null): boolean {
  if (!role) return false;
  return INTERNAL_PREDICTIVE_RADAR_ROLES.has(normalizeAppRole(role));
}
