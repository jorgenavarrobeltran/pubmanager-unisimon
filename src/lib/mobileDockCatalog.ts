import {
  isZeroPriceTwoTabAuditor,
  normalizeAppRole,
  roleHasModuleAccess,
  type Role,
} from '@/lib/roleAccessMatrix';

export const MAX_MOBILE_DOCK_ITEMS = 4;

export type MobileDockIconName =
  | 'Library'
  | 'BookOpen'
  | 'ClipboardList'
  | 'Users'
  | 'LayoutDashboard'
  | 'UserCheck'
  | 'GitBranch'
  | 'FileSearch'
  | 'Languages'
  | 'Receipt'
  | 'ShieldCheck'
  | 'Globe'
  | 'FileSignature'
  | 'Award'
  | 'DollarSign'
  | 'BarChart3'
  | 'Handshake'
  | 'Presentation'
  | 'GraduationCap'
  | 'Sparkles'
  | 'User'
  | 'HelpCircle';

export type MobileDockKey =
  | 'books'
  | 'journals'
  | 'planner'
  | 'team'
  | 'dashboard'
  | 'mi-panel'
  | 'articulos'
  | 'similitud'
  | 'traducciones'
  | 'apc'
  | 'auditoria-retorno'
  | 'scopus'
  | 'aprobaciones'
  | 'certificates'
  | 'finances'
  | 'docentes'
  | 'reports'
  | 'mentorias'
  | 'jornadas'
  | 'editors-school'
  | 'solicitar'
  | 'mis-tramites'
  | 'solicitar-certificado'
  | 'verificar-revista'
  | 'perfil'
  | 'ayuda';

export interface MobileDockOption {
  key: string;
  label: string;
  longLabel: string;
  href: string;
  iconName: MobileDockIconName;
  module?: string;
  supportsVoBoBadge?: boolean;
}

