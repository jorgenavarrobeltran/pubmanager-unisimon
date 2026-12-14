/**
 * Catálogo Maestro Oficial del Equipo del Departamento de Publicaciones,
 * Editores en Jefe y Cuentas Institucionales de Facultad / Departamento — Universidad Simón Bolívar.
 *
 * Centraliza identidad, variantes de escritura históricas, revista a cargo,
 * facultad asignada (Lineamiento de Publicación 2026), rol operativo y credenciales base.
 */

import { OFFICIAL_UNISIMON_FACULTIES, normalizeUnisimonFaculty } from './unisimonFaculties';

export type TeamGroupKind =
  | 'liderazgo_publicaciones' // Jefatura y Coordinación de Proyectos / Firmas
  | 'equipo_operativo'        // Coeditores, Gestores por Facultad, Juan Fernando y Sharon (comparables contra Media Grupal Operativa)
  | 'editor_jefe_revista'     // Editores en Jefe de las 5 revistas científicas
  | 'directivo_institucional' // Vicerrectoría y Dirección de Investigación
  | 'apoyo_aliado'            // Equipo aliado transversal: Metri-K (Vicerrectoría) y Biblioteca
  | 'historico_inactivo';     // Ex-integrantes con registros históricos auditables (2021-2025)

export interface CanonicalTeamMember {
  id: string;
  canonicalName: string;
  shortName: string;
  email: string;
  username: string;
  cedula: string | null;
  appRole: string;
  positionTitle: string;
  groupKind: TeamGroupKind;
  benchmarkCohort: 'coeditor_gestor' | 'apoyo_transversal' | 'coordinacion_jefatura' | 'editor_jefe' | 'ninguno';
  assignedFaculty: string | null;
  campus: 'Barranquilla' | 'Cúcuta';
  journalName: string | null;
  journalRole: 'Coeditor(a) / Editor(a) Ejecutivo(a)' | 'Editor(a) en Jefe' | 'Administradora OJS (5 Revistas)' | null;
  responsibilities: string[];
  aliases: string[];
  photoUrl?: string | null;
  active: boolean;
}

export interface CanonicalFacultyAccount {
  id: string;
  facultyName: string;
  shortCode: string;
  username: string;
  accessCode: string; // Cédula / código institucional por defecto para login de Facultad
  email: string;
  campus: 'Barranquilla' | 'Cúcuta';
  assignedProfessionalName: string;
  assignedProfessionalEmail: string;
  associatedJournal: string | null;
}

