/**
 * Fuente única centralizada de las Unidades Académicas Oficiales
 * (5 Facultades + 1 Departamento) de la Universidad Simón Bolívar.
 *
 * Usada transversalmente en todos los módulos de PubManager
 * (excepto autores externos de Revistas OJS).
 */

export const OFFICIAL_UNISIMON_FACULTIES = [
  'Administración y Negocios',
  'Ciencias Jurídicas y Sociales',
  'Ciencias Básicas y Biomédicas',
  'Ciencias de la Salud',
  'Facultad de Ingenierías',
  'Departamento de Ciencias Sociales y Humanas',
] as const;

export type OfficialUnisimonFaculty = (typeof OFFICIAL_UNISIMON_FACULTIES)[number];

/**
 * Unidades transversales institucionales permitidas únicamente cuando un registro
 * corresponde a posgrados multifacultad o personal administrativo de Vicerrectoría.
 */
export const TRANSVERSAL_INSTITUTIONAL_UNITS = [
  'Vicerrectoría de Investigación, Extensión e Innovación',
] as const;

function stripAccentsAndClean(value?: string | null): string {
  if (!value) return '';
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normaliza cualquier escritura histórica, sigla, centro adscrito o variante con/sin
 * prefijo "Facultad de" al nombre oficial exacto de la Universidad Simón Bolívar.
 */
export function normalizeUnisimonFaculty(
  rawFaculty?: string | null,
  rawProgram?: string | null,
  options?: { allowTransversal?: boolean; fallback?: string }
): string {
  const f = stripAccentsAndClean(rawFaculty);
  const pr = stripAccentsAndClean(rawProgram);
  const fallback = options?.fallback ?? '';

  if (!f || f === '-' || f === 'n/a' || f === 'na' || f === 'no aplica' || f === 'sin facultad' || f === 'sin facultad asignada') {
    if (pr.includes('sociales_humanas') || pr.includes('sociales y humanas') || pr.includes('piea')) {
      return 'Departamento de Ciencias Sociales y Humanas';
    }
    return fallback;
  }

  // 1. Departamento de Ciencias Sociales y Humanas (incluye PIEA)
  if (
    f.includes('sociales y humanas') ||
    f.includes('dpto ciencias sociales') ||
    f.includes('depto ciencias sociales') ||
    f === 'dcsh' ||
    f === 'piea' ||
    pr.includes('sociales_humanas') ||
    pr.includes('sociales y humanas')
  ) {
    return 'Departamento de Ciencias Sociales y Humanas';
  }

  // 2. Administración y Negocios (incluye FAN y antiguas etiquetas "Ciencias Administrativas...")
  if (
    f.includes('administrac') ||
    f.includes('adminstrac') ||
    f.includes('negocios') ||
    f.includes('economicas y contables') ||
    f.includes('contables') ||
    f === 'fan'
  ) {
    return 'Administración y Negocios';
  }

  // 3. Ciencias Jurídicas y Sociales (incluye CIISO y Doctorado en Psicología / Educación adscritos)
  if (
    f.includes('juridic') ||
    f.includes('ciiso') ||
    f.includes('derecho') ||
    f.includes('psicolog') ||
    (f.includes('ciencias sociales') && !f.includes('humanas'))
  ) {
    return 'Ciencias Jurídicas y Sociales';
  }

  // 4. Ciencias Básicas y Biomédicas (incluye CICV - Ciencias de la Vida)
  if (
    f.includes('basica') ||
    f.includes('biomedic') ||
    f.includes('ciencias de la vida') ||
    f === 'fcbb'
  ) {
    return 'Ciencias Básicas y Biomédicas';
  }

  // 5. Ciencias de la Salud
  if (
    f.includes('salud') ||
    f.includes('medicina') ||
    f.includes('cardiolog') ||
    f.includes('enfermer') ||
    f.includes('fisioterap') ||
    f === 'fcs'
  ) {
    return 'Ciencias de la Salud';
  }

  // 6. Facultad de Ingenierías (incluye Centro AudacIA y MacondoLab)
  if (
    f.includes('ingenier') ||
    f.includes('audacia') ||
    f.includes('macondolab') ||
    f === 'fi'
  ) {
    return 'Facultad de Ingenierías';
  }

  // Unidades transversales opcionales (ej. administrativos en Jornadas o Certificados)
  if (options?.allowTransversal && f.includes('vicerrectoria')) {
    return 'Vicerrectoría de Investigación, Extensión e Innovación';
  }

  return fallback || String(rawFaculty || '').replace(/\s+/g, ' ').trim();
}