export const MOBILE_DOCK_OPTIONS: MobileDockOption[] = [
  {
    key: 'books',
    label: 'Libros',
    longLabel: 'Libros (Sello Editorial)',
    href: '/books',
    iconName: 'Library',
    module: 'books',
  },
  {
    key: 'journals',
    label: 'Revistas',
    longLabel: 'Revistas Científicas (OJS)',
    href: '/journals',
    iconName: 'BookOpen',
    module: 'journals',
  },
  {
    key: 'planner',
    label: 'Planificador',
    longLabel: 'Planificador Editorial',
    href: '/planner',
    iconName: 'ClipboardList',
    module: 'planner',
  },
  {
    key: 'team',
    label: 'Equipo',
    longLabel: 'Equipo y Rendimiento 360°',
    href: '/team',
    iconName: 'Users',
    module: 'team',
  },
  {
    key: 'dashboard',
    label: 'Inicio',
    longLabel: 'Dashboard General',
    href: '/',
    iconName: 'LayoutDashboard',
    module: 'dashboard',
  },
  {
    key: 'mi-panel',
    label: 'Mi 360°',
    longLabel: 'Mi Panel 360° / Facultad',
    href: '/mi-panel',
    iconName: 'UserCheck',
    module: 'mi-panel',
  },
  {
    key: 'articulos',
    label: 'Artículos',
    longLabel: 'Expedientes de Artículos',
    href: '/articulos',
    iconName: 'GitBranch',
    module: 'articulos',
  },
  {
    key: 'similitud',
    label: 'Similitud',
    longLabel: 'Similitud Compilatio',
    href: '/similitud',
    iconName: 'FileSearch',
    module: 'similitud',
  },
  {
    key: 'traducciones',
    label: 'ENAGO',
    longLabel: 'Traducciones ENAGO',
    href: '/traducciones',
    iconName: 'Languages',
    module: 'traducciones',
  },
  {
    key: 'apc',
    label: 'APC',
    longLabel: 'Pagos APC',
    href: '/apc',
    iconName: 'Receipt',
    module: 'apc',
  },
  {
    key: 'auditoria-retorno',
    label: 'Auditoría',
    longLabel: 'Auditoría y Retorno (APC + ENAGO)',
    href: '/auditoria-retorno',
    iconName: 'ShieldCheck',
    module: 'auditoria-retorno',
  },
  {
    key: 'scopus',
    label: 'Scopus',
    longLabel: 'Producción Scopus',
    href: '/scopus',
    iconName: 'Globe',
    module: 'scopus',
  },
  {
    key: 'aprobaciones',
    label: 'VoBo',
    longLabel: 'Firmas y VoBo Rápido',
    href: '/aprobaciones',
    iconName: 'FileSignature',
    module: 'aprobaciones',
    supportsVoBoBadge: true,
  },
  {
    key: 'certificates',
    label: 'Certificados',
    longLabel: 'Gestión de Certificados',
    href: '/certificates',
    iconName: 'Award',
    module: 'certificates',
  },
  {
    key: 'finances',
    label: 'Finanzas',
    longLabel: 'Presupuesto y Finanzas',
    href: '/finances',
    iconName: 'DollarSign',
    module: 'finances',
  },
  {
    key: 'docentes',
    label: 'Docentes',
    longLabel: 'Docentes 360° (Gastos)',
    href: '/docentes',
    iconName: 'Users',
    module: 'docentes',
  },
  {
    key: 'reports',
    label: 'Informes',
    longLabel: 'Informes Ejecutivos',
    href: '/reports',
    iconName: 'BarChart3',
    module: 'reports',
  },
  {
    key: 'mentorias',
    label: 'Mentorías',
    longLabel: 'Mentorías Investigativas',
    href: '/mentorias',
    iconName: 'Handshake',
    module: 'mentorias',
  },
  {
    key: 'jornadas',
    label: 'Jornadas',
    longLabel: 'Jornadas de Capacitación',
    href: '/jornadas',
    iconName: 'Presentation',
    module: 'jornadas',
  },
  {
    key: 'editors-school',
    label: 'Escuela',
    longLabel: 'Escuela de Editores',
    href: '/editors-school',
    iconName: 'GraduationCap',
    module: 'editors-school',
  },
  {
    key: 'solicitar',
    label: 'Solicitar',
    longLabel: 'Ventanilla de Servicios',
    href: '/solicitar',
    iconName: 'Sparkles',
    module: 'solicitar',
  },
  {
    key: 'mis-tramites',
    label: 'Trámites',
    longLabel: 'Mis Solicitudes en Curso',
    href: '/solicitar?servicio=mis-tramites',
    iconName: 'ClipboardList',
    module: 'solicitar',
  },
  {
    key: 'solicitar-certificado',
    label: 'Certificados',
    longLabel: 'Solicitar Certificado',
    href: '/solicitar-certificado',
    iconName: 'Award',
    module: 'solicitar-certificado',
  },
  {
    key: 'verificar-revista',
    label: 'Verificador',
    longLabel: 'Verificador de Revistas',
    href: '/verificar-revista',
    iconName: 'ShieldCheck',
  },
  {
    key: 'perfil',
    label: 'Perfil',
    longLabel: 'Mi Perfil y Foto',
    href: '/perfil',
    iconName: 'User',
  },
  {
    key: 'ayuda',
    label: 'Ayuda',
    longLabel: 'Ayuda y Metodología',
    href: '/ayuda',
    iconName: 'HelpCircle',
  },
];

export const MOBILE_DOCK_CATALOG: Record<string, MobileDockOption> = Object.fromEntries(
  MOBILE_DOCK_OPTIONS.map((option) => [option.key, option]),
);

function formatDockOptionForRole(
  option: MobileDockOption,
  role: string | null | undefined,
): MobileDockOption {
  const normalizedRole = role ? normalizeAppRole(role) : null;
  if (option.key === 'mi-panel' && normalizedRole === 'decano_facultad') {
    return {
      ...option,
      label: 'Facultad',
    };
  }
  if (
    option.key === 'auditoria-retorno' &&
    isZeroPriceTwoTabAuditor(normalizedRole)
  ) {
    return {
      ...option,
      href: '/auditoria-retorno',
      label: 'Auditoría',
      longLabel: 'Auditoría y Retorno Scopus',
    };
  }
  return option;
}

export function isDockOptionAllowed(
  option: MobileDockOption | undefined | null,
  role: string | null | undefined,
  _unusedEmail?: string | null,
  hasAccess?: ((module: string) => boolean) | null,
): boolean {
  void _unusedEmail;
  if (!option || !role) return false;
  if (!option.module) {
    return true;
  }

  const normalizedRole = normalizeAppRole(role);
  const checkModule = (mod: string): boolean => {
    if (roleHasModuleAccess(normalizedRole, mod)) return true;
    if (hasAccess && hasAccess(mod)) return true;
    return false;
  };

  if (option.module === 'solicitar-certificado') {
    return checkModule('solicitar-certificado') || checkModule('certificates');
  }

  return checkModule(option.module);
}