export const PUBLICACIONES_TEAM_MASTER: CanonicalTeamMember[] = [
  // ─── JEFATURA Y COORDINACIÓN ───
  {
    id: 'team-jorge-navarro',
    canonicalName: 'Jorge Armando Navarro Beltrán',
    shortName: 'Jorge Navarro Beltrán',
    email: 'jorge.navarro@unisimon.edu.co',
    username: 'jorge.navarro',
    cedula: '1045683896',
    appRole: 'admin',
    positionTitle: 'Jefe del Departamento de Publicaciones',
    groupKind: 'liderazgo_publicaciones',
    benchmarkCohort: 'coordinacion_jefatura',
    assignedFaculty: null,
    campus: 'Barranquilla',
    journalName: null,
    journalRole: null,
    responsibilities: [
      'Dirección general del Sello Editorial y las 5 Revistas Científicas',
      'Autoridad firmante de Certificados Editoriales, Pares, ERL, NO_ESP y Boletines',
      'Supervisión de Presupuesto APC, Traducciones ENAGO y Compras DataWave',
      'Coordinación de Escuela de Editores y Jornadas de Capacitación Docente',
    ],
    aliases: [
      'jorge navarro',
      'jorge navarro beltran',
      'jorge armando navarro beltran',
      'msc. jorge navarro',
      'jorge armando navarro',
    ],
    active: true,
  },
  {
    id: 'team-fernando-penaranda',
    canonicalName: 'Fernando Alberto Peñaranda',
    shortName: 'Fernando Peñaranda',
    email: 'fernando.penaranda@unisimon.edu.co',
    username: 'fernando.penaranda',
    cedula: null,
    appRole: 'coord_proyectos',
    positionTitle: 'Coordinador de Proyectos (APC y Traducciones ENAGO)',
    groupKind: 'liderazgo_publicaciones',
    benchmarkCohort: 'coordinacion_jefatura',
    assignedFaculty: null,
    campus: 'Barranquilla',
    journalName: null,
    journalRole: null,
    responsibilities: [
      'Líder operativo del bloque Artículos y Apoyos (Expedientes, Similitud, Traducciones ENAGO, Pagos APC y Producción Scopus / AF-ID)',
      'Control del paquete prepagado y órdenes de Traducción ENAGO (UNISIL)',
      'Seguimiento cambiario TRM, trazabilidad financiera de apoyos y recuperación AF-ID en Scopus',
    ],
    aliases: [
      'fernando alberto penaranda',
      'fernando penaranda',
    ],
    active: true,
  },
  {
    id: 'team-lizyany-coronado',
    canonicalName: 'Lizyany Coronado Martínez',
    shortName: 'Lizyany Coronado',
    email: 'lizyany.coronado@unisimon.edu.co',
    username: 'lizyany.coronado',
    cedula: null,
    appRole: 'gestor_firmas',
    positionTitle: 'Gestora de Firmas y Avales — Vicerrectoría',
    groupKind: 'liderazgo_publicaciones',
    benchmarkCohort: 'coordinacion_jefatura',
    assignedFaculty: null,
    campus: 'Barranquilla',
    journalName: null,
    journalRole: null,
    responsibilities: [
      'Revisión documental de soportes para Avales Minciencias (LIB, CAP_LIB, LIB_DIV, LIB_FOR, MAN_GUI)',
      'Gestión de bandeja de firma del Vicerrector de Investigación',
    ],
    aliases: [
      'lizyany coronado martinez',
      'lizyany coronado',
    ],
    active: true,
  },

  // ─── NÚCLEO OPERATIVO: COEDITORES / GESTORES DE FACULTAD (6) + JUAN FERNANDO Y SHARON (2) ───
  {
    id: 'team-yessica-munoz',
    canonicalName: 'Yessica del Carmen Muñoz Reyes',
    shortName: 'Yessica Muñoz Reyes',
    email: 'yessica.munoz@unisimon.edu.co',
    username: 'yessica.munoz',
    cedula: '1140838199',
    appRole: 'editor_libros',
    positionTitle: 'Gestora Editorial de Libros · Coeditora Desarrollo Gerencial',
    groupKind: 'equipo_operativo',
    benchmarkCohort: 'coeditor_gestor',
    assignedFaculty: 'Administración y Negocios',
    campus: 'Barranquilla',
    journalName: 'Desarrollo Gerencial',
    journalRole: 'Coeditor(a) / Editor(a) Ejecutivo(a)',
    responsibilities: [
      'Coeditora / Editora Ejecutiva — Revista Desarrollo Gerencial',
      'Gestora asignada a la Facultad de Administración y Negocios',
      'Coordinación editorial de Libros y Certificados Minciencias',
      'Mentoría investigativa, Similitud Compilatio y Traducciones ENAGO',
    ],
    aliases: [
      'yessica del carmen munoz reyes',
      'yessica munoz reyes',
      'jessica munoz reyes',
      'yessica munoz',
      'jessica munoz',
    ],
    photoUrl: '/editors-school/team/team_p9_img11.jpeg',
    active: true,
  },
  {
    id: 'team-alejandro-corrales',
    canonicalName: 'Alejandro Corrales Barrera',
    shortName: 'Alejandro Corrales',
    email: 'alejandro.corrales@unisimon.edu.co',
    username: 'alejandro.corrales',
    cedula: '1192920741',
    appRole: 'editor_revista',
    positionTitle: 'Coeditor Inv. e Innovación en Ingenierías · Gestor Facultad de Ingenierías',
    groupKind: 'equipo_operativo',
    benchmarkCohort: 'coeditor_gestor',
    assignedFaculty: 'Facultad de Ingenierías',
    campus: 'Barranquilla',
    journalName: 'Investigación e Innovación en Ingenierías',
    journalRole: 'Coeditor(a) / Editor(a) Ejecutivo(a)',
    responsibilities: [
      'Coeditor / Editor Ejecutivo — Revista Investigación e Innovación en Ingenierías',
      'Gestor asignado a Facultad de Ingenierías (Artículos, APC, Traducciones)',
      'Revisión de Similitud Compilatio Magister+ y Mentorías a investigadores',
    ],
    aliases: [
      'alejandro corrales barrera',
      'alejandro corrales',
    ],
    active: true,
  },
  {
    id: 'team-heidy-borja',
    canonicalName: 'Heidy Milena Borja Vargas',
    shortName: 'Heidy Borja Vargas',
    email: 'heidy.borja@unisimon.edu.co',
    username: 'heidy.borja',
    cedula: '1001824278',
    appRole: 'editor_revista',
    positionTitle: 'Coeditora Psicogente · Gestora Ciencias Jurídicas y Sociales',
    groupKind: 'equipo_operativo',
    benchmarkCohort: 'coeditor_gestor',
    assignedFaculty: 'Ciencias Jurídicas y Sociales',
    campus: 'Barranquilla',
    journalName: 'Psicogente',
    journalRole: 'Coeditor(a) / Editor(a) Ejecutivo(a)',
    responsibilities: [
      'Coeditora / Editora Ejecutiva — Revista Psicogente',
      'Gestora asignada a Ciencias Jurídicas y Sociales',
      'Coordinadora de Jornadas de Capacitación Docente',
      'Similitud Compilatio, Traducciones ENAGO y Mentorías',
    ],
    aliases: [
      'heidy milena borja vargas',
      'heidy borja vargas',
      'heidy borja',
      'esp. heidy borja',
      'usb psicologia-revista psicogente',
    ],
    active: true,
  },
  {
    id: 'team-jair-padilla',
    canonicalName: 'Jair Antonio Padilla García',
    shortName: 'Jair Padilla García',
    email: 'jair.padillag@unisimon.edu.co',
    username: 'jair.padillag',
    cedula: '1048273695',
    appRole: 'editor_revista',
    positionTitle: 'Coeditor Educación y Humanismo · Gestor Ciencias Básicas y Biomédicas',
    groupKind: 'equipo_operativo',
    benchmarkCohort: 'coeditor_gestor',
    assignedFaculty: 'Ciencias Básicas y Biomédicas',
    campus: 'Barranquilla',
    journalName: 'Educación y Humanismo',
    journalRole: 'Coeditor(a) / Editor(a) Ejecutivo(a)',
    responsibilities: [
      'Coeditor / Editor Ejecutivo — Revista Educación y Humanismo',
      'Gestor asignado a Ciencias Básicas y Biomédicas',
      'Similitud Compilatio, Traducciones ENAGO y Mentorías',
    ],
    aliases: [
      'jair antonio padilla garcia',
      'jair antonio padilla gracia',
      'jair padilla garcia',
      'jair padilla',
      'revista de educacion y humanismo',
    ],
    active: true,
  },
  {
    id: 'team-wendy-almendrales',
    canonicalName: 'Wendy Johana Almendrales Escobar',
    shortName: 'Wendy Almendrales',
    email: 'wendy.almendrales@unisimon.edu.co',
    username: 'wendy.almendrales',
    cedula: '1192744418',
    appRole: 'editor_revista',
    positionTitle: 'Coeditora Justicia · Gestora Ciencias de la Salud',
    groupKind: 'equipo_operativo',
    benchmarkCohort: 'coeditor_gestor',
    assignedFaculty: 'Ciencias de la Salud',
    campus: 'Barranquilla',
    journalName: 'Justicia',
    journalRole: 'Coeditor(a) / Editor(a) Ejecutivo(a)',
    responsibilities: [
      'Coeditora / Editora Ejecutiva — Revista Justicia',
      'Gestora asignada a Ciencias de la Salud (mayor volumen APC institucional)',
      'Gestión histórica líder en Traducciones ENAGO y Mentorías',
    ],
    aliases: [
      'wendy johana almendrales escobar',
      'wendy almendrales escobar',
      'wendys almendrales',
      'wendy almendrales',
      'wendy johana almendrales',
    ],
    active: true,
  },
  {
    id: 'team-danilo-valenzuela',
    canonicalName: 'Danilo Valenzuela Luna',
    shortName: 'Danilo Valenzuela',
    email: 'danilo.valenzuela@unisimon.edu.co',
    username: 'danilo.valenzuela',
    cedula: null,
    appRole: 'editor_revista',
    positionTitle: 'Gestor Metri-K · Responsable Depto. Ciencias Sociales y Humanas',
    groupKind: 'equipo_operativo',
    benchmarkCohort: 'coeditor_gestor',
    assignedFaculty: 'Departamento de Ciencias Sociales y Humanas',
    campus: 'Barranquilla',
    journalName: null,
    journalRole: null,
    responsibilities: [
      'Gestor asignado al Departamento de Ciencias Sociales y Humanas',
      'Acompañamiento en plataforma Metri-K y Mentorías investigativas',
      'Docente facilitador en Escuela de Editores',
    ],
    aliases: [
      'danilo valenzuela luna',
      'danilo valenzuela',
    ],
    active: true,
  },
  {
    id: 'team-juan-pinerez',
    canonicalName: 'Juan Fernando Piñerez Pérez',
    shortName: 'Juan Fernando Piñerez',
    email: 'juan.pinerez@unisimon.edu.co',
    username: 'juan.pinerez',
    cedula: '1044421553',
    appRole: 'asistente',
    positionTitle: 'Comunicador Social · Líder Transversal de Similitud (Compilatio) y Divulgación',
    groupKind: 'equipo_operativo',
    benchmarkCohort: 'apoyo_transversal',
    assignedFaculty: null,
    campus: 'Barranquilla',
    journalName: null,
    journalRole: null,
    responsibilities: [
      'Revisión transversal de Similitud e Integridad Científica (Compilatio Magister+: Doctorados, Maestrías y Multifacultad)',
      'Comunicación científica, Boletín Editorial y divulgación del Sello Editorial',
      'Facilitador en Escuela de Editores y Jornadas de Capacitación',
    ],
    aliases: [
      'juan fernando pinerez perez',
      'juan fernando pineres perez',
      'juan f. pinerez',
      'juan fernando pinerez',
      'juan fernando pineres',
    ],
    active: true,
  },
  {
    id: 'team-sharon-benitez',
    canonicalName: 'Sharon Andrea Benítez Ayala',
    shortName: 'Sharon Benítez Ayala',
    email: 'sharon.benitez@unisimon.edu.co',
    username: 'sharon.benitez',
    cedula: '1002209952',
    appRole: 'admin_ojs',
    positionTitle: 'Administradora OJS (5 Revistas) · Mentora y Apoyo Editorial Transversal',
    groupKind: 'equipo_operativo',
    benchmarkCohort: 'apoyo_transversal',
    assignedFaculty: null,
    campus: 'Barranquilla',
    journalName: '5 Revistas Científicas (OJS)',
    journalRole: 'Administradora OJS (5 Revistas)',
    responsibilities: [
      'Administración técnica transversal OJS, marcación XML/DOI y metadatos de las 5 Revistas Científicas',
      'Mentoría activa a investigadores y seguimiento de plataforma Metri-K',
      'Ejecución operativa en Planificador y Escuela de Editores',
    ],
    aliases: [
      'sharon andrea benitez ayala',
      'sharon benitez ayala',
      'sharon benitez',
      'sharon andrea benitez',
    ],
    active: true,
  },
  {
    id: 'team-sede-cucuta',
    canonicalName: 'Coordinación Investigación Sede Cúcuta',
    shortName: 'Coord. Sede Cúcuta',
    email: 'investigacioncucuta@unisimon.edu.co',
    username: 'sede.cucuta',
    cedula: null,
    appRole: 'editor_revista',
    positionTitle: 'Enlace Editorial y Mentorías — Sede Cúcuta (Fanny Pierina Ortega Leal)',
    groupKind: 'liderazgo_publicaciones',
    benchmarkCohort: 'ninguno',
    assignedFaculty: null,
    campus: 'Cúcuta',
    journalName: null,
    journalRole: null,
    responsibilities: [
      'Articulación de solicitudes de artículos, mentorías y capacitación docente en Sede Cúcuta',
    ],
    aliases: [
      'coordinacion investigacion sede cucuta',
      'fanny pierina ortega leal',
      'fanny ortega',
    ],
    active: true,
  },

  // ─── 5 EDITORES EN JEFE DE LAS REVISTAS CIENTÍFICAS ───
  {
    id: 'editor-ronald-prieto',
    canonicalName: 'Ronald Antonio Prieto Pulido',
    shortName: 'Ronald Prieto Pulido',
    email: 'ronald.prieto@unisimon.edu.co',
    username: 'ronald.prieto',
    cedula: '450452',
    appRole: 'editor_jefe',
    positionTitle: 'Editor en Jefe — Revista Desarrollo Gerencial',
    groupKind: 'editor_jefe_revista',
    benchmarkCohort: 'editor_jefe',
    assignedFaculty: 'Administración y Negocios',
    campus: 'Barranquilla',
    journalName: 'Desarrollo Gerencial',
    journalRole: 'Editor(a) en Jefe',
    responsibilities: ['Dirección científica y comité editorial de Desarrollo Gerencial'],
    aliases: ['ronald prieto pulido', 'ronald antonio prieto pulido', 'prieto pulido ronald antonio'],
    active: true,
  },
  {
    id: 'editor-yurley-hernandez',
    canonicalName: 'Yurley Karime Hernández Peña',
    shortName: 'Yurley Hernández Peña',
    email: 'yurley.hernandez@unisimon.edu.co',
    username: 'yurley.hernandez',
    cedula: '60444429',
    appRole: 'editor_jefe',
    positionTitle: 'Editora en Jefe — Revista Educación y Humanismo',
    groupKind: 'editor_jefe_revista',
    benchmarkCohort: 'editor_jefe',
    assignedFaculty: 'Ciencias Básicas y Biomédicas',
    campus: 'Cúcuta',
    journalName: 'Educación y Humanismo',
    journalRole: 'Editor(a) en Jefe',
    responsibilities: ['Dirección científica y comité editorial de Educación y Humanismo'],
    aliases: ['yurley karime hernandez pena', 'yurley hernandez pena', 'yurley hernandez'],
    active: true,
  },
  {
    id: 'editor-paola-sanchez',
    canonicalName: 'Paola Andrea Sánchez Sánchez',
    shortName: 'Paola Sánchez Sánchez',
    email: 'paola.sanchezs@unisimon.edu.co',
    username: 'paola.sanchezs',
    cedula: '43632277',
    appRole: 'editor_jefe',
    positionTitle: 'Editora en Jefe — Revista Investigación e Innovación en Ingenierías',
    groupKind: 'editor_jefe_revista',
    benchmarkCohort: 'editor_jefe',
    assignedFaculty: 'Facultad de Ingenierías',
    campus: 'Barranquilla',
    journalName: 'Investigación e Innovación en Ingenierías',
    journalRole: 'Editor(a) en Jefe',
    responsibilities: ['Dirección científica y comité editorial de Investigación e Innovación en Ingenierías'],
    aliases: ['paola sanchez sanchez', 'paola andrea sanchez sanchez'],
    active: true,
  },
  {
    id: 'editor-sandra-diaz',
    canonicalName: 'Sandra Viviana Díaz Rincón',
    shortName: 'Sandra Díaz Rincón',
    email: 'sandra.diaz@unisimon.edu.co',
    username: 'sandra.diaz',
    cedula: '1098634772',
    appRole: 'editor_jefe',
    positionTitle: 'Editora en Jefe — Revista Justicia',
    groupKind: 'editor_jefe_revista',
    benchmarkCohort: 'editor_jefe',
    assignedFaculty: 'Ciencias Jurídicas y Sociales',
    campus: 'Barranquilla',
    journalName: 'Justicia',
    journalRole: 'Editor(a) en Jefe',
    responsibilities: ['Dirección científica y comité editorial de Justicia'],
    aliases: ['sandra viviana diaz rincon', 'sandra diaz rincon', 'sandra diaz'],
    active: true,
  },
  {
    id: 'editor-wilmar-pineda',
    canonicalName: 'Wilmar Fernando Pineda Alhucema',
    shortName: 'Wilmar Pineda Alhucema',
    email: 'wilmar.pineda@unisimon.edu.co',
    username: 'wilmar.pineda',
    cedula: '1129517033',
    appRole: 'editor_jefe',
    positionTitle: 'Editor en Jefe — Revista Psicogente',
    groupKind: 'editor_jefe_revista',
    benchmarkCohort: 'editor_jefe',
    assignedFaculty: 'Ciencias Jurídicas y Sociales',
    campus: 'Barranquilla',
    journalName: 'Psicogente',
    journalRole: 'Editor(a) en Jefe',
    responsibilities: ['Dirección científica y comité editorial de Psicogente'],
    aliases: ['wilmar pineda', 'wilmar fernando pineda alhucema', 'wilmar pineda alhucema'],
    active: true,
  },

  // ─── DIRECTIVOS INSTITUCIONALES ───
  {
    id: 'dir-luis-ortiz',
    canonicalName: 'Luis Eduardo Ortiz Ospino',
    shortName: 'Dr. Luis Ortiz Ospino',
    email: 'luis.ortizo@unisimon.edu.co',
    username: 'luis.ortizo',
    cedula: '72002980',
    appRole: 'vicerrector',
    positionTitle: 'Vicerrector de Investigación, Extensión e Innovación',
    groupKind: 'directivo_institucional',
    benchmarkCohort: 'ninguno',
    assignedFaculty: null,
    campus: 'Barranquilla',
    journalName: null,
    journalRole: null,
    responsibilities: ['Autorización ejecutiva de APC/Traducciones y firma de Avales Institucionales'],
    aliases: ['luis ortiz ospino', 'luis ortiz', 'dr. luis eduardo ortiz ospino', 'luis eduardo ortiz ospino'],
    active: true,
  },
  {
    id: 'dir-nataly-galan',
    canonicalName: 'Nataly Julieth Galán Freyle',
    shortName: 'Dra. Nataly Galán',
    email: 'nataly.galan@unisimon.edu.co',
    username: 'nataly.galan',
    cedula: '1047375149',
    appRole: 'director',
    positionTitle: 'Directora de Investigación',
    groupKind: 'directivo_institucional',
    benchmarkCohort: 'ninguno',
    assignedFaculty: null,
    campus: 'Barranquilla',
    journalName: null,
    journalRole: null,
    responsibilities: ['Supervisión de indicadores de investigación y aprobación de servicios'],
    aliases: ['nataly galan', 'dra. nataly julieth galan freyle', 'nataly julieth galan freyle', 'phd. nataly galan'],
    active: true,
  },

  {
    id: 'dir-ivon-romero',
    canonicalName: 'Ivon Catherine Romero Pérez',
    shortName: 'Ing. Ivon Romero',
    email: 'ivon.romero@unisimon.edu.co',
    username: 'ivon.romero',
    cedula: null,
    appRole: 'director',
    positionTitle: 'Líder / Directora Metri-K',
    groupKind: 'directivo_institucional',
    benchmarkCohort: 'ninguno',
    assignedFaculty: null,
    campus: 'Barranquilla',
    journalName: null,
    journalRole: null,
    responsibilities: ['Coordinación analítica Metri-K, seguimiento transversal en Planificador e interoperabilidad de datos'],
    aliases: ['ivon catherine romero perez', 'ivon romero perez', 'ing. ivon romero'],
    active: true,
  },

  // ─── EQUIPO ALIADO METRI-K (CUENTAS INSTITUCIONALES POR CARGO: PRODUCCIÓN SCOPUS, EVALUADOR Y PLANIFICADOR) ───
  {
    id: 'metrik-gestor-1',
    canonicalName: 'Gestor 1 Metri-K (Luis Varela)',
    shortName: 'Gestor 1 Metri-K · Luis Varela',
    email: 'gestor1_metrik@unisimon.edu.co',
    username: 'gestor1_metrik',
    cedula: null,
    appRole: 'apoyo_metrik',
    positionTitle: 'Gestor 1 Metri-K — Producción Scopus, Evaluador y Planificador',
    groupKind: 'apoyo_aliado',
    benchmarkCohort: 'ninguno',
    assignedFaculty: null,
    campus: 'Barranquilla',
    journalName: null,
    journalRole: null,
    responsibilities: ['Consulta de catálogo institucional Scopus, Evaluador Anti-Depredadoras y seguimiento de tareas asignadas'],
    aliases: ['gestor 1 metrik', 'gestor1_metrik'],
    active: true,
  },
  {
    id: 'metrik-gestor-2',
    canonicalName: 'Gestor 2 Metri-K (Jorge Altamar)',
    shortName: 'Gestor 2 Metri-K · Jorge Altamar',
    email: 'gestor2_metrik@unisimon.edu.co',
    username: 'gestor2_metrik',
    cedula: null,
    appRole: 'apoyo_metrik',
    positionTitle: 'Gestor 2 Metri-K — Producción Scopus, Evaluador y Planificador',
    groupKind: 'apoyo_aliado',
    benchmarkCohort: 'ninguno',
    assignedFaculty: null,
    campus: 'Barranquilla',
    journalName: null,
    journalRole: null,
    responsibilities: ['Consulta de catálogo institucional Scopus, Evaluador Anti-Depredadoras y seguimiento de tareas asignadas'],
    aliases: ['gestor 2 metrik', 'gestor2_metrik'],
    active: true,
  },
  {
    id: 'metrik-gestor-3',
    canonicalName: 'Gestor 3 Metri-K (Juan Arenas)',
    shortName: 'Gestor 3 Metri-K · Juan Arenas',
    email: 'gestor3_metrik@unisimon.edu.co',
    username: 'gestor3_metrik',
    cedula: null,
    appRole: 'apoyo_metrik',
    positionTitle: 'Gestor 3 Metri-K — Producción Scopus, Evaluador y Planificador',
    groupKind: 'apoyo_aliado',
    benchmarkCohort: 'ninguno',
    assignedFaculty: null,
    campus: 'Barranquilla',
    journalName: null,
    journalRole: null,
    responsibilities: ['Consulta de catálogo institucional Scopus, Evaluador Anti-Depredadoras y seguimiento de tareas asignadas'],
    aliases: ['gestor 3 metrik', 'gestor3_metrik'],
    active: true,
  },

  // ─── DIRECCIÓN DE BIBLIOTECA (LIDERAZGO DE NORMALIZACIÓN DE FILIACIÓN AF-ID ANTE SCOPUS / IPW + BONGA) ───
  {
    id: 'biblio-mario-bonfante',
    canonicalName: 'Mario Alfonso Bonfante Aldana',
    shortName: 'Mario Bonfante Aldana',
    email: 'mario.bonfante@unisimon.edu.co',
    username: 'mario.bonfante',
    cedula: '73193163',
    appRole: 'apoyo_biblioteca',
    positionTitle: 'Director del Sistema de Bibliotecas · Administrador Institucional ante Scopus (IPW)',
    groupKind: 'apoyo_aliado',
    benchmarkCohort: 'ninguno',
    assignedFaculty: null,
    campus: 'Barranquilla',
    journalName: null,
    journalRole: null,
    responsibilities: [
      'Liderazgo institucional de solicitudes de normalización y cambio de filiación AF-ID (60106970 / 60112687) ante Elsevier Scopus (IPW y Scopus Support)',
      'Articulación del Repositorio Institucional Bonga con el catálogo de Libros y Revistas Científicas de Ediciones Unisimón',
      'Seguimiento colaborativo de tareas en el Planificador Editorial',
    ],
    aliases: [
      'mario alfonso bonfante aldana',
      'mario bonfante aldana',
      'mario bonfante',
      'mario bonfante-aldana',
      'mbonfante@unisimon.edu.co',
    ],
    active: true,
  },

  // ─── HISTÓRICO AUDITABLE (EX-INTEGRANTES EN REGISTROS ENAGO 2021-2025) ───
  {
    id: 'hist-melissa-teheran',
    canonicalName: 'Melissa Teherán Suárez',
    shortName: 'Melissa Teherán (Histórico)',
    email: 'melissa.teheran.hist@unisimon.edu.co',
    username: 'melissa.teheran',
    cedula: null,
    appRole: 'asistente',
    positionTitle: 'Ex-Gestora de Traducciones (2021–2023)',
    groupKind: 'historico_inactivo',
    benchmarkCohort: 'ninguno',
    assignedFaculty: null,
    campus: 'Barranquilla',
    journalName: null,
    journalRole: null,
    responsibilities: ['Trazabilidad histórica ENAGO (28 encargos 2021-2023)'],
    aliases: ['melissa teheran suarez', 'melissa teheran'],
    active: false,
  },
  {
    id: 'hist-leidy-perez',
    canonicalName: 'Leidy Pérez Coronel',
    shortName: 'Leidy Pérez (Histórico)',
    email: 'leidy.perez.hist@unisimon.edu.co',
    username: 'leidy.perez',
    cedula: null,
    appRole: 'asistente',
    positionTitle: 'Ex-Gestora de Traducciones (2021–2025)',
    groupKind: 'historico_inactivo',
    benchmarkCohort: 'ninguno',
    assignedFaculty: null,
    campus: 'Barranquilla',
    journalName: null,
    journalRole: null,
    responsibilities: ['Trazabilidad histórica ENAGO (26 encargos 2021-2025)'],
    aliases: ['leidy perez coronel', 'leidy perez'],
    active: false,
  },
  {
    id: 'hist-ivone-romero',
    canonicalName: 'Ivone Romero',
    shortName: 'Ivone Romero (Histórico)',
    email: 'ivone.romero.hist@unisimon.edu.co',
    username: 'ivone.romero',
    cedula: null,
    appRole: 'asistente',
    positionTitle: 'Ex-Gestora de Traducciones (2021–2022)',
    groupKind: 'historico_inactivo',
    benchmarkCohort: 'ninguno',
    assignedFaculty: null,
    campus: 'Barranquilla',
    journalName: null,
    journalRole: null,
    responsibilities: ['Trazabilidad histórica ENAGO (19 encargos 2021-2022)'],
    aliases: ['ivone romero', 'ivonne romero'],
    active: false,
  },
];

