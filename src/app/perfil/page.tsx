'use client';

import {
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  BookOpen,
  Briefcase,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Globe,
  KeyRound,
  Mail,
  MapPin,
  Menu,
  Moon,
  Phone,
  Plus,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  UploadCloud,
  User,
  UserCheck,
  X,
} from 'lucide-react';
import { useAuth, ACCESS_MATRIX, type Role } from '@/contexts/AuthContext';
import {
  MAX_MOBILE_DOCK_ITEMS,
  getAllowedMobileDockOptions,
  getDefaultMobileDockKeys,
  resolveEffectiveMobileDockOptions,
  type MobileDockOption,
} from '@/lib/mobileDockCatalog';
import { createClient } from '@/lib/supabase/client';
import { invalidateInstantClientCache } from '@/lib/clientFastCache';
import {
  CURRENT_PRIVACY_POLICY_VERSION,
  UNISIMON_HABEAS_DATA_EMAIL,
  getPrivacyPolicyDocument,
  isPrivacyAdminRole,
  resolvePrivacyConsentScope,
} from '@/lib/privacyPolicyMaster';
import { readInitialUrlParam, syncParamsToUrl } from '@/lib/useUrlSyncedState';
import { useSigedTheme } from '@/lib/sigedTheme';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  Input,
  Label,
  MetrikLoadingState,
  MetrikNativeShareButton,
  MetrikPageHeader,
  MetrikPageShell,
  MetrikScrollableTabsList,
  Progress,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Separator,
  Switch,
  Tabs,
  TabsContent,
  TabsTrigger,
  Textarea,
  cn,
  toast,
} from '@/components/ui/metrik-patterns';

const PROFILE_TABS = ['datos', 'redes', 'seguridad'] as const;
type ProfileTab = (typeof PROFILE_TABS)[number];

const TRANSVERSAL_FACULTY_SENTINEL = '__TRANSVERSAL__';

const ROLE_LABELS: Record<Role, string> = {
  admin: 'Administrador — Jefatura de Publicaciones',
  vicerrector: 'Vicerrector de Investigación, Extensión e Innovación',
  director: 'Dirección de Investigación — Vista Ejecutiva',
  directora_metrik: 'Dirección Metri-K — Seguimiento Analítico sin Precios',
  coord_proyectos: 'Coordinación de Proyectos (APC y Traducciones)',
  gestor_firmas: 'Gestión de Firmas y Autorizaciones — Vicerrectoría',
  dir_biblioteca: 'Dirección de Biblioteca · Administrador Institucional Scopus',
  gestor_mentoria: 'Gestor de Mentoría y Servicios de Unidad Académica',
  editor_libros: 'Gestora Editorial (Libros, Certificados y Revista)',
  editor_revista: 'Coeditor(a) de Revista Científica y Gestor(a) de Facultad',
  admin_ojs: 'Administradora OJS Transversal (5 Revistas)',
  asistente: 'Apoyo Editorial — Similitud Compilatio y Divulgación',
  editor_jefe: 'Editor(a) en Jefe de Revista Científica',
  decano_facultad: 'Decanatura / Dirección de Facultad',
  apoyo_metrik: 'Gestor Metri-K — Producción Scopus, Evaluador y Planificador',
  investigador: 'Docente Investigador — Universidad Simón Bolívar',
};

const MODULE_FRIENDLY_NAMES: Record<string, string> = {
  'mi-panel': 'Mi Panel 360°',
  solicitar: 'Ventanilla de Servicios',
  dashboard: 'Dashboard Ejecutivo',
  scopus: 'Producción Scopus',
  articulos: 'Expedientes de Artículos',
  similitud: 'Similitud Compilatio',
  planner: 'Planificador Editorial',
  journals: 'Revistas Científicas OJS',
  books: 'Libros y Capítulos',
  finances: 'Finanzas y Conciliación',
  aprobaciones: 'Firmas y VoBo Rápido',
  certificates: 'Gestión de Certificados',
  'solicitar-certificado': 'Solicitar Certificado',
  policies: 'Políticas Editoriales',
  'editors-school': 'Escuela de Editores',
  jornadas: 'Jornadas de Capacitación',
  reports: 'Informes y Auditor Minciencias',
  settings: 'Configuración del Sistema',
  team: 'Equipo y Rendimiento 360°',
  mentorias: 'Mentorías Investigativas',
  apc: 'Pagos APC',
  'auditoria-retorno': 'Auditoría y Retorno (APC + ENAGO)',
  traducciones: 'Traducciones ENAGO',
  docentes: 'Docentes 360° (Inversión)',
};

const SUGGESTED_RESEARCH_LINES = [
  'Inteligencia Artificial, Ciencia de Datos y Transformación Digital',
  'Salud Pública, Epidemiología y Atención Primaria',
  'Ciencias Biomédicas, Genética y Biotecnología',
  'Innovación Empresarial, Competitividad y Sostenibilidad',
  'Derecho, Justicia, Paz y Políticas Públicas',
  'Psicología Clínica, Neurociencias y Bienestar Humano',
  'Educación, Pedagogía, Cultura y Sociedad',
  'Ingeniería Aplicada, Energía e Industria 4.0',
  'Cambio Climático, Biodiversidad y Medio Ambiente',
  'Estudios de Género, Familia e Inclusión Social',
];

const SUGGESTED_EDITORIAL_SPECIALTIES = [
  'Gestión Editorial OJS',
  'Sello Editorial de Libros y Capítulos',
  'Similitud Compilatio Magister+',
  'Mentorías Investigativas y Metri-K',
  'Evaluación y Pagos APC',
  'Traducciones y Estilo ENAGO',
  'Certificados y Firmas Digitales',
  'Indexación Scopus / WoS / Publindex',
  'Repositorio Institucional Bonga',
  'Escuela de Editores y Jornadas',
];

const DEFAULT_FACULTIES = [
  'Administración y Negocios',
  'Ciencias Jurídicas y Sociales',
  'Ciencias Básicas y Biomédicas',
  'Ciencias de la Salud',
  'Facultad de Ingenierías',
  'Departamento de Ciencias Sociales y Humanas',
];

interface ProfileApiPayload {
  officialFaculties?: string[];
  profile?: {
    effectiveRole?: string;
    isProfessorProfile?: boolean;
    isStaffProfile?: boolean;
    avatarUrl?: string | null;
    fullName?: string;
    jobTitle?: string;
    phone?: string;
    officeExtension?: string;
    officeHours?: string;
    campus?: string;
    staffLinkageType?: string;
    adheredToPublications?: boolean;
    administrativeUnit?: string;
    editorialSpecialties?: string[];
    canonicalFaculty?: string;
    academicProgram?: string;
    researchGroup?: string;
    researchLines?: string[];
    orcid?: string;
    scopusAuthorId?: string;
    scopusAuthorIds?: string[];
    cvlacUrl?: string;
    googleScholarUrl?: string;
    researchgateUrl?: string;
    linkedinUrl?: string;
    wosResearcherId?: string;
    academiaUrl?: string;
    otherAcademicUrl?: string;
    bio?: string;
    notifyEmail?: boolean;
    email?: string;
    docId?: string;
    journalName?: string;
    mincienciasCategory?: string;
    mobileDockKeys?: string[] | null;
  };
}

function parseScopusIdsFromInput(raw: string): string[] {
  if (!raw || !raw.trim()) return [];
  const seen = new Set<string>();
  const out: string[] = [];

  const urlMatches = raw.matchAll(/authorId\s*=\s*(\d{6,14})/gi);
  for (const m of urlMatches) {
    if (m[1] && !seen.has(m[1])) {
      seen.add(m[1]);
      out.push(m[1]);
    }
  }

  const withoutUrls = raw.replace(/https?:\/\/\S+/gi, ' ');
  const digitMatches = withoutUrls.matchAll(/\b(\d{6,14})\b/g);
  for (const m of digitMatches) {
    if (m[1] && !seen.has(m[1])) {
      seen.add(m[1]);
      out.push(m[1]);
    }
  }

  return out;
}

async function compressAvatarImage(file: File): Promise<File> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined') {
      resolve(file);
      return;
    }
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const targetSize = 480;
      const canvas = document.createElement('canvas');
      canvas.width = targetSize;
      canvas.height = targetSize;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(file);
        return;
      }

      const minSide = Math.min(img.width, img.height);
      const sx = Math.max(0, (img.width - minSide) / 2);
      const sy = Math.max(0, (img.height - minSide) / 2);

      ctx.fillStyle = 'rgb(255, 255, 255)';
      ctx.fillRect(0, 0, targetSize, targetSize);
      ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, targetSize, targetSize);

      canvas.toBlob(
        (blob) => {
          if (!blob) {
            resolve(file);
            return;
          }
          resolve(new File([blob], 'avatar.webp', { type: 'image/webp' }));
        },
        'image/webp',
        0.88,
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
    img.src = objectUrl;
  });
}