export const DEFAULT_DOCK_BY_ROLE: Record<Role, string[]> = {
  admin: ['books', 'journals', 'planner', 'team'],
  vicerrector: ['dashboard', 'aprobaciones', 'auditoria-retorno', 'reports'],
  director: ['aprobaciones', 'auditoria-retorno', 'scopus', 'mi-panel'],
  directora_metrik: ['mi-panel', 'articulos', 'auditoria-retorno', 'scopus'],
  coord_proyectos: ['articulos', 'apc', 'traducciones', 'auditoria-retorno'],
  gestor_firmas: ['aprobaciones', 'certificates', 'books', 'articulos'],
  dir_biblioteca: ['mi-panel', 'solicitar', 'auditoria-retorno', 'solicitar-certificado'],
  gestor_mentoria: ['mi-panel', 'articulos', 'similitud', 'mentorias'],
  editor_libros: ['books', 'certificates', 'journals', 'articulos'],
  editor_revista: ['journals', 'articulos', 'similitud', 'mentorias'],
  admin_ojs: ['journals', 'planner', 'mentorias', 'articulos'],
  asistente: ['similitud', 'articulos', 'jornadas', 'planner'],
  editor_jefe: ['journals', 'mi-panel', 'solicitar', 'planner'],
  decano_facultad: ['mi-panel', 'verificar-revista', 'perfil', 'ayuda'],
  apoyo_metrik: ['scopus', 'verificar-revista', 'planner', 'perfil'],
  investigador: ['mi-panel', 'solicitar', 'mis-tramites', 'solicitar-certificado'],
};

export function getDefaultMobileDockKeys(
  role: string | null | undefined,
  _unusedEmail?: string | null,
): string[] {
  void _unusedEmail;
  const normalizedRole = normalizeAppRole(role);
  return [...DEFAULT_DOCK_BY_ROLE[normalizedRole]];
}

export function getAllowedMobileDockOptions(
  role: string | null | undefined,
  _unusedEmail?: string | null,
  hasAccess?: ((module: string) => boolean) | null,
): MobileDockOption[] {
  void _unusedEmail;
  if (!role) return [];
  return MOBILE_DOCK_OPTIONS.filter((option) =>
    isDockOptionAllowed(option, role, null, hasAccess),
  ).map((option) => formatDockOptionForRole(option, role));
}

export interface ResolveMobileDockParams {
  customKeys?: readonly string[] | null;
  role: string | null | undefined;
  email?: string | null;
  hasAccess?: ((module: string) => boolean) | null;
}

export function resolveEffectiveMobileDockOptions({
  customKeys,
  role,
  email,
  hasAccess,
}: ResolveMobileDockParams): MobileDockOption[] {
  void email;
  if (!role) return [];

  if (Array.isArray(customKeys) && customKeys.length > 0) {
    const seen = new Set<string>();
    const resolvedCustom: MobileDockOption[] = [];
    for (const rawKey of customKeys) {
      if (typeof rawKey !== 'string') continue;
      const key = rawKey.trim();
      if (!key || seen.has(key)) continue;
      const option = MOBILE_DOCK_CATALOG[key];
      if (option && isDockOptionAllowed(option, role, null, hasAccess)) {
        seen.add(key);
        resolvedCustom.push(formatDockOptionForRole(option, role));
        if (resolvedCustom.length >= MAX_MOBILE_DOCK_ITEMS) break;
      }
    }
    if (resolvedCustom.length > 0) {
      return resolvedCustom;
    }
  }

  const defaultKeys = getDefaultMobileDockKeys(role);
  const seenDefaults = new Set<string>();
  const resolvedDefaults: MobileDockOption[] = [];
  for (const key of defaultKeys) {
    if (seenDefaults.has(key)) continue;
    const option = MOBILE_DOCK_CATALOG[key];
    if (option && isDockOptionAllowed(option, role, null, hasAccess)) {
      seenDefaults.add(key);
      resolvedDefaults.push(formatDockOptionForRole(option, role));
      if (resolvedDefaults.length >= MAX_MOBILE_DOCK_ITEMS) break;
    }
  }
  return resolvedDefaults;
}