/**
 * 6 Cuentas Institucionales Oficiales por Facultad / Departamento
 * para que cada Decanatura / Dirección cuente con su propio usuario y panel 360°.
 */
export const OFFICIAL_FACULTY_ACCOUNTS: CanonicalFacultyAccount[] = [
  {
    id: 'fac-administracion',
    facultyName: 'Administración y Negocios',
    shortCode: 'FAC-ADM',
    username: 'administracion',
    accessCode: '340201',
    email: 'facultad.administracion@unisimon.edu.co',
    campus: 'Barranquilla',
    assignedProfessionalName: 'Yessica del Carmen Muñoz Reyes',
    assignedProfessionalEmail: 'yessica.munoz@unisimon.edu.co',
    associatedJournal: 'Desarrollo Gerencial',
  },
  {
    id: 'fac-juridicas',
    facultyName: 'Ciencias Jurídicas y Sociales',
    shortCode: 'FAC-JUR',
    username: 'juridicas',
    accessCode: '340202',
    email: 'facultad.juridicas@unisimon.edu.co',
    campus: 'Barranquilla',
    assignedProfessionalName: 'Heidy Milena Borja Vargas',
    assignedProfessionalEmail: 'heidy.borja@unisimon.edu.co',
    associatedJournal: 'Justicia / Psicogente',
  },
  {
    id: 'fac-basicas',
    facultyName: 'Ciencias Básicas y Biomédicas',
    shortCode: 'FAC-BAS',
    username: 'basicas',
    accessCode: '340203',
    email: 'facultad.basicas@unisimon.edu.co',
    campus: 'Barranquilla',
    assignedProfessionalName: 'Jair Antonio Padilla García',
    assignedProfessionalEmail: 'jair.padillag@unisimon.edu.co',
    associatedJournal: 'Educación y Humanismo',
  },
  {
    id: 'fac-salud',
    facultyName: 'Ciencias de la Salud',
    shortCode: 'FAC-SAL',
    username: 'salud',
    accessCode: '340204',
    email: 'facultad.salud@unisimon.edu.co',
    campus: 'Barranquilla',
    assignedProfessionalName: 'Wendy Johana Almendrales Escobar',
    assignedProfessionalEmail: 'wendy.almendrales@unisimon.edu.co',
    associatedJournal: null,
  },
  {
    id: 'fac-ingenierias',
    facultyName: 'Facultad de Ingenierías',
    shortCode: 'FAC-ING',
    username: 'ingenierias',
    accessCode: '340205',
    email: 'facultad.ingenierias@unisimon.edu.co',
    campus: 'Barranquilla',
    assignedProfessionalName: 'Alejandro Corrales Barrera',
    assignedProfessionalEmail: 'alejandro.corrales@unisimon.edu.co',
    associatedJournal: 'Investigación e Innovación en Ingenierías',
  },
  {
    id: 'fac-humanas',
    facultyName: 'Departamento de Ciencias Sociales y Humanas',
    shortCode: 'DEP-HUM',
    username: 'humanas',
    accessCode: '340206',
    email: 'depto.humanas@unisimon.edu.co',
    campus: 'Barranquilla',
    assignedProfessionalName: 'Danilo Valenzuela Luna',
    assignedProfessionalEmail: 'danilo.valenzuela@unisimon.edu.co',
    associatedJournal: 'Educación y Humanismo',
  },
];

