import {
  isMarioBonfanteScopusAuditor,
  isZeroPriceTwoTabAuditor,
  roleHasModuleAccess,
} from '@/lib/roleAccessMatrix';
import { resolveCanonicalTeamMember } from '@/lib/unisimonTeamMaster';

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
  email?: string | null,
): MobileDockOption {
  if (option.key === 'mi-panel' && role === 'decano_facultad') {
    return {
      ...option,
      label: 'Facultad',
    };
  }
  if (
    option.key === 'auditoria-retorno' &&
    isZeroPriceTwoTabAuditor(role, email)
  ) {
    return {
      ...option,
      href: '/auditoria-retorno?tab=afid',
      label: 'AF-ID Scopus',
      longLabel: 'Auditoría Scopus (AF-ID + APC)',
    };
  }
  return option;
}

export function isDockOptionAllowed(
  option: MobileDockOption | undefined | null,
  role: string | null | undefined,
  email?: string | null,
  hasAccess?: ((module: string) => boolean) | null,
): boolean {
  if (!option || !role) return false;
  if (!option.module) {
    return true;
  }

  const checkModule = (mod: string): boolean => {
    if (roleHasModuleAccess(role, mod, email)) return true;
    if (hasAccess && hasAccess(mod)) return true;
    return false;
  };

  if (option.module === 'solicitar-certificado') {
    return checkModule('solicitar-certificado') || checkModule('certificates');
  }

  return checkModule(option.module);
}

export function getDefaultMobileDockKeys(
  role: string | null | undefined,
  email?: string | null,
): string[] {
  const cleanMail = (email || '').toLowerCase().trim();

  switch (role) {
    case 'admin':
      return ['books', 'journals', 'planner', 'team'];
    case 'vicerrector':
      return ['dashboard', 'aprobaciones', 'auditoria-retorno', 'reports'];
    case 'coord_proyectos':
      return ['articulos', 'apc', 'traducciones', 'auditoria-retorno'];
    case 'director':
      if (cleanMail === 'nataly.galan@unisimon.edu.co') {
        return ['aprobaciones', 'auditoria-retorno', 'scopus', 'mi-panel'];
      }
      return ['mi-panel', 'planner', 'auditoria-retorno', 'scopus'];
    case 'gestor_firmas':
      return ['aprobaciones', 'certificates', 'books', 'articulos'];
    case 'editor_libros':
      return ['books', 'certificates', 'journals', 'articulos'];
    case 'coord_libros':
      return ['books', 'certificates', 'planner', 'mentorias'];
    case 'editor_revista': {
      const member = resolveCanonicalTeamMember(cleanMail);
      if (member?.journalName) {
        return ['journals', 'articulos', 'similitud', 'mentorias'];
      }
      return ['articulos', 'mentorias', 'similitud', 'planner'];
    }
    case 'admin_ojs':
      return ['journals', 'planner', 'mentorias', 'articulos'];
    case 'asistente':
      return ['similitud', 'articulos', 'jornadas', 'planner'];
    case 'editor_jefe':
      return ['journals', 'mi-panel', 'solicitar', 'planner'];
    case 'decano_facultad':
      return ['mi-panel', 'verificar-revista', 'perfil', 'ayuda'];
    case 'apoyo_metrik':
      return ['scopus', 'verificar-revista', 'planner', 'perfil'];
    case 'apoyo_biblioteca':
    case 'apoyo_aliado':
      return ['books', 'journals', 'scopus', 'planner'];
    case 'mentor':
      return ['mentorias', 'articulos', 'mi-panel', 'ayuda'];
    case 'investigador':
    default:
      if (isMarioBonfanteScopusAuditor(cleanMail)) {
        return ['mi-panel', 'auditoria-retorno', 'solicitar', 'solicitar-certificado'];
      }
      return ['mi-panel', 'solicitar', 'mis-tramites', 'solicitar-certificado'];
  }
}

export function getAllowedMobileDockOptions(
  role: string | null | undefined,
  email?: string | null,
  hasAccess?: ((module: string) => boolean) | null,
): MobileDockOption[] {
  if (!role) return [];
  return MOBILE_DOCK_OPTIONS.filter((option) =>
    isDockOptionAllowed(option, role, email, hasAccess),
  ).map((option) => formatDockOptionForRole(option, role, email));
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
  if (!role) return [];

  if (Array.isArray(customKeys) && customKeys.length > 0) {
    const seen = new Set<string>();
    const resolvedCustom: MobileDockOption[] = [];
    for (const rawKey of customKeys) {
      if (typeof rawKey !== 'string') continue;
      const key = rawKey.trim();
      if (!key || seen.has(key)) continue;
      const option = MOBILE_DOCK_CATALOG[key];
      if (option && isDockOptionAllowed(option, role, email, hasAccess)) {
        seen.add(key);
        resolvedCustom.push(formatDockOptionForRole(option, role, email));
        if (resolvedCustom.length >= MAX_MOBILE_DOCK_ITEMS) break;
      }
    }
    if (resolvedCustom.length > 0) {
      return resolvedCustom;
    }
  }

  const defaultKeys = getDefaultMobileDockKeys(role, email);
  const seenDefaults = new Set<string>();
  const resolvedDefaults: MobileDockOption[] = [];
  for (const key of defaultKeys) {
    if (seenDefaults.has(key)) continue;
    const option = MOBILE_DOCK_CATALOG[key];
    if (option && isDockOptionAllowed(option, role, email, hasAccess)) {
      seenDefaults.add(key);
      resolvedDefaults.push(formatDockOptionForRole(option, role, email));
      if (resolvedDefaults.length >= MAX_MOBILE_DOCK_ITEMS) break;
    }
  }
  return resolvedDefaults;
}