export default function MiPerfilPage() {
  const { user, profile, hasAccess, refreshProfile } = useAuth();
  const { theme, isDark, setTheme } = useSigedTheme();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [activeTab, setActiveTab] = useState<ProfileTab>(() =>
    readInitialUrlParam<ProfileTab>('tab', 'datos', PROFILE_TABS),
  );
  const [resettingPrivacyPilot, setResettingPrivacyPilot] = useState(false);

  const handleReopenPrivacyPilotModal = useCallback(async () => {
    setResettingPrivacyPilot(true);
    try {
      const res = await fetch('/api/privacy-consent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reset_pilot_preview' }),
      });
      if (!res.ok) {
        toast.error('No fue posible reabrir la vista piloto de Habeas Data.');
        return;
      }
      await refreshProfile();
    } catch {
      toast.error('Error de red al reactivar la ventana piloto.');
    } finally {
      setResettingPrivacyPilot(false);
    }
  }, [refreshProfile]);
  const [loadingData, setLoadingData] = useState(true);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null,
  );

  const [officialFaculties, setOfficialFaculties] = useState<string[]>(DEFAULT_FACULTIES);
  const [isProfessorProfile, setIsProfessorProfile] = useState(false);
  const [isStaffProfile, setIsStaffProfile] = useState(false);

  // Common & Contact fields
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [fullName, setFullName] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [phone, setPhone] = useState('');
  const [officeExtension, setOfficeExtension] = useState('');
  const [officeHours, setOfficeHours] = useState('');
  const [campus, setCampus] = useState('Barranquilla');
  const [bio, setBio] = useState('');
  const [notifyEmail, setNotifyEmail] = useState(true);

  // Administrative / Publications Team fields
  const [staffLinkageType, setStaffLinkageType] = useState('administrativo_publicaciones');
  const [adheredToPublications, setAdheredToPublications] = useState(true);
  const [administrativeUnit, setAdministrativeUnit] = useState('Departamento de Publicaciones');
  const [editorialSpecialties, setEditorialSpecialties] = useState<string[]>([]);
  const [customSpecialtyDraft, setCustomSpecialtyDraft] = useState('');

  // Professor / Academic fields
  const [canonicalFaculty, setCanonicalFaculty] = useState('');
  const [academicProgram, setAcademicProgram] = useState('');
  const [researchGroup, setResearchGroup] = useState('');
  const [researchLines, setResearchLines] = useState<string[]>([]);
  const [customLineDraft, setCustomLineDraft] = useState('');

  // Academic Social Networks & Scientific IDs
  const [orcid, setOrcid] = useState('');
  const [scopusAuthorIds, setScopusAuthorIds] = useState<string[]>([]);
  const [scopusDraft, setScopusDraft] = useState('');
  const [cvlacUrl, setCvlacUrl] = useState('');
  const [googleScholarUrl, setGoogleScholarUrl] = useState('');
  const [researchgateUrl, setResearchgateUrl] = useState('');
  const [linkedinUrl, setLinkedinUrl] = useState('');
  const [wosResearcherId, setWosResearcherId] = useState('');
  const [academiaUrl, setAcademiaUrl] = useState('');
  const [otherAcademicUrl, setOtherAcademicUrl] = useState('');

  // Read-only metadata
  const [email, setEmail] = useState('');
  const [docId, setDocId] = useState('');
  const [journalName, setJournalName] = useState('');
  const [mincienciasCategory, setMincienciasCategory] = useState('');

  // Password change fields
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPwd, setSavingPwd] = useState(false);

  // Mobile bottom dock customization fields
  const [apiEffectiveRole, setApiEffectiveRole] = useState<string | null>(null);
  const [savedCustomKeys, setSavedCustomKeys] = useState<string[] | null>(() =>
    Array.isArray(profile?.mobile_dock_keys) && profile.mobile_dock_keys.length > 0
      ? profile.mobile_dock_keys
      : null,
  );
  const [selectedDockKeys, setSelectedDockKeys] = useState<string[]>(() =>
    resolveEffectiveMobileDockOptions({
      customKeys: profile?.mobile_dock_keys ?? null,
      role: profile?.role,
      email: profile?.email,
      hasAccess,
    }).map((opt) => opt.key),
  );
  const [savingDock, setSavingDock] = useState(false);

  // Sync active tab to URL without cascading renders
  useEffect(() => {
    syncParamsToUrl({ tab: activeTab }, { tab: 'datos' });
  }, [activeTab]);

  const loadFullProfile = useCallback(async () => {
    try {
      const res = await fetch('/api/profile', { cache: 'no-store' });
      if (res.ok) {
        const json = (await res.json()) as ProfileApiPayload;
        if (Array.isArray(json.officialFaculties) && json.officialFaculties.length > 0) {
          setOfficialFaculties(json.officialFaculties);
        }
        const p = json.profile || {};
        setIsProfessorProfile(Boolean(p.isProfessorProfile));
        setIsStaffProfile(Boolean(p.isStaffProfile));
        setAvatarUrl(p.avatarUrl || null);
        setFullName(p.fullName || '');
        setJobTitle(p.jobTitle || '');
        setPhone(p.phone || '');
        setOfficeExtension(p.officeExtension || '');
        setOfficeHours(p.officeHours || '');
        setCampus(p.campus || 'Barranquilla');
        setStaffLinkageType(p.staffLinkageType || 'administrativo_publicaciones');
        setAdheredToPublications(Boolean(p.adheredToPublications));
        setAdministrativeUnit(p.administrativeUnit || '');
        setEditorialSpecialties(
          Array.isArray(p.editorialSpecialties) ? p.editorialSpecialties : [],
        );
        setCanonicalFaculty(p.canonicalFaculty || '');
        setAcademicProgram(p.academicProgram || '');
        setResearchGroup(p.researchGroup || '');
        setResearchLines(Array.isArray(p.researchLines) ? p.researchLines : []);
        setOrcid(p.orcid || '');
        const initialScopusList =
          Array.isArray(p.scopusAuthorIds) && p.scopusAuthorIds.length > 0
            ? p.scopusAuthorIds
            : parseScopusIdsFromInput(p.scopusAuthorId || '');
        setScopusAuthorIds(initialScopusList);
        setScopusDraft('');
        setCvlacUrl(p.cvlacUrl || '');
        setGoogleScholarUrl(p.googleScholarUrl || '');
        setResearchgateUrl(p.researchgateUrl || '');
        setLinkedinUrl(p.linkedinUrl || '');
        setWosResearcherId(p.wosResearcherId || '');
        setAcademiaUrl(p.academiaUrl || '');
        setOtherAcademicUrl(p.otherAcademicUrl || '');
        setBio(p.bio || '');
        setNotifyEmail(p.notifyEmail !== false);
        setEmail(p.email || '');
        setDocId(p.docId || '');
        setJournalName(p.journalName || '');
        setMincienciasCategory(p.mincienciasCategory || '');

        const nextRoleFromApi = p.effectiveRole || null;
        const nextEmailFromApi = p.email || '';
        const nextSavedDockKeys =
          Array.isArray(p.mobileDockKeys) && p.mobileDockKeys.length > 0
            ? p.mobileDockKeys
            : null;
        setApiEffectiveRole(nextRoleFromApi);
        setSavedCustomKeys(nextSavedDockKeys);
        const resolvedInitialDock = resolveEffectiveMobileDockOptions({
          customKeys: nextSavedDockKeys,
          role: nextRoleFromApi,
          email: nextEmailFromApi,
        });
        if (resolvedInitialDock.length > 0) {
          setSelectedDockKeys(resolvedInitialDock.map((opt) => opt.key));
        }
      }
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    const timer = window.setTimeout(() => {
      void loadFullProfile();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [user, loadFullProfile]);

  // Calculate profile completeness percentage
  const completionPct = useMemo(() => {
    const checks: boolean[] = [
      Boolean(avatarUrl),
      Boolean(fullName.trim()),
      Boolean(phone.trim()),
      Boolean(bio.trim()),
    ];
    if (isProfessorProfile) {
      checks.push(Boolean(canonicalFaculty));
      checks.push(researchLines.length > 0);
      checks.push(
        Boolean(
          orcid.trim() ||
            scopusAuthorIds.length > 0 ||
            scopusDraft.trim() ||
            googleScholarUrl.trim() ||
            cvlacUrl.trim(),
        ),
      );
    }
    if (isStaffProfile) {
      checks.push(Boolean(jobTitle.trim()));
      checks.push(editorialSpecialties.length > 0 || Boolean(administrativeUnit.trim()));
    }
    const done = checks.filter(Boolean).length;
    return Math.round((done / checks.length) * 100);
  }, [
    avatarUrl,
    fullName,
    phone,
    bio,
    isProfessorProfile,
    canonicalFaculty,
    researchLines,
    orcid,
    scopusAuthorIds,
    scopusDraft,
    googleScholarUrl,
    cvlacUrl,
    isStaffProfile,
    jobTitle,
    editorialSpecialties,
    administrativeUnit,
  ]);

  const roleBadgeLabel = profile?.role
    ? ROLE_LABELS[profile.role] || profile.role
    : 'Perfil Activo';

  // Academic signature & scientific IDs summary for native sharing
  const shareSignatureText = useMemo(() => {
    const lines: string[] = [
      `${fullName || profile?.full_name || 'Perfil Institucional'} — Universidad Simón Bolívar`,
    ];
    if (jobTitle.trim()) {
      lines.push(`Cargo: ${jobTitle.trim()}`);
    } else {
      lines.push(`Rol: ${roleBadgeLabel}`);
    }
    if (canonicalFaculty.trim()) {
      lines.push(`Facultad: ${canonicalFaculty.trim()} (${campus})`);
    } else if (administrativeUnit.trim()) {
      lines.push(`Unidad: ${administrativeUnit.trim()} (${campus})`);
    }
    if (researchGroup.trim()) {
      lines.push(
        `Grupo Scienti: ${researchGroup.trim()}${mincienciasCategory ? ` (${mincienciasCategory})` : ''}`,
      );
    }
    if (email && !email.endsWith('@docentes.unisimon.local')) {
      lines.push(`Correo: ${email}`);
    }
    if (orcid.trim()) {
      const orcidHref = orcid.trim().startsWith('http')
        ? orcid.trim()
        : `https://orcid.org/${orcid.trim()}`;
      lines.push(`ORCID: ${orcidHref}`);
    }
    if (scopusAuthorIds.length > 0) {
      lines.push(
        `Scopus Author ID(s): ${scopusAuthorIds
          .map(
            (id) =>
              `${id} (https://www.scopus.com/authid/detail.uri?authorId=${encodeURIComponent(id)})`,
          )
          .join(' · ')}`,
      );
    }
    if (googleScholarUrl.trim()) {
      lines.push(`Google Scholar: ${googleScholarUrl.trim()}`);
    }
    if (cvlacUrl.trim()) {
      lines.push(`CvLAC: ${cvlacUrl.trim()}`);
    }
    return lines.join('\n');
  }, [
    fullName,
    profile?.full_name,
    jobTitle,
    roleBadgeLabel,
    canonicalFaculty,
    campus,
    administrativeUnit,
    researchGroup,
    mincienciasCategory,
    email,
    orcid,
    scopusAuthorIds,
    googleScholarUrl,
    cvlacUrl,
  ]);

  const allSpecialtyOptions = useMemo(() => {
    const merged = [...SUGGESTED_EDITORIAL_SPECIALTIES];
    for (const sp of editorialSpecialties) {
      if (!merged.some((x) => x.toLowerCase() === sp.toLowerCase())) {
        merged.push(sp);
      }
    }
    return merged;
  }, [editorialSpecialties]);

  const toggleItemInList = (
    list: string[],
    setList: (v: string[]) => void,
    item: string,
  ) => {
    const exists = list.some((x) => x.toLowerCase() === item.toLowerCase());
    if (exists) {
      setList(list.filter((x) => x.toLowerCase() !== item.toLowerCase()));
    } else {
      setList([...list, item]);
    }
  };

  const addCustomResearchLine = () => {
    const clean = customLineDraft.trim();
    if (!clean) return;
    if (!researchLines.some((x) => x.toLowerCase() === clean.toLowerCase())) {
      setResearchLines([...researchLines, clean]);
    }
    setCustomLineDraft('');
  };

  const addScopusDraftIds = () => {
    const parsed = parseScopusIdsFromInput(scopusDraft);
    if (parsed.length === 0) {
      if (scopusDraft.trim()) {
        toast.error(
          'Ingresa un Scopus Author ID numérico válido (6 a 14 dígitos) o pega la URL completa de tu perfil Scopus.',
        );
      }
      return;
    }
    const merged = Array.from(new Set([...scopusAuthorIds, ...parsed])).slice(0, 12);
    setScopusAuthorIds(merged);
    setScopusDraft('');
  };

  const removeScopusAuthorId = (targetId: string) => {
    setScopusAuthorIds((prev) => prev.filter((id) => id !== targetId));
  };

  const promotePrimaryScopusId = (targetId: string) => {
    setScopusAuthorIds((prev) => [
      targetId,
      ...prev.filter((id) => id !== targetId),
    ]);
  };

  const addCustomSpecialty = () => {
    const clean = customSpecialtyDraft.trim();
    if (!clean) return;
    if (!editorialSpecialties.some((x) => x.toLowerCase() === clean.toLowerCase())) {
      setEditorialSpecialties([...editorialSpecialties, clean]);
    }
    setCustomSpecialtyDraft('');
  };

  const handleUploadAvatar = async (rawFile: File) => {
    setFeedbackMsg(null);
    if (!rawFile.type.startsWith('image/')) {
      const errText = 'Por favor selecciona una imagen (JPG, PNG o WEBP).';
      setFeedbackMsg({ type: 'err', text: errText });
      toast.error(errText);
      return;
    }

    setUploadingPhoto(true);
    try {
      const optimized = await compressAvatarImage(rawFile);
      const fd = new FormData();
      fd.append('file', optimized);

      const res = await fetch('/api/profile', {
        method: 'POST',
        body: fd,
      });
      const json = (await res.json()) as { avatarUrl?: string; error?: string };
      if (!res.ok) {
        const errText = json.error || 'No fue posible subir la fotografía.';
        setFeedbackMsg({ type: 'err', text: errText });
        toast.error(errText);
        return;
      }

      setAvatarUrl(json.avatarUrl || null);
      invalidateInstantClientCache('team-360:');
      await refreshProfile();
      const okText = 'Tu foto de perfil quedó actualizada en toda la plataforma.';
      setFeedbackMsg({ type: 'ok', text: okText });
      toast.success(okText);
    } catch {
      const errText = 'Error de red al subir la fotografía.';
      setFeedbackMsg({ type: 'err', text: errText });
      toast.error(errText);
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setFeedbackMsg(null);
    setUploadingPhoto(true);
    try {
      const res = await fetch('/api/profile', { method: 'DELETE' });
      if (res.ok) {
        setAvatarUrl(null);
        invalidateInstantClientCache('team-360:');
        await refreshProfile();
        const okText = 'Foto de perfil eliminada. Se restauraron tus iniciales.';
        setFeedbackMsg({ type: 'ok', text: okText });
        toast.success(okText);
      }
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSaveProfile = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFeedbackMsg(null);
    if (!fullName.trim()) {
      const errText = 'El nombre completo no puede estar vacío.';
      setFeedbackMsg({ type: 'err', text: errText });
      toast.error(errText);
      return;
    }
    if (isProfessorProfile && !canonicalFaculty) {
      const errText =
        'Por favor selecciona la Facultad o Departamento al que perteneces.';
      setFeedbackMsg({ type: 'err', text: errText });
      toast.error(errText);
      return;
    }

    const pendingDraftIds = parseScopusIdsFromInput(scopusDraft);
    if (scopusDraft.trim() && pendingDraftIds.length === 0) {
      const errText =
        'El Scopus Author ID escrito no tiene un formato válido (ingresa dígitos ej. 57192267481 o la URL del perfil en Scopus).';
      setFeedbackMsg({ type: 'err', text: errText });
      toast.error(errText);
      return;
    }
    const finalScopusIds = Array.from(
      new Set([...scopusAuthorIds, ...pendingDraftIds]),
    ).slice(0, 12);
    if (pendingDraftIds.length > 0) {
      setScopusAuthorIds(finalScopusIds);
      setScopusDraft('');
    }

    setSavingProfile(true);
    try {
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName,
          jobTitle,
          phone,
          officeExtension,
          officeHours,
          campus,
          staffLinkageType,
          adheredToPublications,
          administrativeUnit: adheredToPublications
            ? 'Departamento de Publicaciones'
            : administrativeUnit,
          editorialSpecialties,
          canonicalFaculty,
          academicProgram,
          researchGroup,
          researchLines,
          orcid,
          scopusAuthorId: finalScopusIds[0] || '',
          scopusAuthorIds: finalScopusIds,
          cvlacUrl,
          googleScholarUrl,
          researchgateUrl,
          linkedinUrl,
          wosResearcherId,
          academiaUrl,
          otherAcademicUrl,
          bio,
          notifyEmail,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        const errText = json.error || 'No se pudieron guardar los cambios.';
        setFeedbackMsg({ type: 'err', text: errText });
        toast.error(errText);
        return;
      }

      invalidateInstantClientCache('team-360:');
      invalidateInstantClientCache('docentes-360');
      await refreshProfile();
      const okText =
        'Tu perfil institucional, datos de contacto y redes académicas se guardaron correctamente.';
      setFeedbackMsg({ type: 'ok', text: okText });
      toast.success(okText);
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordUpdate = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFeedbackMsg(null);
    if (newPassword.length < 6) {
      const errText = 'La nueva contraseña debe tener mínimo 6 caracteres.';
      setFeedbackMsg({ type: 'err', text: errText });
      toast.error(errText);
      return;
    }
    if (newPassword !== confirmPassword) {
      const errText = 'Las contraseñas ingresadas no coinciden.';
      setFeedbackMsg({ type: 'err', text: errText });
      toast.error(errText);
      return;
    }

    setSavingPwd(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
        data: { custom_password_changed: true },
      });
      if (error) {
        setFeedbackMsg({ type: 'err', text: error.message });
        toast.error(error.message);
        return;
      }
      setNewPassword('');
      setConfirmPassword('');
      const okText = 'Tu contraseña se actualizó exitosamente.';
      setFeedbackMsg({ type: 'ok', text: okText });
      toast.success(okText);
    } finally {
      setSavingPwd(false);
    }
  };

  const effectiveRole = profile?.role || apiEffectiveRole;
  const effectiveEmail = profile?.email || email || user?.email || null;

  const allowedDockOptions = useMemo(
    () => getAllowedMobileDockOptions(effectiveRole, effectiveEmail, hasAccess),
    [effectiveRole, effectiveEmail, hasAccess],
  );

  const allowedDockMap = useMemo(() => {
    const map = new Map<string, MobileDockOption>();
    for (const opt of allowedDockOptions) {
      map.set(opt.key, opt);
    }
    return map;
  }, [allowedDockOptions]);

  const baselineSavedKeys = useMemo(
    () =>
      resolveEffectiveMobileDockOptions({
        customKeys: savedCustomKeys,
        role: effectiveRole,
        email: effectiveEmail,
        hasAccess,
      }).map((opt) => opt.key),
    [savedCustomKeys, effectiveRole, effectiveEmail, hasAccess],
  );

  const activeSelectedDockKeys = useMemo(() => {
    const validSelected = selectedDockKeys.filter((k) => allowedDockMap.has(k));
    return validSelected.length > 0 ? validSelected : baselineSavedKeys;
  }, [selectedDockKeys, allowedDockMap, baselineSavedKeys]);

  const selectedDockOptions = useMemo(
    () =>
      activeSelectedDockKeys
        .map((k) => allowedDockMap.get(k))
        .filter((opt): opt is MobileDockOption => Boolean(opt)),
    [activeSelectedDockKeys, allowedDockMap],
  );

  const hasCustomDock = Boolean(savedCustomKeys && savedCustomKeys.length > 0);

  const hasUnsavedDockChanges = useMemo(() => {
    if (activeSelectedDockKeys.length !== baselineSavedKeys.length) return true;
    for (let i = 0; i < activeSelectedDockKeys.length; i += 1) {
      if (activeSelectedDockKeys[i] !== baselineSavedKeys[i]) return true;
    }
    return false;
  }, [activeSelectedDockKeys, baselineSavedKeys]);

  const handleToggleDockKey = (key: string) => {
    const exists = activeSelectedDockKeys.includes(key);
    if (exists) {
      if (activeSelectedDockKeys.length <= 1) {
        toast.info('Debes mantener al menos 1 atajo rápido en la barra inferior.');
        return;
      }
      setSelectedDockKeys(activeSelectedDockKeys.filter((k) => k !== key));
      return;
    }

    if (activeSelectedDockKeys.length >= MAX_MOBILE_DOCK_ITEMS) {
      toast.info(
        'Puedes fijar máximo 4 atajos rápidos junto al botón Menú. Desmarca uno primero para cambiarlo.',
      );
      return;
    }

    setSelectedDockKeys([...activeSelectedDockKeys, key]);
  };

  const handleMoveDockKey = (index: number, direction: -1 | 1) => {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= activeSelectedDockKeys.length) return;
    const next = [...activeSelectedDockKeys];
    const [moved] = next.splice(index, 1);
    if (!moved) return;
    next.splice(nextIndex, 0, moved);
    setSelectedDockKeys(next);
  };

  const handleRemoveDockKey = (key: string) => {
    if (activeSelectedDockKeys.length <= 1) {
      toast.info('Debes mantener al menos 1 atajo rápido en la barra inferior.');
      return;
    }
    setSelectedDockKeys(activeSelectedDockKeys.filter((k) => k !== key));
  };

  const handleResetDefaultDock = async () => {
    setFeedbackMsg(null);
    setSavingDock(true);
    try {
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'update_mobile_dock', mobileDockKeys: null }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        const errText = json.error || 'No fue posible restaurar los atajos móviles.';
        setFeedbackMsg({ type: 'err', text: errText });
        toast.error(errText);
        return;
      }

      const resetKeys = getDefaultMobileDockKeys(effectiveRole, effectiveEmail)
        .filter((k) => allowedDockMap.has(k))
        .slice(0, MAX_MOBILE_DOCK_ITEMS);

      setSavedCustomKeys(null);
      setSelectedDockKeys(resetKeys);

      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('pubmanager-mobile-dock-updated', {
            detail: { keys: null },
          }),
        );
      }

      await refreshProfile();
      toast.success('Atajos móviles restaurados a los predeterminados de tu cargo.');
    } catch {
      toast.error('Error de red al restaurar los atajos móviles.');
    } finally {
      setSavingDock(false);
    }
  };

  const handleSaveCustomDock = async () => {
    setFeedbackMsg(null);
    if (activeSelectedDockKeys.length === 0) {
      toast.error('Debes elegir al menos 1 atajo rápido antes de guardar.');
      return;
    }

    setSavingDock(true);
    try {
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_mobile_dock',
          mobileDockKeys: activeSelectedDockKeys,
        }),
      });
      const json = (await res.json()) as {
        mobileDockKeys?: string[] | null;
        error?: string;
      };
      if (!res.ok) {
        const errText = json.error || 'No se pudieron guardar tus atajos móviles.';
        setFeedbackMsg({ type: 'err', text: errText });
        toast.error(errText);
        return;
      }

      const persistedKeys =
        Array.isArray(json.mobileDockKeys) && json.mobileDockKeys.length > 0
          ? json.mobileDockKeys
          : activeSelectedDockKeys;

      setSavedCustomKeys(persistedKeys);
      setSelectedDockKeys(persistedKeys);

      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('pubmanager-mobile-dock-updated', {
            detail: { keys: persistedKeys },
          }),
        );
      }

      await refreshProfile();
      toast.success('Barra inferior móvil actualizada.');
    } catch {
      toast.error('Error de red al guardar tus atajos móviles.');
    } finally {
      setSavingDock(false);
    }
  };

  const handleDropZoneKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fileInputRef.current?.click();
    }
  };

  const initials = (fullName || profile?.full_name || email || 'US')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  const roleMatrix = profile?.role ? ACCESS_MATRIX[profile.role] || {} : {};
  const enabledModules = Object.entries(roleMatrix).filter(
    ([, lvl]) => lvl === 'full' || lvl === 'read',
  );

  return (
    <MetrikPageShell>
      <MetrikPageHeader
        eyebrow="Mi Perfil Institucional · Universidad Simón Bolívar"
        badgeText={roleBadgeLabel}
        badgeTone="primary"
        title={
          isProfessorProfile
            ? 'Mi Perfil Docente: Foto, Facultad, Líneas y Redes Académicas'
            : 'Mi Perfil Institucional: Foto, Contacto y Adscripción Editorial'
        }
        description={
          isProfessorProfile
            ? 'Actualiza tu fotografía institucional, confirma tu facultad, registra tus líneas de investigación y conecta tus identificadores ORCID, Scopus y Google Scholar.'
            : 'Personaliza tu fotografía institucional, teléfono de contacto, adscripción al Departamento de Publicaciones y redes profesionales.'
        }
        actions={
          <>
            <MetrikNativeShareButton
              title={`${fullName || 'Perfil Institucional'} — Universidad Simón Bolívar`}
              text={shareSignatureText}
              label="Compartir firma académica"
            />
            <Button
              asChild
              variant="outline"
              size="sm"
              leftIcon={<UserCheck className="size-4" aria-hidden="true" />}
            >
              <Link href="/mi-panel">Volver a Mi Panel 360°</Link>
            </Button>
          </>
        }
      />

      {feedbackMsg ? (
        <Alert tone={feedbackMsg.type === 'ok' ? 'success' : 'danger'}>
          <AlertTitle>
            {feedbackMsg.type === 'ok' ? 'Actualización exitosa' : 'Revisa la información'}
          </AlertTitle>
          <AlertDescription>{feedbackMsg.text}</AlertDescription>
        </Alert>
      ) : null}

      {loadingData ? (
        <MetrikLoadingState kpiCount={0} rows={6} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start min-w-0">
          {/* COLUMNA IZQUIERDA (lg:col-span-4): AVATAR, ROL, COMPLETITUD Y CREDENCIAL */}
          <Card className="lg:col-span-4 rounded-xl min-w-0">
            <CardContent className="p-5 sm:p-6 space-y-5">
              <div className="flex flex-col items-center text-center space-y-3">
                <div className="relative size-28 sm:size-32">
                  {avatarUrl ? (
                    <img
                      src={avatarUrl}
                      alt={fullName || 'Foto de perfil'}
                      className="size-28 sm:size-32 rounded-2xl object-cover border-2 border-primary shadow-sm"
                    />
                  ) : (
                    <div className="size-28 sm:size-32 rounded-2xl bg-primary-soft text-primary border border-primary/30 flex items-center justify-center font-display text-3xl sm:text-4xl font-bold tracking-tight shadow-xs">
                      {initials || 'US'}
                    </div>
                  )}

                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    disabled={uploadingPhoto}
                    onClick={() => fileInputRef.current?.click()}
                    aria-label="Cambiar foto de perfil"
                    className="absolute -right-1.5 -bottom-1.5 size-9 rounded-xl bg-surface border-border-strong shadow-sm"
                  >
                    <Camera className="size-4 text-primary" aria-hidden="true" />
                  </Button>
                </div>

                <div className="space-y-1 min-w-0 max-w-full">
                  <h2 className="font-display text-lg font-bold text-fg break-words">
                    {fullName || 'Usuario Institucional'}
                  </h2>
                  {jobTitle ? (
                    <p className="text-xs font-medium text-fg-muted break-words">{jobTitle}</p>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  <Badge tone="primary" size="sm" dot>
                    {roleBadgeLabel}
                  </Badge>
                  {mincienciasCategory ? (
                    <Badge tone="info" size="sm">
                      Minciencias: {mincienciasCategory}
                    </Badge>
                  ) : null}
                </div>
              </div>

              {/* Barra de Completitud del Perfil */}
              <div className="rounded-xl border border-border bg-bg/60 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                  <span className="text-fg">Completitud de tu perfil</span>
                  <span
                    className={cn(
                      'font-mono tabular-nums',
                      completionPct >= 85 ? 'text-primary' : 'text-info',
                    )}
                  >
                    {completionPct}%
                  </span>
                </div>
                <Progress
                  value={completionPct}
                  tone={completionPct >= 85 ? 'success' : 'primary'}
                  aria-label="Porcentaje de completitud del perfil"
                />
              </div>

              {/* Zona Drag & Drop accesible para fotografía */}
              <div className="space-y-2 text-center">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleUploadAvatar(f);
                    e.target.value = '';
                  }}
                />

                <div
                  role="button"
                  tabIndex={0}
                  aria-label="Subir o arrastrar fotografía institucional"
                  onClick={() => fileInputRef.current?.click()}
                  onKeyDown={handleDropZoneKeyDown}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragActive(false);
                    const f = e.dataTransfer.files?.[0];
                    if (f) void handleUploadAvatar(f);
                  }}
                  className={cn(
                    'rounded-xl border border-dashed p-3.5 cursor-pointer transition-colors duration-fast',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    dragActive
                      ? 'border-primary bg-primary-soft/40'
                      : 'border-border-strong bg-bg/60 hover:bg-surface-muted/60',
                  )}
                >
                  <UploadCloud
                    className="size-5 text-primary mx-auto mb-1.5"
                    aria-hidden="true"
                  />
                  <div className="text-xs font-semibold text-fg">
                    {uploadingPhoto
                      ? 'Subiendo y optimizando foto...'
                      : 'Haz clic o arrastra tu foto aquí'}
                  </div>
                  <div className="text-[11px] text-fg-muted mt-0.5">
                    JPG, PNG o WEBP · Ajuste cuadrado WebP 480×480 automático
                  </div>
                </div>

                {avatarUrl ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={uploadingPhoto}
                    onClick={() => void handleRemoveAvatar()}
                    leftIcon={<Trash2 className="size-3.5" aria-hidden="true" />}
                    className="text-danger hover:text-danger"
                  >
                    Quitar foto actual
                  </Button>
                ) : null}
              </div>

              <Separator />

              {/* Ficha resumen institucional en vivo */}
              <div className="space-y-2.5 text-xs min-w-0">
                {isStaffProfile ? (
                  <Badge
                    tone={adheredToPublications ? 'success' : 'info'}
                    size="md"
                    dot
                    className="w-full justify-start py-1.5 whitespace-normal"
                  >
                    {adheredToPublications
                      ? 'Adscrito(a) al Departamento de Publicaciones'
                      : `Unidad: ${administrativeUnit || 'Dependencia Aliada'}`}
                  </Badge>
                ) : null}

                {email && !email.endsWith('@docentes.unisimon.local') ? (
                  <div className="flex items-center gap-2 text-fg min-w-0">
                    <Mail className="size-3.5 text-primary shrink-0" aria-hidden="true" />
                    <span className="truncate font-mono text-[11.5px]">{email}</span>
                  </div>
                ) : null}

                {phone ? (
                  <div className="flex items-center gap-2 text-fg min-w-0">
                    <Phone className="size-3.5 text-primary shrink-0" aria-hidden="true" />
                    <span className="font-mono text-[11.5px] tabular-nums break-words">
                      <strong className="font-semibold">{phone}</strong>
                      {officeExtension ? ` · Ext. ${officeExtension}` : ''}
                    </span>
                  </div>
                ) : null}

                {docId ? (
                  <div className="flex items-center gap-2 text-fg min-w-0">
                    <ShieldCheck className="size-3.5 text-info shrink-0" aria-hidden="true" />
                    <span>
                      Documento:{' '}
                      <strong className="font-mono font-semibold tabular-nums">{docId}</strong>
                    </span>
                  </div>
                ) : null}

                {campus ? (
                  <div className="flex items-center gap-2 text-fg min-w-0">
                    <MapPin className="size-3.5 text-warning shrink-0" aria-hidden="true" />
                    <span>
                      Sede: <strong className="font-semibold">{campus}</strong>
                    </span>
                  </div>
                ) : null}

                {canonicalFaculty ? (
                  <div className="flex items-start gap-2 text-fg min-w-0">
                    <Building2
                      className="size-3.5 text-info shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span className="break-words">
                      Facultad: <strong className="font-semibold">{canonicalFaculty}</strong>
                    </span>
                  </div>
                ) : null}

                {journalName ? (
                  <div className="flex items-start gap-2 text-fg min-w-0">
                    <BookOpen
                      className="size-3.5 text-primary shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span className="break-words">
                      Revista OJS: <strong className="font-semibold">{journalName}</strong>
                    </span>
                  </div>
                ) : null}

                {researchGroup ? (
                  <div className="flex items-start gap-2 text-fg min-w-0">
                    <Globe
                      className="size-3.5 text-warning shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span className="break-words">
                      Grupo: <strong className="font-semibold">{researchGroup}</strong>
                      {mincienciasCategory ? ` (${mincienciasCategory})` : ''}
                    </span>
                  </div>
                ) : null}
              </div>
            </CardContent>
          </Card>

          {/* COLUMNA DERECHA (lg:col-span-8): PESTAÑAS DE DATOS, REDES Y SEGURIDAD */}
          <Card className="lg:col-span-8 rounded-xl min-w-0">
            <CardContent className="p-4 sm:p-6 min-w-0">
              <Tabs
                value={activeTab}
                onValueChange={(next) => setActiveTab(next as ProfileTab)}
                className="w-full min-w-0 space-y-5"
              >
                <MetrikScrollableTabsList>
                  <TabsTrigger value="datos">
                    <User className="size-4 mr-1.5" aria-hidden="true" />
                    <span>
                      {isProfessorProfile
                        ? '1. Contacto, Facultad y Líneas'
                        : '1. Contacto y Vinculación'}
                    </span>
                  </TabsTrigger>
                  <TabsTrigger value="redes">
                    <Globe className="size-4 mr-1.5" aria-hidden="true" />
                    <span>2. Redes Académicas e IDs</span>
                  </TabsTrigger>
                  <TabsTrigger value="seguridad">
                    <KeyRound className="size-4 mr-1.5" aria-hidden="true" />
                    <span>3. Contraseña y Accesos</span>
                  </TabsTrigger>
                </MetrikScrollableTabsList>

                {/* ===============================================================
                 * PESTAÑA 1: DATOS DE CONTACTO, VINCULACIÓN Y LÍNEAS
                 * =============================================================== */}
                <TabsContent value="datos" className="min-w-0">
                  <form onSubmit={handleSaveProfile} className="space-y-5 min-w-0">
                    {/* SECCIÓN A: DATOS BÁSICOS Y TELÉFONO DE CONTACTO */}
                    <div className="rounded-xl border border-border bg-bg/50 p-4 sm:p-5 space-y-4 min-w-0">
                      <div className="flex items-center gap-2 font-display text-sm font-semibold text-fg">
                        <Phone className="size-4 text-primary shrink-0" aria-hidden="true" />
                        <span>Información Personal, Sede y Teléfono de Contacto</span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 min-w-0">
                        <div className="space-y-1.5 min-w-0">
                          <Label htmlFor="pf-fullname" required>
                            Nombre completo visible
                          </Label>
                          <Input
                            id="pf-fullname"
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                            required
                          />
                        </div>

                        <div className="space-y-1.5 min-w-0">
                          <Label htmlFor="pf-jobtitle">Cargo o título profesional</Label>
                          <Input
                            id="pf-jobtitle"
                            value={jobTitle}
                            onChange={(e) => setJobTitle(e.target.value)}
                            placeholder={
                              isProfessorProfile
                                ? 'Ej. Profesor Investigador Senior / Doctor en...'
                                : 'Ej. Coeditor(a) Revista Científica / Gestor(a) Editorial'
                            }
                          />
                        </div>

                        <div className="space-y-1.5 min-w-0">
                          <Label htmlFor="pf-phone">Teléfono celular / WhatsApp</Label>
                          <Input
                            id="pf-phone"
                            type="tel"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            placeholder="Ej. +57 300 123 4567"
                          />
                        </div>

                        <div className="space-y-1.5 min-w-0">
                          <Label htmlFor="pf-campus">Sede institucional</Label>
                          <Select value={campus} onValueChange={setCampus}>
                            <SelectTrigger id="pf-campus" aria-label="Sede institucional">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="Barranquilla">Sede Barranquilla</SelectItem>
                              <SelectItem value="Cúcuta">Sede Cúcuta</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>

                        {isStaffProfile ? (
                          <>
                            <div className="space-y-1.5 min-w-0">
                              <Label htmlFor="pf-extension">
                                Extensión telefónica / Ubicación oficina
                              </Label>
                              <Input
                                id="pf-extension"
                                value={officeExtension}
                                onChange={(e) => setOfficeExtension(e.target.value)}
                                placeholder="Ej. Ext. 5412 · Sede 3 Publicaciones"
                              />
                            </div>

                            <div className="space-y-1.5 min-w-0">
                              <Label htmlFor="pf-hours" className="inline-flex items-center gap-1.5">
                                <Clock className="size-3.5 text-fg-subtle" aria-hidden="true" />
                                <span>Horario de atención editorial</span>
                              </Label>
                              <Input
                                id="pf-hours"
                                value={officeHours}
                                onChange={(e) => setOfficeHours(e.target.value)}
                                placeholder="Ej. Lun–Vie 8:00 a. m. – 5:30 p. m."
                              />
                            </div>
                          </>
                        ) : null}
                      </div>
                    </div>

                    {/* SECCIÓN B1: VINCULACIÓN ADMINISTRATIVA Y ADSCRIPCIÓN EDITORIAL */}
                    {isStaffProfile ? (
                      <div className="rounded-xl border border-primary/30 bg-primary-soft/20 p-4 sm:p-5 space-y-4 min-w-0">
                        <div className="flex items-center gap-2 font-display text-sm font-semibold text-fg">
                          <Briefcase className="size-4 text-primary shrink-0" aria-hidden="true" />
                          <span>
                            Vinculación Administrativa y Adscripción al Departamento de
                            Publicaciones
                          </span>
                        </div>

                        <div className="space-y-2 min-w-0">
                          <Label>
                            ¿Eres personal administrativo adscrito directamente al Departamento de
                            Publicaciones?
                          </Label>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                            <button
                              type="button"
                              aria-pressed={adheredToPublications}
                              onClick={() => {
                                setAdheredToPublications(true);
                                setStaffLinkageType('administrativo_publicaciones');
                                setAdministrativeUnit('Departamento de Publicaciones');
                              }}
                              className={cn(
                                'rounded-xl border p-3.5 text-left transition-colors duration-fast',
                                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                adheredToPublications
                                  ? 'border-primary bg-surface shadow-xs'
                                  : 'border-border bg-surface/70 hover:bg-surface',
                              )}
                            >
                              <div className="flex items-center gap-2 text-xs font-semibold text-fg">
                                <CheckCircle2
                                  className={cn(
                                    'size-4 shrink-0',
                                    adheredToPublications ? 'text-primary' : 'text-fg-subtle',
                                  )}
                                  aria-hidden="true"
                                />
                                <span>Sí, adscrito(a) a Publicaciones</span>
                              </div>
                              <p className="text-[11px] text-fg-muted mt-1 leading-relaxed">
                                Planta administrativa / editorial directa del Departamento de
                                Publicaciones.
                              </p>
                            </button>

                            <button
                              type="button"
                              aria-pressed={!adheredToPublications}
                              onClick={() => {
                                setAdheredToPublications(false);
                                if (staffLinkageType === 'administrativo_publicaciones') {
                                  setStaffLinkageType('administrativo_aliado');
                                }
                                if (administrativeUnit === 'Departamento de Publicaciones') {
                                  setAdministrativeUnit('');
                                }
                              }}
                              className={cn(
                                'rounded-xl border p-3.5 text-left transition-colors duration-fast',
                                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                !adheredToPublications
                                  ? 'border-info bg-surface shadow-xs'
                                  : 'border-border bg-surface/70 hover:bg-surface',
                              )}
                            >
                              <div className="flex items-center gap-2 text-xs font-semibold text-fg">
                                <Building2
                                  className={cn(
                                    'size-4 shrink-0',
                                    !adheredToPublications ? 'text-info' : 'text-fg-subtle',
                                  )}
                                  aria-hidden="true"
                                />
                                <span>Otra unidad / Facultad aliada</span>
                              </div>
                              <p className="text-[11px] text-fg-muted mt-1 leading-relaxed">
                                Biblioteca, Metri-K / Vicerrectoría, Decanatura o Docente Editor(a)
                                en Jefe.
                              </p>
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 min-w-0">
                          <div className="space-y-1.5 min-w-0">
                            <Label htmlFor="pf-linkage">Modalidad de vinculación</Label>
                            <Select
                              value={staffLinkageType}
                              onValueChange={(val) => {
                                setStaffLinkageType(val);
                                if (val === 'administrativo_publicaciones') {
                                  setAdheredToPublications(true);
                                  setAdministrativeUnit('Departamento de Publicaciones');
                                }
                              }}
                            >
                              <SelectTrigger
                                id="pf-linkage"
                                aria-label="Modalidad de vinculación"
                                className="bg-surface"
                              >
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="administrativo_publicaciones">
                                  Administrativo(a) — Departamento de Publicaciones
                                </SelectItem>
                                <SelectItem value="administrativo_aliado">
                                  Administrativo(a) — Unidad Institucional Aliada
                                </SelectItem>
                                <SelectItem value="docente_editor_revista">
                                  Docente con Encargo Editorial (Editor/a en Jefe o Coeditor/a)
                                </SelectItem>
                                <SelectItem value="directivo_academico">
                                  Directivo(a) Institucional / Decanatura
                                </SelectItem>
                              </SelectContent>
                            </Select>
                          </div>

                          {!adheredToPublications ? (
                            <div className="space-y-1.5 min-w-0">
                              <Label htmlFor="pf-admin-unit">
                                Dependencia o Facultad de adscripción
                              </Label>
                              <Input
                                id="pf-admin-unit"
                                value={administrativeUnit}
                                onChange={(e) => setAdministrativeUnit(e.target.value)}
                                placeholder="Ej. Sistema de Bibliotecas / Vicerrectoría / Facultad..."
                                className="bg-surface"
                              />
                            </div>
                          ) : null}

                          {!isProfessorProfile ? (
                            <div className="space-y-1.5 min-w-0">
                              <Label htmlFor="pf-staff-faculty">
                                Facultad que acompañas editorialmente (si aplica)
                              </Label>
                              <Select
                                value={canonicalFaculty || TRANSVERSAL_FACULTY_SENTINEL}
                                onValueChange={(v) =>
                                  setCanonicalFaculty(
                                    v === TRANSVERSAL_FACULTY_SENTINEL ? '' : v,
                                  )
                                }
                              >
                                <SelectTrigger
                                  id="pf-staff-faculty"
                                  aria-label="Facultad que acompañas editorialmente"
                                  className="bg-surface"
                                >
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value={TRANSVERSAL_FACULTY_SENTINEL}>
                                    Transversal / Todas las Facultades
                                  </SelectItem>
                                  {officialFaculties.map((f) => (
                                    <SelectItem key={f} value={f}>
                                      {f}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          ) : null}
                        </div>

                        <div className="space-y-2.5 min-w-0">
                          <Label htmlFor="pf-custom-specialty">
                            Procesos y líneas editoriales bajo tu gestión (selecciona las que
                            apliquen)
                          </Label>
                          <div className="flex flex-wrap gap-2">
                            {allSpecialtyOptions.map((sp) => {
                              const selected = editorialSpecialties.some(
                                (x) => x.toLowerCase() === sp.toLowerCase(),
                              );
                              return (
                                <Button
                                  key={sp}
                                  type="button"
                                  size="sm"
                                  variant={selected ? 'secondary' : 'outline'}
                                  aria-pressed={selected}
                                  leftIcon={
                                    selected ? (
                                      <Check className="size-3.5" aria-hidden="true" />
                                    ) : (
                                      <Plus className="size-3.5" aria-hidden="true" />
                                    )
                                  }
                                  onClick={() =>
                                    toggleItemInList(
                                      editorialSpecialties,
                                      setEditorialSpecialties,
                                      sp,
                                    )
                                  }
                                  className={cn(
                                    selected
                                      ? 'border-primary bg-primary text-white hover:bg-primary-hover'
                                      : 'bg-surface',
                                  )}
                                >
                                  {sp}
                                </Button>
                              );
                            })}
                          </div>

                          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                            <Input
                              id="pf-custom-specialty"
                              value={customSpecialtyDraft}
                              onChange={(e) => setCustomSpecialtyDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  addCustomSpecialty();
                                }
                              }}
                              placeholder="Agregar otra función o especialidad..."
                              className="flex-1 min-w-0 bg-surface"
                            />
                            <Button
                              type="button"
                              variant="outline"
                              onClick={addCustomSpecialty}
                              leftIcon={<Plus className="size-4" aria-hidden="true" />}
                              className="bg-surface shrink-0"
                            >
                              Agregar
                            </Button>
                          </div>
                        </div>
                      </div>
                    ) : null}

                    {/* SECCIÓN B2: FACULTAD Y LÍNEAS DE INVESTIGACIÓN (DOCENTES / EDITORES EN JEFE) */}
                    {isProfessorProfile ? (
                      <div className="rounded-xl border border-info/30 bg-info-soft/20 p-4 sm:p-5 space-y-4 min-w-0">
                        <div className="flex items-center gap-2 font-display text-sm font-semibold text-fg">
                          <Building2 className="size-4 text-info shrink-0" aria-hidden="true" />
                          <span>Adscripción de Facultad, Grupo y Líneas de Investigación</span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 min-w-0">
                          <div className="space-y-1.5 min-w-0">
                            <Label htmlFor="pf-prof-faculty" required>
                              ¿A qué Facultad o Departamento perteneces?
                            </Label>
                            <Select
                              value={canonicalFaculty || undefined}
                              onValueChange={setCanonicalFaculty}
                            >
                              <SelectTrigger
                                id="pf-prof-faculty"
                                aria-label="Facultad o Departamento oficial"
                                className="bg-surface"
                              >
                                <SelectValue placeholder="Selecciona tu Facultad oficial" />
                              </SelectTrigger>
                              <SelectContent>
                                {officialFaculties.map((fac) => (
                                  <SelectItem key={fac} value={fac}>
                                    {fac}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>

                          <div className="space-y-1.5 min-w-0">
                            <Label htmlFor="pf-program">Programa académico / Posgrado</Label>
                            <Input
                              id="pf-program"
                              value={academicProgram}
                              onChange={(e) => setAcademicProgram(e.target.value)}
                              placeholder="Ej. Ingeniería de Sistemas / Medicina..."
                              className="bg-surface"
                            />
                          </div>

                          <div className="space-y-1.5 min-w-0">
                            <Label htmlFor="pf-group">Grupo de Investigación Minciencias</Label>
                            <Input
                              id="pf-group"
                              value={researchGroup}
                              onChange={(e) => setResearchGroup(e.target.value)}
                              placeholder="Nombre de tu grupo de investigación..."
                              className="bg-surface"
                            />
                          </div>
                        </div>

                        <div className="space-y-2.5 min-w-0">
                          <div>
                            <Label
                              htmlFor="pf-custom-line"
                              className="inline-flex items-center gap-1.5"
                            >
                              <Sparkles className="size-3.5 text-info" aria-hidden="true" />
                              <span>Líneas de investigación en las que te alineas</span>
                            </Label>
                            <p className="text-xs text-fg-muted mt-0.5">
                              Selecciona una o varias líneas institucionales o escribe las líneas
                              específicas de tu grupo de investigación:
                            </p>
                          </div>

                          {researchLines.length > 0 ? (
                            <div className="flex flex-wrap gap-2">
                              {researchLines.map((line) => (
                                <span
                                  key={line}
                                  className="inline-flex items-center gap-1.5 rounded-full border border-info/40 bg-surface px-3 py-1 text-xs font-semibold text-fg"
                                >
                                  <span className="break-words">{line}</span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setResearchLines(researchLines.filter((x) => x !== line))
                                    }
                                    aria-label={`Quitar ${line}`}
                                    className="inline-flex size-4 items-center justify-center rounded-full text-fg-muted hover:bg-surface-muted hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                  >
                                    <X className="size-3" aria-hidden="true" />
                                  </button>
                                </span>
                              ))}
                            </div>
                          ) : null}

                          <div className="flex flex-wrap gap-1.5">
                            {SUGGESTED_RESEARCH_LINES.filter(
                              (s) =>
                                !researchLines.some((r) => r.toLowerCase() === s.toLowerCase()),
                            ).map((suggestion) => (
                              <Button
                                key={suggestion}
                                type="button"
                                variant="outline"
                                size="sm"
                                leftIcon={<Plus className="size-3" aria-hidden="true" />}
                                onClick={() =>
                                  toggleItemInList(researchLines, setResearchLines, suggestion)
                                }
                                className="bg-surface text-xs h-auto py-1.5 whitespace-normal text-left"
                              >
                                {suggestion}
                              </Button>
                            ))}
                          </div>

                          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                            <Input
                              id="pf-custom-line"
                              value={customLineDraft}
                              onChange={(e) => setCustomLineDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  addCustomResearchLine();
                                }
                              }}
                              placeholder="Escribe una línea de investigación específica y pulsa Agregar..."
                              className="flex-1 min-w-0 bg-surface"
                            />
                            <Button
                              type="button"
                              variant="outline"
                              onClick={addCustomResearchLine}
                              leftIcon={<Plus className="size-4" aria-hidden="true" />}
                              className="bg-surface shrink-0"
                            >
                              Agregar línea
                            </Button>
                          </div>
                        </div>
                      </div>
                    ) : null}

                    {/* SEMBLANZA Y NOTIFICACIONES */}
                    <div className="space-y-1.5 min-w-0">
                      <Label htmlFor="pf-bio">Perfil profesional / Semblanza breve</Label>
                      <Textarea
                        id="pf-bio"
                        rows={3}
                        value={bio}
                        onChange={(e) => setBio(e.target.value)}
                        placeholder={
                          isProfessorProfile
                            ? 'Resumen de tu formación, intereses científicos, proyectos activos o experiencia académica...'
                            : 'Resumen de tu experiencia editorial, funciones principales en el Departamento de Publicaciones y apoyo a investigadores...'
                        }
                      />
                    </div>

                    <div className="rounded-xl border border-border bg-bg/60 p-3.5 sm:p-4 flex items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <Bell
                          className="size-4 text-primary shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <Label htmlFor="pf-notify" className="cursor-pointer font-semibold">
                            Recibir notificaciones automáticas por correo
                          </Label>
                          <p className="text-xs text-fg-muted mt-0.5">
                            Alertas de trazabilidad de trámites, aprobaciones, firmas y alertas SLA.
                          </p>
                        </div>
                      </div>
                      <Switch
                        id="pf-notify"
                        checked={notifyEmail}
                        onCheckedChange={setNotifyEmail}
                        aria-label="Recibir notificaciones automáticas"
                      />
                    </div>

                    <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5 pt-2 border-t border-border">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setActiveTab('redes')}
                        rightIcon={<ArrowRight className="size-4" aria-hidden="true" />}
                      >
                        Ir a Redes Académicas
                      </Button>
                      <Button type="submit" variant="primary" loading={savingProfile}>
                        Guardar mi perfil
                      </Button>
                    </div>
                  </form>
                </TabsContent>

                {/* ===============================================================
                 * PESTAÑA 2: IDENTIFICADORES CIENTÍFICOS Y REDES SOCIALES ACADÉMICAS
                 * =============================================================== */}
                <TabsContent value="redes" className="min-w-0">
                  <form onSubmit={handleSaveProfile} className="space-y-5 min-w-0">
                    <div className="rounded-xl border border-border bg-bg/50 p-4 sm:p-5 space-y-4 min-w-0">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 font-display text-sm font-semibold text-fg">
                          <Globe className="size-4 text-info shrink-0" aria-hidden="true" />
                          <span>Identificadores Científicos y Redes Sociales Académicas</span>
                        </div>
                        <p className="text-xs text-fg-muted leading-relaxed">
                          Vincula tus perfiles académicos oficiales. Tu{' '}
                          <strong className="text-fg">Scopus Author ID</strong> y{' '}
                          <strong className="text-fg">ORCID</strong> se sincronizan automáticamente
                          con tu historial en <strong className="text-fg">Mi Panel 360°</strong>.
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 min-w-0">
                        <div className="space-y-1.5 min-w-0">
                          <Label htmlFor="pf-orcid">ORCID iD</Label>
                          <Input
                            id="pf-orcid"
                            value={orcid}
                            onChange={(e) => setOrcid(e.target.value)}
                            placeholder="Ej. 0000-0002-1825-0097"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5 min-w-0">
                          <Label htmlFor="pf-wos">Web of Science ResearcherID</Label>
                          <Input
                            id="pf-wos"
                            value={wosResearcherId}
                            onChange={(e) => setWosResearcherId(e.target.value)}
                            placeholder="Ej. A-1234-2024"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-2 min-w-0 sm:col-span-2 rounded-xl border border-border bg-surface-muted/40 p-3.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <Label htmlFor="pf-scopus">
                              Scopus Author ID(s) — Elsevier (puedes vincular uno o varios perfiles)
                            </Label>
                            {scopusAuthorIds.length > 0 ? (
                              <Badge tone="primary" size="sm" className="tabular-nums">
                                {scopusAuthorIds.length}{' '}
                                {scopusAuthorIds.length === 1 ? 'AU-ID activo' : 'AU-IDs consolidados'}
                              </Badge>
                            ) : null}
                          </div>

                          <p className="text-xs text-fg-muted leading-relaxed">
                            Si tienes publicaciones divididas en más de un perfil de autor en Scopus,
                            agrega aquí todos tus códigos <strong className="text-fg">AU-ID</strong>{' '}
                            (separados por coma o pegando la URL de Scopus).{' '}
                            <strong className="text-fg">Mi Panel 360°</strong> unificará
                            automáticamente los artículos de todos tus IDs sin duplicados.
                          </p>

                          {scopusAuthorIds.length > 0 ? (
                            <div className="flex flex-wrap items-center gap-2 pt-0.5">
                              {scopusAuthorIds.map((auid, idx) => (
                                <div
                                  key={auid}
                                  className={cn(
                                    'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-mono tabular-nums',
                                    idx === 0
                                      ? 'border-primary/40 bg-primary-soft/40 text-fg'
                                      : 'border-border bg-surface text-fg',
                                  )}
                                >
                                  <span className="font-semibold">{auid}</span>
                                  {idx === 0 ? (
                                    <Badge tone="primary" size="sm">
                                      Principal
                                    </Badge>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => promotePrimaryScopusId(auid)}
                                      title="Marcar como AU-ID principal"
                                      className="font-sans text-[11px] font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded px-1"
                                    >
                                      Hacer principal
                                    </button>
                                  )}
                                  <a
                                    href={`https://www.scopus.com/authid/detail.uri?authorId=${encodeURIComponent(auid)}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    title={`Abrir AU-ID ${auid} en Scopus`}
                                    aria-label={`Abrir perfil Scopus ${auid}`}
                                    className="inline-flex items-center text-fg-muted hover:text-primary transition-colors p-0.5"
                                  >
                                    <ExternalLink className="size-3.5" aria-hidden="true" />
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() => removeScopusAuthorId(auid)}
                                    title={`Quitar AU-ID ${auid}`}
                                    aria-label={`Quitar Scopus Author ID ${auid}`}
                                    className="inline-flex items-center text-fg-muted hover:text-danger transition-colors p-0.5 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                  >
                                    <X className="size-3.5" aria-hidden="true" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          ) : null}

                          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-0.5">
                            <Input
                              id="pf-scopus"
                              value={scopusDraft}
                              onChange={(e) => setScopusDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ',') {
                                  e.preventDefault();
                                  addScopusDraftIds();
                                }
                              }}
                              placeholder="Ej. 57192267481, 58900112200 o pega URL https://www.scopus.com/authid/detail.uri?authorId=..."
                              className="font-mono tabular-nums flex-1 bg-surface"
                            />
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              leftIcon={<Plus className="size-3.5" aria-hidden="true" />}
                              onClick={addScopusDraftIds}
                              className="shrink-0 bg-surface"
                            >
                              Agregar AU-ID
                            </Button>
                          </div>

                          {scopusAuthorIds.length > 1 ? (
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-fg-muted">
                              <span>
                                Sugerencia: también puedes solicitarle a Elsevier fusionar tus{' '}
                                {scopusAuthorIds.length} perfiles en uno solo.
                              </span>
                              <a
                                href="https://www.scopus.com/feedback/author/home.uri"
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                              >
                                <span>Abrir Scopus Author Feedback Wizard</span>
                                <ExternalLink className="size-3" aria-hidden="true" />
                              </a>
                            </div>
                          ) : null}
                        </div>

                        <div className="space-y-1.5 min-w-0">
                          <Label htmlFor="pf-cvlac">Enlace CvLAC (Minciencias)</Label>
                          <Input
                            id="pf-cvlac"
                            type="url"
                            value={cvlacUrl}
                            onChange={(e) => setCvlacUrl(e.target.value)}
                            placeholder="https://scienti.minciencias.gov.co/cvlac/..."
                          />
                        </div>

                        <div className="space-y-1.5 min-w-0">
                          <Label htmlFor="pf-scholar">Perfil Google Scholar</Label>
                          <Input
                            id="pf-scholar"
                            type="url"
                            value={googleScholarUrl}
                            onChange={(e) => setGoogleScholarUrl(e.target.value)}
                            placeholder="https://scholar.google.com/citations?user=..."
                          />
                        </div>

                        <div className="space-y-1.5 min-w-0">
                          <Label htmlFor="pf-rg">Perfil ResearchGate</Label>
                          <Input
                            id="pf-rg"
                            type="url"
                            value={researchgateUrl}
                            onChange={(e) => setResearchgateUrl(e.target.value)}
                            placeholder="https://www.researchgate.net/profile/..."
                          />
                        </div>

                        <div className="space-y-1.5 min-w-0">
                          <Label htmlFor="pf-linkedin">LinkedIn Académico / Profesional</Label>
                          <Input
                            id="pf-linkedin"
                            type="url"
                            value={linkedinUrl}
                            onChange={(e) => setLinkedinUrl(e.target.value)}
                            placeholder="https://www.linkedin.com/in/..."
                          />
                        </div>

                        <div className="space-y-1.5 min-w-0">
                          <Label htmlFor="pf-academia">Academia.edu</Label>
                          <Input
                            id="pf-academia"
                            type="url"
                            value={academiaUrl}
                            onChange={(e) => setAcademiaUrl(e.target.value)}
                            placeholder="https://unisimon.academia.edu/..."
                          />
                        </div>

                        <div className="space-y-1.5 min-w-0 sm:col-span-2">
                          <Label htmlFor="pf-other-url">
                            Mendeley / Zenodo / SSRN / Página Personal
                          </Label>
                          <Input
                            id="pf-other-url"
                            type="url"
                            value={otherAcademicUrl}
                            onChange={(e) => setOtherAcademicUrl(e.target.value)}
                            placeholder="https://..."
                          />
                        </div>
                      </div>

                      {scopusAuthorIds.length > 0 || orcid ? (
                        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border/70">
                          {scopusAuthorIds.map((auid, idx) => (
                            <Button
                              key={auid}
                              asChild
                              variant="outline"
                              size="sm"
                              rightIcon={<ExternalLink className="size-3.5" aria-hidden="true" />}
                            >
                              <a
                                href={`https://www.scopus.com/authid/detail.uri?authorId=${encodeURIComponent(auid)}`}
                                target="_blank"
                                rel="noreferrer"
                              >
                                {scopusAuthorIds.length === 1
                                  ? `Abrir mi perfil en Scopus (${auid})`
                                  : `Perfil Scopus #${idx + 1} (${auid})`}
                              </a>
                            </Button>
                          ))}

                          {orcid ? (
                            <Button
                              asChild
                              variant="outline"
                              size="sm"
                              rightIcon={<ExternalLink className="size-3.5" aria-hidden="true" />}
                            >
                              <a
                                href={
                                  orcid.startsWith('http')
                                    ? orcid
                                    : `https://orcid.org/${encodeURIComponent(orcid)}`
                                }
                                target="_blank"
                                rel="noreferrer"
                              >
                                Abrir mi registro ORCID
                              </a>
                            </Button>
                          ) : null}
                        </div>
                      ) : null}
                    </div>

                    <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5 pt-2 border-t border-border">
                      <MetrikNativeShareButton
                        title={`${fullName || 'Firma Académica'} — Universidad Simón Bolívar`}
                        text={shareSignatureText}
                        label="Compartir identificadores"
                      />
                      <Button type="submit" variant="primary" loading={savingProfile}>
                        Guardar redes e identificadores
                      </Button>
                    </div>
                  </form>
                </TabsContent>

                {/* ===============================================================
                 * PESTAÑA 3: SEGURIDAD, CONTRASEÑA Y ACCESOS POR ROL
                 * =============================================================== */}
                <TabsContent value="seguridad" className="space-y-6 min-w-0">
                  <form
                    onSubmit={handlePasswordUpdate}
                    className="rounded-xl border border-border bg-bg/50 p-4 sm:p-5 space-y-4 min-w-0"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 font-display text-sm font-semibold text-fg">
                        <KeyRound className="size-4 text-primary shrink-0" aria-hidden="true" />
                        <span>Actualizar mi contraseña de acceso</span>
                      </div>
                      <p className="text-xs text-fg-muted leading-relaxed">
                        Si ingresaste por primera vez con tu número de cédula, te recomendamos
                        definir una clave personal segura.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 min-w-0">
                      <div className="space-y-1.5 min-w-0">
                        <Label htmlFor="pf-new-password" required>
                          Nueva contraseña
                        </Label>
                        <Input
                          id="pf-new-password"
                          type="password"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="Mínimo 6 caracteres"
                          required
                        />
                      </div>

                      <div className="space-y-1.5 min-w-0">
                        <Label htmlFor="pf-confirm-password" required>
                          Confirmar nueva contraseña
                        </Label>
                        <Input
                          id="pf-confirm-password"
                          type="password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Repite la contraseña"
                          required
                        />
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <Button type="submit" variant="primary" loading={savingPwd}>
                        Actualizar contraseña
                      </Button>
                    </div>
                  </form>

                  {/* APARIENCIA DE LA INTERFAZ: TEMA CLARO (PREDETERMINADO) U OSCURO */}
                  <div className="rounded-xl border border-border bg-surface p-4 sm:p-5 space-y-3.5 min-w-0">
                    <div className="flex flex-wrap items-start justify-between gap-2 min-w-0">
                      <div className="space-y-1 min-w-0">
                        <div className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                          APARIENCIA PERSONALIZABLE
                        </div>
                        <div className="flex items-center gap-2 font-display text-base font-semibold text-fg min-w-0">
                          {isDark ? (
                            <Moon className="size-4 text-primary shrink-0" aria-hidden="true" />
                          ) : (
                            <Sun className="size-4 text-primary shrink-0" aria-hidden="true" />
                          )}
                          <span className="break-words">Tema visual de la plataforma</span>
                        </div>
                      </div>
                      <Badge tone={isDark ? 'info' : 'primary'} size="sm" dot className="shrink-0">
                        {isDark ? 'Tema oscuro activo' : 'Tema claro activo (Predeterminado)'}
                      </Badge>
                    </div>

                    <p className="text-xs sm:text-sm text-fg-muted leading-relaxed">
                      Por defecto SIGED inicia siempre en <strong className="font-semibold text-fg">Tema claro</strong> para todos los usuarios. Puedes alternar en cualquier momento entre vista clara u oscura desde aquí o con el icono superior de luna/sol.
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => setTheme('light')}
                        aria-pressed={theme === 'light'}
                        className={cn(
                          'flex items-center justify-between gap-3 rounded-xl border p-3.5 text-left transition-colors duration-fast min-w-0',
                          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          theme === 'light'
                            ? 'border-primary bg-primary-soft/40 text-fg'
                            : 'border-border bg-bg/60 text-fg-muted hover:border-border-strong hover:text-fg',
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="size-9 rounded-lg border border-border bg-surface flex items-center justify-center shrink-0">
                            <Sun className="size-4 text-primary" aria-hidden="true" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs sm:text-sm font-semibold text-fg truncate">
                              Tema Claro
                            </div>
                            <div className="text-[11px] text-fg-muted truncate">
                              Predeterminado institucional
                            </div>
                          </div>
                        </div>
                        {theme === 'light' ? (
                          <Check className="size-4 text-primary shrink-0" aria-hidden="true" />
                        ) : null}
                      </button>

                      <button
                        type="button"
                        onClick={() => setTheme('dark')}
                        aria-pressed={theme === 'dark'}
                        className={cn(
                          'flex items-center justify-between gap-3 rounded-xl border p-3.5 text-left transition-colors duration-fast min-w-0',
                          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          theme === 'dark'
                            ? 'border-primary bg-primary-soft/40 text-fg'
                            : 'border-border bg-bg/60 text-fg-muted hover:border-border-strong hover:text-fg',
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="size-9 rounded-lg border border-border bg-surface flex items-center justify-center shrink-0">
                            <Moon className="size-4 text-primary" aria-hidden="true" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs sm:text-sm font-semibold text-fg truncate">
                              Tema Oscuro
                            </div>
                            <div className="text-[11px] text-fg-muted truncate">
                              Descanso visual nocturno
                            </div>
                          </div>
                        </div>
                        {theme === 'dark' ? (
                          <Check className="size-4 text-primary shrink-0" aria-hidden="true" />
                        ) : null}
                      </button>
                    </div>
                  </div>

                  {/* SELECTOR INTERACTIVO: MIS ATAJOS RÁPIDOS EN CELULAR */}
                  <div className="rounded-xl border border-border bg-surface p-4 sm:p-5 space-y-4 min-w-0">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-start justify-between gap-2 min-w-0">
                        <div className="space-y-1 min-w-0">
                          <div className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                            NAVEGACIÓN MÓVIL PERSONALIZADA
                          </div>
                          <div className="flex items-center gap-2 font-display text-base font-semibold text-fg min-w-0">
                            <Smartphone
                              className="size-4 text-primary shrink-0"
                              aria-hidden="true"
                            />
                            <span className="break-words">Mis atajos rápidos en celular</span>
                          </div>
                        </div>

                        {hasCustomDock ? (
                          <Badge tone="primary" size="sm" dot className="tabular-nums shrink-0">
                            Personalizados ({activeSelectedDockKeys.length}/
                            {MAX_MOBILE_DOCK_ITEMS})
                          </Badge>
                        ) : (
                          <Badge tone="neutral" size="sm" className="shrink-0">
                            Predeterminados del cargo
                          </Badge>
                        )}
                      </div>

                      <p className="text-xs sm:text-sm text-fg-muted leading-relaxed">
                        Elige hasta 4 accesos directos que aparecerán fijos en la barra inferior
                        cuando abras SIGED desde tu teléfono (junto al botón Menú). El orden en que
                        los selecciones será el orden de izquierda a derecha.
                      </p>
                    </div>

                    {/* Vista previa del orden actual en barra móvil */}
                    <div className="rounded-lg border border-border bg-bg/60 p-3 space-y-2.5 min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                        <span className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                          Vista previa del orden actual en barra móvil
                        </span>
                        <span className="font-mono text-[11px] text-fg-muted tabular-nums">
                          {selectedDockOptions.length} de {MAX_MOBILE_DOCK_ITEMS} atajos + Menú
                        </span>
                      </div>

                      <div
                        role="list"
                        aria-label="Orden actual de atajos en la barra móvil"
                        className="flex items-stretch gap-2 overflow-x-auto pb-1 snap-x snap-mandatory min-w-0"
                      >
                        {selectedDockOptions.map((opt, idx) => (
                          <div
                            key={opt.key}
                            role="listitem"
                            className="w-36 sm:w-40 xl:w-auto xl:flex-1 xl:min-w-0 shrink-0 snap-start rounded-lg border border-border bg-surface p-2.5 flex flex-col justify-between gap-2 shadow-xs"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="font-mono text-xs font-semibold text-primary tabular-nums shrink-0">
                                  {idx + 1}.
                                </span>
                                <span
                                  className="text-xs font-semibold text-fg truncate"
                                  title={opt.longLabel}
                                >
                                  {opt.label}
                                </span>
                              </div>
                              <p
                                className="text-[11px] text-fg-muted truncate"
                                title={opt.longLabel}
                              >
                                {opt.longLabel}
                              </p>
                            </div>

                            <div className="flex items-center justify-between gap-1 pt-1 border-t border-border/70">
                              <div className="inline-flex items-center gap-1">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  disabled={idx === 0 || savingDock}
                                  onClick={() => handleMoveDockKey(idx, -1)}
                                  aria-label={`Mover ${opt.label} a la izquierda`}
                                  className="size-7"
                                >
                                  <ArrowLeft className="size-3.5" aria-hidden="true" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  disabled={idx === selectedDockOptions.length - 1 || savingDock}
                                  onClick={() => handleMoveDockKey(idx, 1)}
                                  aria-label={`Mover ${opt.label} a la derecha`}
                                  className="size-7"
                                >
                                  <ArrowRight className="size-3.5" aria-hidden="true" />
                                </Button>
                              </div>

                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                disabled={selectedDockOptions.length <= 1 || savingDock}
                                onClick={() => handleRemoveDockKey(opt.key)}
                                aria-label={`Quitar ${opt.label} de mis atajos`}
                                className="size-7 text-fg-muted hover:text-danger"
                              >
                                <X className="size-3.5" aria-hidden="true" />
                              </Button>
                            </div>
                          </div>
                        ))}

                        <div
                          role="listitem"
                          className="w-28 sm:w-32 xl:w-28 shrink-0 snap-start rounded-lg border border-dashed border-border-strong bg-surface-muted/70 p-2.5 flex flex-col justify-between gap-2"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <Menu
                                className="size-3.5 text-fg-muted shrink-0"
                                aria-hidden="true"
                              />
                              <span className="text-xs font-semibold text-fg truncate">Menú</span>
                            </div>
                            <p className="text-[11px] text-fg-muted truncate">Todo SIGED</p>
                          </div>
                          <div className="pt-1 border-t border-border/70">
                            <span className="font-mono text-[10px] uppercase tracking-wider text-fg-subtle">
                              Botón fijo
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Selector táctil de módulos permitidos para el perfil */}
                    <div className="space-y-2 min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                        <span className="text-xs font-semibold text-fg">
                          Módulos disponibles para tu perfil (
                          <span className="font-mono tabular-nums">
                            {allowedDockOptions.length}
                          </span>
                          )
                        </span>
                        <span className="text-xs text-fg-muted tabular-nums">
                          Seleccionados: {activeSelectedDockKeys.length}/{MAX_MOBILE_DOCK_ITEMS}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-2 min-w-0">
                        {allowedDockOptions.map((opt) => {
                          const selectedIdx = activeSelectedDockKeys.indexOf(opt.key);
                          const isSelected = selectedIdx !== -1;
                          return (
                            <Button
                              key={opt.key}
                              type="button"
                              size="sm"
                              variant={isSelected ? 'secondary' : 'outline'}
                              aria-pressed={isSelected}
                              disabled={savingDock}
                              leftIcon={
                                isSelected ? (
                                  <Check className="size-3.5" aria-hidden="true" />
                                ) : (
                                  <Plus className="size-3.5" aria-hidden="true" />
                                )
                              }
                              onClick={() => handleToggleDockKey(opt.key)}
                              className={cn(
                                'h-auto py-1.5 whitespace-normal text-left',
                                isSelected
                                  ? 'border-primary bg-primary-soft text-teal-800 hover:bg-primary-soft/80'
                                  : 'bg-surface',
                              )}
                            >
                              <span>{opt.longLabel}</span>
                              {isSelected ? (
                                <span className="ml-1 font-mono text-[11px] font-semibold tabular-nums">
                                  #{selectedIdx + 1}
                                </span>
                              ) : null}
                            </Button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Pie de acciones */}
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 pt-2 border-t border-border min-w-0">
                      <div className="min-w-0">
                        {hasUnsavedDockChanges ? (
                          <span className="text-xs font-medium text-primary">
                            Tienes cambios pendientes por guardar en tu barra móvil.
                          </span>
                        ) : (
                          <span className="text-xs text-fg-muted">
                            Tus atajos quedan sincronizados en cualquier teléfono donde inicies
                            sesión.
                          </span>
                        )}
                      </div>

                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          leftIcon={<RotateCcw className="size-3.5" aria-hidden="true" />}
                          onClick={() => void handleResetDefaultDock()}
                          loading={savingDock}
                        >
                          Restaurar predeterminados de mi cargo
                        </Button>
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          onClick={() => void handleSaveCustomDock()}
                          loading={savingDock}
                        >
                          Guardar mis atajos
                        </Button>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-border bg-bg/50 p-4 sm:p-5 space-y-3 min-w-0">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 font-display text-sm font-semibold text-fg">
                        <ShieldCheck className="size-4 text-primary shrink-0" aria-hidden="true" />
                        <span>
                          Módulos habilitados para tu rol institucional (
                          <span className="font-mono tabular-nums">{enabledModules.length}</span>)
                        </span>
                      </div>
                      <p className="text-xs text-fg-muted leading-relaxed">
                        Estos permisos son administrados automáticamente según tu perfil en el
                        Departamento de Publicaciones.
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {enabledModules.map(([modKey, lvl]) => (
                        <Badge
                          key={modKey}
                          tone={lvl === 'full' ? 'success' : 'info'}
                          size="md"
                          dot
                        >
                          {MODULE_FRIENDLY_NAMES[modKey] || modKey} ·{' '}
                          {lvl === 'full' ? 'Gestión' : 'Consulta'}
                        </Badge>
                      ))}
                    </div>
                  </div>

                  {/* CONSTANCIA DE HABEAS DATA Y COMPROMISO DE CONFIDENCIALIDAD (LEY 1581 DE 2012) */}
                  <div className="rounded-xl border border-border bg-surface p-4 sm:p-5 space-y-3 min-w-0">
                    <div className="flex flex-wrap items-start justify-between gap-2 min-w-0">
                      <div className="space-y-1 min-w-0">
                        <div className="font-mono text-[11px] uppercase tracking-widest text-fg-subtle">
                          LEY 1581 DE 2012 · DECRETO 1074 DE 2015
                        </div>
                        <div className="flex items-center gap-2 font-display text-sm font-semibold text-fg">
                          <ShieldCheck className="size-4 text-primary shrink-0" aria-hidden="true" />
                          <span>
                            Protección de Datos Personales y Compromiso de Confidencialidad
                          </span>
                        </div>
                      </div>

                      {profile?.privacy_policy_version === CURRENT_PRIVACY_POLICY_VERSION ? (
                        <Badge tone="success" size="sm" dot className="tabular-nums">
                          Aceptada · v{CURRENT_PRIVACY_POLICY_VERSION}
                        </Badge>
                      ) : (
                        <Badge tone="warning" size="sm" dot className="tabular-nums">
                          Pendiente · v{CURRENT_PRIVACY_POLICY_VERSION}
                        </Badge>
                      )}
                    </div>

                    <p className="text-xs text-fg-muted leading-relaxed">
                      Alcance aplicable a tu cargo:{' '}
                      <strong className="font-semibold text-fg">
                        {
                          getPrivacyPolicyDocument(
                            resolvePrivacyConsentScope(profile?.role)
                          ).audienceLabel
                        }
                      </strong>
                      .
                      {profile?.privacy_accepted_at ? (
                        <>
                          {' '}
                          Constancia electrónica registrada el{' '}
                          <span className="font-mono tabular-nums text-fg">
                            {new Date(profile.privacy_accepted_at).toLocaleString('es-CO', {
                              dateStyle: 'medium',
                              timeStyle: 'short',
                            })}
                          </span>
                          .
                        </>
                      ) : null}{' '}
                      Consultas o derechos de Habeas Data ante la Oficina Jurídica en{' '}
                      <a
                        href={`mailto:${UNISIMON_HABEAS_DATA_EMAIL}`}
                        className="font-medium text-info hover:underline"
                      >
                        {UNISIMON_HABEAS_DATA_EMAIL}
                      </a>
                      .
                    </p>

                    {isPrivacyAdminRole(profile?.role) ? (
                      <div className="pt-2 border-t border-border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <span className="text-xs text-fg-muted">
                          Modo piloto activo únicamente en tu perfil para revisión de textos jurídicos.
                        </span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          loading={resettingPrivacyPilot}
                          leftIcon={<RotateCcw className="size-3.5" aria-hidden="true" />}
                          onClick={() => void handleReopenPrivacyPilotModal()}
                        >
                          Volver a ver ventana Habeas Data
                        </Button>
                      </div>
                    ) : null}
                  </div>
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>
        </div>
      )}
    </MetrikPageShell>
  );
}