function normClean(raw?: string | null): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Resuelve un miembro del equipo o editor en jefe a partir de cualquier variante de nombre,
 * correo, usuario o cédula.
 */
export function resolveCanonicalTeamMember(query?: string | null): CanonicalTeamMember | null {
  const q = normClean(query);
  if (!q) return null;

  for (const m of PUBLICACIONES_TEAM_MASTER) {
    if (normClean(m.email) === q) return m;
    if (normClean(m.username) === q) return m;
    if (m.cedula && m.cedula === q.replace(/\D/g, '') && q.replace(/\D/g, '').length >= 5) return m;
    if (normClean(m.canonicalName) === q || normClean(m.shortName) === q) return m;
    if (m.aliases.some(a => normClean(a) === q)) return m;
  }

  // Fuzzy exact-subset match for well-known tokens
  for (const m of PUBLICACIONES_TEAM_MASTER) {
    if (m.aliases.some(a => a.length >= 10 && q.includes(normClean(a)))) return m;
  }

  return null;
}

/**
 * Normaliza cualquier nombre del equipo a su escritura canónica exacta;
 * si no pertenece al catálogo maestro, devuelve el texto limpio original.
 */
export function normalizeTeamMemberName(rawName?: string | null): string {
  if (!rawName) return '';
  const hit = resolveCanonicalTeamMember(rawName);
  return hit ? hit.canonicalName : String(rawName).trim();
}

/**
 * Resuelve la cuenta oficial de una Facultad/Departamento por código, usuario, correo o nombre.
 */
export function resolveFacultyAccount(query?: string | null): CanonicalFacultyAccount | null {
  const q = normClean(query);
  if (!q) return null;
  for (const f of OFFICIAL_FACULTY_ACCOUNTS) {
    if (
      normClean(f.username) === q ||
      normClean(f.shortCode) === q ||
      normClean(f.email) === q ||
      f.accessCode === q ||
      normClean(f.facultyName) === q
    ) {
      return f;
    }
  }
  const normalized = normalizeUnisimonFaculty(query, '', { fallback: '' });
  if (normalized && (OFFICIAL_UNISIMON_FACULTIES as readonly string[]).includes(normalized)) {
    return OFFICIAL_FACULTY_ACCOUNTS.find(f => f.facultyName === normalized) || null;
  }
  return null;
}
