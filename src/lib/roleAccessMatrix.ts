export type Role =
  | 'admin'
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
  // Jorge Armando Navarro Beltrán — Jefe del Departamento de Publicaciones (ÚNICO con Finanzas, Equipo y Configuración)
  admin: {
    'mi-panel': 'full', solicitar: 'full', dashboard: 'full', scopus: 'full', articulos: 'full', similitud: 'full', planner: 'full', journals: 'full', books: 'full', finances: 'full',
    aprobaciones: 'full', certificates: 'full', 'solicitar-certificado': 'full', policies: 'full', 'editors-school': 'full', jornadas: 'full',
    reports: 'full', settings: 'full', team: 'full', mentorias: 'full', apc: 'full', traducciones: 'full', docentes: 'full', 'auditoria-retorno': 'full',
  },
  // Dr. Luis Ortiz (Vicerrector) y Dra. Nataly Galán (Directora de Investigación) — Doble rol: Directivo + Profesor Investigador
  director: {
    'mi-panel': 'full', solicitar: 'full', dashboard: false, scopus: 'read', articulos: 'full', similitud: false, planner: false, journals: false, books: false, finances: false,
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
    reports: false, settings: false, team: false, mentorias: 'full', apc: 'read', traducciones: 'read', docentes: false, 'auditoria-retorno': false,
  },
  // Alejandro, Heidy, Jair, Wendy, Danilo y Sede Cúcuta — Coeditores de Revista y Gestores por Facultad
  editor_revista: {
    'mi-panel': 'full', solicitar: 'full', dashboard: 'read', scopus: 'read', articulos: 'full', similitud: 'full', planner: 'full', journals: 'full', books: 'read', finances: false,
    aprobaciones: false, certificates: false, 'solicitar-certificado': 'full', policies: 'read', 'editors-school': 'full', jornadas: 'full',
    reports: false, settings: false, team: false, mentorias: 'full', apc: 'read', traducciones: 'read', docentes: false, 'auditoria-retorno': false,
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
  apoyo_metrik: {
    'mi-panel': 'full', solicitar: 'read', dashboard: 'read', scopus: 'read', articulos: 'read', similitud: false, planner: 'full', journals: 'read', books: 'read', finances: false,
    aprobaciones: false, certificates: false, 'solicitar-certificado': 'read', policies: 'read', 'editors-school': 'read', jornadas: 'read',
    reports: 'read', settings: false, team: false, mentorias: 'read', apc: 'read', traducciones: 'read', docentes: false, 'auditoria-retorno': false,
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
  director: [],
  decano_facultad: ['articulos', 'apc', 'translations', 'jornadas', 'mentoring'],
  coord_proyectos: ['articulos', 'apc', 'translations'],
  gestor_firmas: ['certificates'],
  editor_libros: ['articulos', 'books', 'journals', 'jornadas', 'certificates', 'mentoring'],
  editor_revista: ['articulos', 'journals', 'jornadas', 'mentoring'],
  admin_ojs: ['journals'],
  editor_jefe: ['journals'],
  asistente: ['articulos', 'journals', 'books', 'jornadas', 'mentoring'],
  apoyo_metrik: ['articulos', 'apc', 'translations', 'books', 'journals', 'mentoring'],
  apoyo_biblioteca: ['books', 'journals'],
  apoyo_aliado: ['books', 'journals'],
  coord_libros: ['books', 'jornadas', 'certificates'],
  mentor: ['mentoring'],
  investigador: [],
};

export function roleHasModuleAccess(role: string | null | undefined, moduleKey: string, email?: string | null): boolean {
  const cleanMail = (email || '').toLowerCase().trim();
  if (moduleKey === 'aprobaciones' && cleanMail === 'nataly.galan@unisimon.edu.co') {
    return true;
  }
  if (!role || !(role in ACCESS_MATRIX)) return false;
  return Boolean(ACCESS_MATRIX[role as Role]?.[moduleKey]);
}
