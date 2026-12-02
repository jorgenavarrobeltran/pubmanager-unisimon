'use client';

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import Link from 'next/link';
import {
  Camera,
  CheckCircle2,
  KeyRound,
  Mail,
  Phone,
  ShieldCheck,
  Trash2,
  UploadCloud,
  User,
  UserCheck,
  Globe,
  Building2,
  BookOpen,
  Bell,
  ExternalLink,
  RefreshCw,
  Plus,
  X,
  Briefcase,
  Sparkles,
  MapPin,
  Clock,
} from 'lucide-react';
import { useAuth, ACCESS_MATRIX } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import { invalidateInstantClientCache } from '@/lib/clientFastCache';

const ROLE_LABELS: Record<string, string> = {
  admin: 'Administrador — Jefatura de Publicaciones',
  director: 'Vista Ejecutiva — Vicerrectoría / Dirección',
  decano_facultad: 'Decanatura / Dirección de Facultad',
  coord_proyectos: 'Coordinación de Proyectos (APC y Traducciones)',
  gestor_firmas: 'Gestión de Firmas y Autorizaciones',
  editor_libros: 'Gestora Editorial (Libros, Certificados y Revista)',
  editor_revista: 'Coeditor(a) de Revista Científica y Gestor(a) de Facultad',
  admin_ojs: 'Administradora OJS Transversal (5 Revistas)',
  editor_jefe: 'Editor(a) en Jefe de Revista Científica',
  coord_libros: 'Coordinación de Libros',
  mentor: 'Mentor(a) Investigativo(a)',
  asistente: 'Líder de Similitud Compilatio y Divulgación',
  apoyo_metrik: 'Gestor Metri-K — Analítica e Informes',
  apoyo_biblioteca: 'Equipo Biblioteca — Libros, Bonga y Revistas',
  apoyo_aliado: 'Equipo Institucional Aliado',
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

      ctx.fillStyle = '#FFFFFF';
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
        0.88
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
  const { user, profile, refreshProfile } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [activeTab, setActiveTab] = useState<'datos' | 'redes' | 'seguridad'>('datos');
  const [loadingData, setLoadingData] = useState(true);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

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
  const [scopusAuthorId, setScopusAuthorId] = useState('');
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

  const loadFullProfile = useCallback(async () => {
    setLoadingData(true);
    try {
      const res = await fetch('/api/profile', { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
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
        setEditorialSpecialties(Array.isArray(p.editorialSpecialties) ? p.editorialSpecialties : []);
        setCanonicalFaculty(p.canonicalFaculty || '');
        setAcademicProgram(p.academicProgram || '');
        setResearchGroup(p.researchGroup || '');
        setResearchLines(Array.isArray(p.researchLines) ? p.researchLines : []);
        setOrcid(p.orcid || '');
        setScopusAuthorId(p.scopusAuthorId || '');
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
      }
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (user) {
      loadFullProfile();
    }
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
      checks.push(Boolean(orcid.trim() || scopusAuthorId.trim() || googleScholarUrl.trim() || cvlacUrl.trim()));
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
    scopusAuthorId,
    googleScholarUrl,
    cvlacUrl,
    isStaffProfile,
    jobTitle,
    editorialSpecialties,
    administrativeUnit,
  ]);

  const toggleItemInList = (list: string[], setList: (v: string[]) => void, item: string) => {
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
      setFeedbackMsg({ type: 'err', text: 'Por favor selecciona una imagen (JPG, PNG o WEBP).' });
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
      const json = await res.json();
      if (!res.ok) {
        setFeedbackMsg({ type: 'err', text: json.error || 'No fue posible subir la fotografía.' });
        return;
      }

      setAvatarUrl(json.avatarUrl);
      invalidateInstantClientCache('team-360:');
      await refreshProfile();
      setFeedbackMsg({
        type: 'ok',
        text: 'Tu foto de perfil quedó actualizada en toda la plataforma.',
      });
    } catch {
      setFeedbackMsg({ type: 'err', text: 'Error de red al subir la fotografía.' });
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
        setFeedbackMsg({ type: 'ok', text: 'Foto de perfil eliminada. Se restauraron tus iniciales.' });
      }
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedbackMsg(null);
    if (!fullName.trim()) {
      setFeedbackMsg({ type: 'err', text: 'El nombre completo no puede estar vacío.' });
      return;
    }
    if (isProfessorProfile && !canonicalFaculty) {
      setFeedbackMsg({ type: 'err', text: 'Por favor selecciona la Facultad o Departamento al que perteneces.' });
      return;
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
          administrativeUnit: adheredToPublications ? 'Departamento de Publicaciones' : administrativeUnit,
          editorialSpecialties,
          canonicalFaculty,
          academicProgram,
          researchGroup,
          researchLines,
          orcid,
          scopusAuthorId,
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
      const json = await res.json();
      if (!res.ok) {
        setFeedbackMsg({ type: 'err', text: json.error || 'No se pudieron guardar los cambios.' });
        return;
      }

      invalidateInstantClientCache('team-360:');
      invalidateInstantClientCache('docentes-360');
      await refreshProfile();
      setFeedbackMsg({
        type: 'ok',
        text: 'Tu perfil institucional, datos de contacto y redes académicas se guardaron correctamente.',
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedbackMsg(null);
    if (newPassword.length < 6) {
      setFeedbackMsg({ type: 'err', text: 'La nueva contraseña debe tener mínimo 6 caracteres.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setFeedbackMsg({ type: 'err', text: 'Las contraseñas ingresadas no coinciden.' });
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
        return;
      }
      setNewPassword('');
      setConfirmPassword('');
      setFeedbackMsg({ type: 'ok', text: 'Tu contraseña se actualizó exitosamente.' });
    } finally {
      setSavingPwd(false);
    }
  };

  const initials = (fullName || profile?.full_name || email || 'US')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  const roleMatrix = profile?.role ? ACCESS_MATRIX[profile.role] || {} : {};
  const enabledModules = Object.entries(roleMatrix).filter(([, lvl]) => lvl === 'full' || lvl === 'read');

  return (
    <div className="page-container">
      {/* Banner Institucional */}
      <div
        style={{
          background: 'linear-gradient(135deg, #04391B 0%, #09843B 52%, #0E7490 100%)',
          borderRadius: '20px',
          padding: '26px 30px',
          color: 'white',
          marginBottom: '22px',
          boxShadow: '0 14px 32px -10px rgba(6, 78, 36, 0.35)',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '18px',
        }}
      >
        <div>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '7px',
              background: 'rgba(255,255,255,0.16)',
              padding: '4px 12px',
              borderRadius: '999px',
              fontSize: '11.5px',
              fontWeight: 700,
              letterSpacing: '0.4px',
              marginBottom: '8px',
              border: '1px solid rgba(255,255,255,0.24)',
            }}
          >
            <User size={13} /> MI PERFIL INSTITUCIONAL · UNIVERSIDAD SIMÓN BOLÍVAR
          </div>
          <h1 style={{ margin: '0 0 6px', fontSize: '26px', fontWeight: 800 }}>
            {isProfessorProfile
              ? 'Mi Perfil Docente: Foto, Facultad, Líneas y Redes Académicas'
              : 'Mi Perfil Institucional: Foto, Contacto y Adscripción Editorial'}
          </h1>
          <p style={{ margin: 0, fontSize: '13.5px', color: 'rgba(255,255,255,0.9)' }}>
            {isProfessorProfile
              ? 'Actualiza tu fotografía, confirma tu facultad, registra tus líneas de investigación y conecta tus redes científicas.'
              : 'Personaliza tu fotografía, teléfono de contacto, adscripción al Departamento de Publicaciones y redes profesionales.'}
          </p>
        </div>

        <Link
          href="/mi-panel"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '7px',
            padding: '10px 16px',
            borderRadius: '11px',
            background: 'white',
            color: '#065F46',
            fontWeight: 800,
            fontSize: '13px',
            textDecoration: 'none',
            boxShadow: '0 4px 14px rgba(0,0,0,0.12)',
          }}
        >
          <UserCheck size={15} /> Volver a Mi Panel 360°
        </Link>
      </div>

      {feedbackMsg && (
        <div
          style={{
            marginBottom: '18px',
            padding: '12px 16px',
            borderRadius: '12px',
            display: 'flex',
            alignItems: 'center',
            gap: '9px',
            fontSize: '13px',
            fontWeight: 700,
            background: feedbackMsg.type === 'ok' ? '#ECFDF5' : '#FEF2F2',
            border: `1px solid ${feedbackMsg.type === 'ok' ? '#6EE7B7' : '#FECACA'}`,
            color: feedbackMsg.type === 'ok' ? '#065F46' : '#B91C1C',
          }}
        >
          <CheckCircle2 size={17} />
          <span>{feedbackMsg.text}</span>
        </div>
      )}

      {loadingData ? (
        <div className="card" style={{ padding: '48px', textAlign: 'center', color: '#64748B' }}>
          <RefreshCw size={26} color="#09843B" style={{ margin: '0 auto 10px' }} />
          Cargando tu información institucional...
        </div>
      ) : (
        <>
          <style>{`
            .perfil-layout-grid {
              display: grid;
              grid-template-columns: 330px minmax(0, 1fr);
              gap: 22px;
              align-items: start;
            }
            @media (max-width: 900px) {
              .perfil-layout-grid {
                grid-template-columns: 1fr;
              }
            }
          `}</style>
          <div className="perfil-layout-grid">
          {/* COLUMNA IZQUIERDA: CREDENCIAL INSTITUCIONAL, FOTO Y COMPLETITUD */}
          <div className="card" style={{ padding: '24px', borderTop: '4px solid #09843B' }}>
            <div style={{ textAlign: 'center' }}>
              <div
                style={{
                  position: 'relative',
                  width: '124px',
                  height: '124px',
                  margin: '0 auto 14px',
                }}
              >
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt={fullName || 'Foto de perfil'}
                    style={{
                      width: '124px',
                      height: '124px',
                      borderRadius: '28px',
                      objectFit: 'cover',
                      border: '3px solid #09843B',
                      boxShadow: '0 10px 25px rgba(9, 132, 59, 0.22)',
                    }}
                  />
                ) : (
                  <div
                    style={{
                      width: '124px',
                      height: '124px',
                      borderRadius: '28px',
                      background: 'linear-gradient(135deg, #04391B 0%, #09843B 65%, #0E7490 100%)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: 'white',
                      fontSize: '38px',
                      fontWeight: 900,
                      boxShadow: '0 10px 25px rgba(9, 132, 59, 0.2)',
                    }}
                  >
                    {initials || 'US'}
                  </div>
                )}

                <button
                  type="button"
                  disabled={uploadingPhoto}
                  onClick={() => fileInputRef.current?.click()}
                  aria-label="Cambiar foto de perfil"
                  style={{
                    position: 'absolute',
                    right: '-4px',
                    bottom: '-4px',
                    width: '38px',
                    height: '38px',
                    borderRadius: '12px',
                    border: '2px solid white',
                    background: '#09843B',
                    color: 'white',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    boxShadow: '0 6px 14px rgba(15, 23, 42, 0.25)',
                  }}
                >
                  <Camera size={17} />
                </button>
              </div>

              <h2 style={{ margin: '0 0 4px', fontSize: '18.5px', fontWeight: 800, color: '#0F172A' }}>
                {fullName || 'Usuario Institucional'}
              </h2>
              {jobTitle && (
                <div style={{ fontSize: '12.5px', color: '#475569', fontWeight: 600, marginBottom: '8px' }}>
                  {jobTitle}
                </div>
              )}
              <div
                style={{
                  display: 'inline-block',
                  padding: '3px 11px',
                  borderRadius: '999px',
                  background: '#ECFDF5',
                  color: '#065F46',
                  fontSize: '11px',
                  fontWeight: 800,
                  marginBottom: '12px',
                }}
              >
                {profile?.role ? ROLE_LABELS[profile.role] || profile.role : 'Perfil Activo'}
              </div>

              {/* Barra de Completitud del Perfil */}
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: '11px',
                  background: '#F8FAFC',
                  border: '1px solid #E2E8F0',
                  marginBottom: '12px',
                  textAlign: 'left',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11.5px', fontWeight: 800, marginBottom: '5px' }}>
                  <span style={{ color: '#334155' }}>Completitud de tu perfil</span>
                  <span style={{ color: completionPct >= 85 ? '#09843B' : '#2563EB' }}>{completionPct}%</span>
                </div>
                <div style={{ height: '6px', background: '#E2E8F0', borderRadius: '999px', overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${completionPct}%`,
                      height: '100%',
                      background: completionPct >= 85 ? '#09843B' : '#2563EB',
                      transition: 'width 0.25s ease',
                    }}
                  />
                </div>
              </div>

              {/* Zona Drag & Drop para subir foto */}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleUploadAvatar(f);
                  e.target.value = '';
                }}
              />

              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) handleUploadAvatar(f);
                }}
                style={{
                  padding: '13px 12px',
                  borderRadius: '13px',
                  border: `1.5px dashed ${dragActive ? '#09843B' : '#CBD5E1'}`,
                  background: dragActive ? '#ECFDF5' : '#F8FAFC',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  marginBottom: '8px',
                }}
              >
                <UploadCloud size={19} color="#09843B" style={{ margin: '0 auto 4px' }} />
                <div style={{ fontSize: '12px', fontWeight: 800, color: '#0F172A' }}>
                  {uploadingPhoto ? 'Subiendo y optimizando foto...' : 'Haz clic o arrastra tu foto aquí'}
                </div>
                <div style={{ fontSize: '10.5px', color: '#64748B', marginTop: '2px' }}>
                  JPG, PNG o WEBP · Ajuste cuadrado automático
                </div>
              </div>

              {avatarUrl && (
                <button
                  type="button"
                  disabled={uploadingPhoto}
                  onClick={handleRemoveAvatar}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    border: 'none',
                    background: 'transparent',
                    color: '#DC2626',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                    padding: '4px 8px',
                  }}
                >
                  <Trash2 size={13} /> Quitar foto actual
                </button>
              )}
            </div>

            {/* Ficha resumen institucional en vivo */}
            <div
              style={{
                marginTop: '16px',
                paddingTop: '15px',
                borderTop: '1px solid #E2E8F0',
                display: 'flex',
                flexDirection: 'column',
                gap: '9px',
                fontSize: '12px',
              }}
            >
              {isStaffProfile && (
                <div
                  style={{
                    padding: '7px 10px',
                    borderRadius: '9px',
                    background: adheredToPublications ? '#ECFDF5' : '#EFF6FF',
                    border: `1px solid ${adheredToPublications ? '#A7F3D0' : '#BFDBFE'}`,
                    color: adheredToPublications ? '#065F46' : '#1E40AF',
                    fontWeight: 800,
                    fontSize: '11.5px',
                  }}
                >
                  {adheredToPublications
                    ? '✓ Adscrito(a) al Departamento de Publicaciones'
                    : `Unidad: ${administrativeUnit || 'Dependencia Aliada'}`}
                </div>
              )}

              {!email.endsWith('@docentes.unisimon.local') && email && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#334155' }}>
                  <Mail size={14} color="#09843B" />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{email}</span>
                </div>
              )}
              {phone && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#334155' }}>
                  <Phone size={14} color="#09843B" />
                  <span>
                    <strong>{phone}</strong>
                    {officeExtension ? ` · Ext. ${officeExtension}` : ''}
                  </span>
                </div>
              )}
              {docId && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#334155' }}>
                  <ShieldCheck size={14} color="#0284C7" />
                  <span>
                    Documento: <strong>{docId}</strong>
                  </span>
                </div>
              )}
              {campus && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#334155' }}>
                  <MapPin size={14} color="#EA580C" />
                  <span>
                    Sede: <strong>{campus}</strong>
                  </span>
                </div>
              )}
              {canonicalFaculty && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#334155' }}>
                  <Building2 size={14} color="#7C3AED" />
                  <span>
                    Facultad: <strong>{canonicalFaculty}</strong>
                  </span>
                </div>
              )}
              {journalName && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#334155' }}>
                  <BookOpen size={14} color="#09843B" />
                  <span>
                    Revista OJS: <strong>{journalName}</strong>
                  </span>
                </div>
              )}
              {researchGroup && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#334155' }}>
                  <Globe size={14} color="#D97706" />
                  <span>
                    Grupo: <strong>{researchGroup}</strong>
                    {mincienciasCategory ? ` (${mincienciasCategory})` : ''}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* COLUMNA DERECHA: FORMULARIO ESTRUCTURADO POR PESTAÑAS */}
          <div className="card" style={{ padding: '24px' }}>
            <div
              style={{
                display: 'flex',
                gap: '8px',
                borderBottom: '1px solid #E2E8F0',
                paddingBottom: '12px',
                marginBottom: '20px',
                flexWrap: 'wrap',
              }}
            >
              <button
                type="button"
                onClick={() => setActiveTab('datos')}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '7px',
                  padding: '8px 14px',
                  borderRadius: '10px',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '12.5px',
                  fontWeight: 800,
                  background: activeTab === 'datos' ? '#09843B' : '#F1F5F9',
                  color: activeTab === 'datos' ? 'white' : '#475569',
                }}
              >
                <User size={15} />
                {isProfessorProfile
                  ? '1. Contacto, Facultad y Líneas de Investigación'
                  : '1. Contacto y Vinculación Administrativa'}
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('redes')}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '7px',
                  padding: '8px 14px',
                  borderRadius: '10px',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '12.5px',
                  fontWeight: 800,
                  background: activeTab === 'redes' ? '#0284C7' : '#F1F5F9',
                  color: activeTab === 'redes' ? 'white' : '#475569',
                }}
              >
                <Globe size={15} /> 2. Redes Sociales Académicas e IDs
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('seguridad')}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '7px',
                  padding: '8px 14px',
                  borderRadius: '10px',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '12.5px',
                  fontWeight: 800,
                  background: activeTab === 'seguridad' ? '#0F172A' : '#F1F5F9',
                  color: activeTab === 'seguridad' ? 'white' : '#475569',
                }}
              >
                <KeyRound size={15} /> 3. Contraseña y Accesos
              </button>
            </div>

            {activeTab === 'datos' && (
              <form onSubmit={handleSaveProfile} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
                {/* SECCIÓN A: DATOS BÁSICOS Y TELÉFONO DE CONTACTO */}
                <div
                  style={{
                    padding: '16px 18px',
                    borderRadius: '14px',
                    background: '#F8FAFC',
                    border: '1px solid #E2E8F0',
                  }}
                >
                  <div style={{ fontSize: '13px', fontWeight: 800, color: '#0F172A', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '7px' }}>
                    <Phone size={15} color="#09843B" /> Información Personal, Sede y Teléfono de Contacto
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '13px' }}>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Nombre completo visible *</label>
                      <input
                        type="text"
                        className="form-input"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        required
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Cargo o título profesional</label>
                      <input
                        type="text"
                        className="form-input"
                        value={jobTitle}
                        onChange={(e) => setJobTitle(e.target.value)}
                        placeholder={
                          isProfessorProfile
                            ? 'Ej. Profesor Investigador Senior / Doctor en...'
                            : 'Ej. Coeditor(a) Revista Científica / Gestor(a) Editorial'
                        }
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Teléfono celular / WhatsApp *</label>
                      <input
                        type="tel"
                        className="form-input"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="Ej. +57 300 123 4567"
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Sede institucional</label>
                      <select
                        className="form-input"
                        value={campus}
                        onChange={(e) => setCampus(e.target.value)}
                      >
                        <option value="Barranquilla">Sede Barranquilla</option>
                        <option value="Cúcuta">Sede Cúcuta</option>
                      </select>
                    </div>

                    {isStaffProfile && (
                      <>
                        <div className="form-group" style={{ marginBottom: 0 }}>
                          <label className="form-label">Extensión telefónica / Ubicación oficina</label>
                          <input
                            type="text"
                            className="form-input"
                            value={officeExtension}
                            onChange={(e) => setOfficeExtension(e.target.value)}
                            placeholder="Ej. Ext. 5412 · Sede 3 Publicaciones"
                          />
                        </div>

                        <div className="form-group" style={{ marginBottom: 0 }}>
                          <label className="form-label">
                            <Clock size={12} style={{ display: 'inline', marginRight: '4px' }} />
                            Horario de atención editorial
                          </label>
                          <input
                            type="text"
                            className="form-input"
                            value={officeHours}
                            onChange={(e) => setOfficeHours(e.target.value)}
                            placeholder="Ej. Lun–Vie 8:00 a. m. – 5:30 p. m."
                          />
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* SECCIÓN B1: VINCULACIÓN ADMINISTRATIVA Y ADSCRIPCIÓN AL DPTO. DE PUBLICACIONES (EQUIPO) */}
                {isStaffProfile && (
                  <div
                    style={{
                      padding: '16px 18px',
                      borderRadius: '14px',
                      background: '#ECFDF5',
                      border: '1px solid #A7F3D0',
                    }}
                  >
                    <div style={{ fontSize: '13px', fontWeight: 800, color: '#065F46', marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '7px' }}>
                      <Briefcase size={15} color="#09843B" /> Vinculación Administrativa y Adscripción al Departamento de Publicaciones
                    </div>

                    <div style={{ marginBottom: '12px' }}>
                      <label className="form-label" style={{ color: '#064E3B', fontWeight: 800 }}>
                        ¿Eres personal administrativo adscrito directamente al Departamento de Publicaciones?
                      </label>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px', marginTop: '6px' }}>
                        <button
                          type="button"
                          onClick={() => {
                            setAdheredToPublications(true);
                            setStaffLinkageType('administrativo_publicaciones');
                            setAdministrativeUnit('Departamento de Publicaciones');
                          }}
                          style={{
                            padding: '11px 14px',
                            borderRadius: '11px',
                            border: adheredToPublications ? '2px solid #09843B' : '1px solid #CBD5E1',
                            background: adheredToPublications ? '#FFFFFF' : 'rgba(255,255,255,0.65)',
                            color: '#0F172A',
                            textAlign: 'left',
                            cursor: 'pointer',
                          }}
                        >
                          <div style={{ fontWeight: 800, fontSize: '12.5px', color: adheredToPublications ? '#09843B' : '#334155' }}>
                            ✅ Sí, adscrito(a) a Publicaciones
                          </div>
                          <div style={{ fontSize: '11px', color: '#64748B', marginTop: '2px' }}>
                            Planta administrativa / editorial directa del Departamento de Publicaciones.
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setAdheredToPublications(false);
                            if (staffLinkageType === 'administrativo_publicaciones') {
                              setStaffLinkageType('administrativo_aliado');
                            }
                            if (administrativeUnit === 'Departamento de Publicaciones') {
                              setAdministrativeUnit('');
                            }
                          }}
                          style={{
                            padding: '11px 14px',
                            borderRadius: '11px',
                            border: !adheredToPublications ? '2px solid #0284C7' : '1px solid #CBD5E1',
                            background: !adheredToPublications ? '#FFFFFF' : 'rgba(255,255,255,0.65)',
                            color: '#0F172A',
                            textAlign: 'left',
                            cursor: 'pointer',
                          }}
                        >
                          <div style={{ fontWeight: 800, fontSize: '12.5px', color: !adheredToPublications ? '#0284C7' : '#334155' }}>
                            🏛️ Otra unidad / Facultad aliada
                          </div>
                          <div style={{ fontSize: '11px', color: '#64748B', marginTop: '2px' }}>
                            Biblioteca, Metri-K / Vicerrectoría, Decanatura o Docente Editor(a) en Jefe.
                          </div>
                        </button>
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', marginBottom: '12px' }}>
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label">Modalidad de vinculación</label>
                        <select
                          className="form-input"
                          value={staffLinkageType}
                          onChange={(e) => {
                            const val = e.target.value;
                            setStaffLinkageType(val);
                            if (val === 'administrativo_publicaciones') {
                              setAdheredToPublications(true);
                              setAdministrativeUnit('Departamento de Publicaciones');
                            }
                          }}
                        >
                          <option value="administrativo_publicaciones">Administrativo(a) — Departamento de Publicaciones</option>
                          <option value="administrativo_aliado">Administrativo(a) — Unidad Institucional Aliada</option>
                          <option value="docente_editor_revista">Docente con Encargo Editorial (Editor/a en Jefe o Coeditor/a)</option>
                          <option value="directivo_academico">Directivo(a) Institucional / Decanatura</option>
                        </select>
                      </div>

                      {!adheredToPublications && (
                        <div className="form-group" style={{ marginBottom: 0 }}>
                          <label className="form-label">Dependencia o Facultad de adscripción</label>
                          <input
                            type="text"
                            className="form-input"
                            value={administrativeUnit}
                            onChange={(e) => setAdministrativeUnit(e.target.value)}
                            placeholder="Ej. Sistema de Bibliotecas / Vicerrectoría / Facultad..."
                          />
                        </div>
                      )}

                      {!isProfessorProfile && (
                        <div className="form-group" style={{ marginBottom: 0 }}>
                          <label className="form-label">Facultad que acompañas editorialmente (si aplica)</label>
                          <select
                            className="form-input"
                            value={canonicalFaculty}
                            onChange={(e) => setCanonicalFaculty(e.target.value)}
                          >
                            <option value="">Transversal / Todas las Facultades</option>
                            {officialFaculties.map((f) => (
                              <option key={f} value={f}>
                                {f}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="form-label" style={{ color: '#064E3B' }}>
                        Procesos y líneas editoriales bajo tu gestión (selecciona las que apliquen)
                      </label>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '7px', marginTop: '6px' }}>
                        {SUGGESTED_EDITORIAL_SPECIALTIES.map((sp) => {
                          const selected = editorialSpecialties.some((x) => x.toLowerCase() === sp.toLowerCase());
                          return (
                            <button
                              key={sp}
                              type="button"
                              onClick={() => toggleItemInList(editorialSpecialties, setEditorialSpecialties, sp)}
                              style={{
                                padding: '5px 11px',
                                borderRadius: '999px',
                                border: selected ? '1.5px solid #09843B' : '1px solid #CBD5E1',
                                background: selected ? '#09843B' : '#FFFFFF',
                                color: selected ? '#FFFFFF' : '#334155',
                                fontSize: '11.5px',
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              {selected ? '✓ ' : '+ '}
                              {sp}
                            </button>
                          );
                        })}
                      </div>

                      <div style={{ display: 'flex', gap: '8px', marginTop: '10px' }}>
                        <input
                          type="text"
                          className="form-input"
                          value={customSpecialtyDraft}
                          onChange={(e) => setCustomSpecialtyDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              addCustomSpecialty();
                            }
                          }}
                          placeholder="Agregar otra función o especialidad..."
                          style={{ background: 'white' }}
                        />
                        <button
                          type="button"
                          onClick={addCustomSpecialty}
                          className="btn btn-secondary"
                          style={{ whiteSpace: 'nowrap' }}
                        >
                          <Plus size={14} /> Agregar
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* SECCIÓN B2: FACULTAD Y LÍNEAS DE INVESTIGACIÓN (DOCENTES Y EDITORES EN JEFE) */}
                {isProfessorProfile && (
                  <div
                    style={{
                      padding: '16px 18px',
                      borderRadius: '14px',
                      background: '#EFF6FF',
                      border: '1px solid #BFDBFE',
                    }}
                  >
                    <div style={{ fontSize: '13px', fontWeight: 800, color: '#1E40AF', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '7px' }}>
                      <Building2 size={15} color="#1D4ED8" /> Adscripción de Facultad, Grupo y Líneas de Investigación
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', marginBottom: '14px' }}>
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label">¿A qué Facultad o Departamento perteneces? *</label>
                        <select
                          className="form-input"
                          value={canonicalFaculty}
                          onChange={(e) => setCanonicalFaculty(e.target.value)}
                          required
                          style={{ background: 'white' }}
                        >
                          <option value="">— Selecciona tu Facultad oficial —</option>
                          {officialFaculties.map((fac) => (
                            <option key={fac} value={fac}>
                              {fac}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label">Programa académico / Posgrado</label>
                        <input
                          type="text"
                          className="form-input"
                          value={academicProgram}
                          onChange={(e) => setAcademicProgram(e.target.value)}
                          placeholder="Ej. Ingeniería de Sistemas / Medicina / Derecho..."
                          style={{ background: 'white' }}
                        />
                      </div>

                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label">Grupo de Investigación Minciencias</label>
                        <input
                          type="text"
                          className="form-input"
                          value={researchGroup}
                          onChange={(e) => setResearchGroup(e.target.value)}
                          placeholder="Nombre de tu grupo de investigación..."
                          style={{ background: 'white' }}
                        />
                      </div>
                    </div>

                    <div>
                      <label className="form-label" style={{ color: '#1E3A8A', fontWeight: 800 }}>
                        <Sparkles size={13} style={{ display: 'inline', marginRight: '5px' }} />
                        Líneas de investigación en las que te alineas
                      </label>
                      <p style={{ margin: '2px 0 8px', fontSize: '11.5px', color: '#475569' }}>
                        Selecciona una o varias líneas institucionales o escribe las líneas específicas de tu grupo de investigación:
                      </p>

                      {researchLines.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '10px' }}>
                          {researchLines.map((line) => (
                            <span
                              key={line}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px',
                                padding: '5px 10px',
                                borderRadius: '999px',
                                background: '#1D4ED8',
                                color: 'white',
                                fontSize: '11.5px',
                                fontWeight: 700,
                              }}
                            >
                              {line}
                              <button
                                type="button"
                                onClick={() => setResearchLines(researchLines.filter((x) => x !== line))}
                                style={{
                                  border: 'none',
                                  background: 'rgba(255,255,255,0.2)',
                                  color: 'white',
                                  borderRadius: '50%',
                                  width: '16px',
                                  height: '16px',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  cursor: 'pointer',
                                  padding: 0,
                                }}
                                aria-label={`Quitar ${line}`}
                              >
                                <X size={11} />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '10px' }}>
                        {SUGGESTED_RESEARCH_LINES.filter(
                          (s) => !researchLines.some((r) => r.toLowerCase() === s.toLowerCase())
                        ).map((suggestion) => (
                          <button
                            key={suggestion}
                            type="button"
                            onClick={() => toggleItemInList(researchLines, setResearchLines, suggestion)}
                            style={{
                              padding: '4px 10px',
                              borderRadius: '999px',
                              border: '1px solid #93C5FD',
                              background: '#FFFFFF',
                              color: '#1E40AF',
                              fontSize: '11px',
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            + {suggestion}
                          </button>
                        ))}
                      </div>

                      <div style={{ display: 'flex', gap: '8px' }}>
                        <input
                          type="text"
                          className="form-input"
                          value={customLineDraft}
                          onChange={(e) => setCustomLineDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              addCustomResearchLine();
                            }
                          }}
                          placeholder="Escribe una línea de investigación específica y pulsa Agregar..."
                          style={{ background: 'white' }}
                        />
                        <button
                          type="button"
                          onClick={addCustomResearchLine}
                          className="btn btn-secondary"
                          style={{ whiteSpace: 'nowrap' }}
                        >
                          <Plus size={14} /> Agregar línea
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* SEMBLANZA Y ALERTAS */}
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Perfil profesional / Semblanza breve</label>
                  <textarea
                    className="form-input"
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

                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '12px 14px',
                    borderRadius: '10px',
                    background: '#F8FAFC',
                    border: '1px solid #E2E8F0',
                    cursor: 'pointer',
                    fontSize: '13px',
                    fontWeight: 600,
                    color: '#1E293B',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={notifyEmail}
                    onChange={(e) => setNotifyEmail(e.target.checked)}
                    style={{ width: '16px', height: '16px', accentColor: '#09843B' }}
                  />
                  <Bell size={16} color="#09843B" />
                  <span>Recibir notificaciones automáticas de mis trámites, aprobaciones y SLA</span>
                </label>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                  <button
                    type="button"
                    onClick={() => setActiveTab('redes')}
                    className="btn btn-secondary"
                  >
                    <Globe size={15} /> Ir a Redes Académicas →
                  </button>
                  <button type="submit" className="btn btn-primary" disabled={savingProfile}>
                    {savingProfile ? 'Guardando cambios...' : 'Guardar mi perfil'}
                  </button>
                </div>
              </form>
            )}

            {activeTab === 'redes' && (
              <form onSubmit={handleSaveProfile} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div
                  style={{
                    padding: '16px 18px',
                    borderRadius: '14px',
                    background: '#F0F9FF',
                    border: '1px solid #BAE6FD',
                  }}
                >
                  <div style={{ fontSize: '13.5px', fontWeight: 800, color: '#0369A1', marginBottom: '4px' }}>
                    🔬 Identificadores Científicos y Redes Sociales Académicas
                  </div>
                  <p style={{ margin: '0 0 14px', fontSize: '12px', color: '#475569' }}>
                    Vincula tus perfiles académicos oficiales. Tu <strong>Scopus Author ID</strong> y <strong>ORCID</strong> se sincronizan automáticamente con tu historial en <strong>Mi Panel 360°</strong>.
                  </p>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '13px' }}>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">ORCID iD</label>
                      <input
                        type="text"
                        className="form-input"
                        value={orcid}
                        onChange={(e) => setOrcid(e.target.value)}
                        placeholder="Ej. 0000-0002-1825-0097"
                        style={{ background: 'white' }}
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Scopus Author ID (Elsevier)</label>
                      <input
                        type="text"
                        className="form-input"
                        value={scopusAuthorId}
                        onChange={(e) => setScopusAuthorId(e.target.value)}
                        placeholder="Ej. 57210123456"
                        style={{ background: 'white' }}
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Web of Science ResearcherID</label>
                      <input
                        type="text"
                        className="form-input"
                        value={wosResearcherId}
                        onChange={(e) => setWosResearcherId(e.target.value)}
                        placeholder="Ej. A-1234-2024"
                        style={{ background: 'white' }}
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Enlace CvLAC (Minciencias)</label>
                      <input
                        type="url"
                        className="form-input"
                        value={cvlacUrl}
                        onChange={(e) => setCvlacUrl(e.target.value)}
                        placeholder="https://scienti.minciencias.gov.co/cvlac/..."
                        style={{ background: 'white' }}
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Perfil Google Scholar</label>
                      <input
                        type="url"
                        className="form-input"
                        value={googleScholarUrl}
                        onChange={(e) => setGoogleScholarUrl(e.target.value)}
                        placeholder="https://scholar.google.com/citations?user=..."
                        style={{ background: 'white' }}
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Perfil ResearchGate</label>
                      <input
                        type="url"
                        className="form-input"
                        value={researchgateUrl}
                        onChange={(e) => setResearchgateUrl(e.target.value)}
                        placeholder="https://www.researchgate.net/profile/..."
                        style={{ background: 'white' }}
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">LinkedIn Académico / Profesional</label>
                      <input
                        type="url"
                        className="form-input"
                        value={linkedinUrl}
                        onChange={(e) => setLinkedinUrl(e.target.value)}
                        placeholder="https://www.linkedin.com/in/..."
                        style={{ background: 'white' }}
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Academia.edu</label>
                      <input
                        type="url"
                        className="form-input"
                        value={academiaUrl}
                        onChange={(e) => setAcademiaUrl(e.target.value)}
                        placeholder="https://unisimon.academia.edu/..."
                        style={{ background: 'white' }}
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Mendeley / Zenodo / SSRN / Página Personal</label>
                      <input
                        type="url"
                        className="form-input"
                        value={otherAcademicUrl}
                        onChange={(e) => setOtherAcademicUrl(e.target.value)}
                        placeholder="https://..."
                        style={{ background: 'white' }}
                      />
                    </div>
                  </div>

                  {(scopusAuthorId || orcid) && (
                    <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap', marginTop: '12px', fontSize: '12px' }}>
                      {scopusAuthorId && (
                        <a
                          href={`https://www.scopus.com/authid/detail.uri?authorId=${encodeURIComponent(scopusAuthorId)}`}
                          target="_blank"
                          rel="noreferrer"
                          style={{ color: '#0284C7', fontWeight: 800, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                        >
                          Abrir mi perfil en Scopus <ExternalLink size={12} />
                        </a>
                      )}
                      {orcid && (
                        <a
                          href={orcid.startsWith('http') ? orcid : `https://orcid.org/${encodeURIComponent(orcid)}`}
                          target="_blank"
                          rel="noreferrer"
                          style={{ color: '#09843B', fontWeight: 800, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                        >
                          Abrir mi registro ORCID <ExternalLink size={12} />
                        </a>
                      )}
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="submit" className="btn btn-primary" disabled={savingProfile}>
                    {savingProfile ? 'Guardando redes...' : 'Guardar redes e identificadores'}
                  </button>
                </div>
              </form>
            )}

            {activeTab === 'seguridad' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '22px' }}>
                <form
                  onSubmit={handlePasswordUpdate}
                  style={{
                    padding: '18px',
                    borderRadius: '14px',
                    background: '#F8FAFC',
                    border: '1px solid #E2E8F0',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '14px',
                  }}
                >
                  <div>
                    <h3 style={{ margin: '0 0 4px', fontSize: '15.5px', fontWeight: 800, color: '#0F172A' }}>
                      🔐 Actualizar mi contraseña de acceso
                    </h3>
                    <p style={{ margin: 0, fontSize: '12.5px', color: '#64748B' }}>
                      Si ingresaste por primera vez con tu número de cédula, te recomendamos definir una clave personal.
                    </p>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '12px' }}>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Nueva contraseña *</label>
                      <input
                        type="password"
                        className="form-input"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Mínimo 6 caracteres"
                        required
                      />
                    </div>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Confirmar nueva contraseña *</label>
                      <input
                        type="password"
                        className="form-input"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Repite la contraseña"
                        required
                      />
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button type="submit" className="btn btn-primary" disabled={savingPwd}>
                      {savingPwd ? 'Actualizando...' : 'Actualizar contraseña'}
                    </button>
                  </div>
                </form>

                <div>
                  <h3 style={{ margin: '0 0 8px', fontSize: '15px', fontWeight: 800, color: '#0F172A' }}>
                    🛡️ Módulos habilitados para tu rol institucional ({enabledModules.length})
                  </h3>
                  <p style={{ margin: '0 0 12px', fontSize: '12px', color: '#64748B' }}>
                    Estos permisos son administrados automáticamente según tu perfil en el Departamento de Publicaciones.
                  </p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                    {enabledModules.map(([modKey, lvl]) => (
                      <span
                        key={modKey}
                        style={{
                          padding: '5px 11px',
                          borderRadius: '999px',
                          fontSize: '11.5px',
                          fontWeight: 700,
                          background: lvl === 'full' ? '#ECFDF5' : '#EFF6FF',
                          border: `1px solid ${lvl === 'full' ? '#A7F3D0' : '#BFDBFE'}`,
                          color: lvl === 'full' ? '#065F46' : '#1E40AF',
                        }}
                      >
                        {MODULE_FRIENDLY_NAMES[modKey] || modKey} · {lvl === 'full' ? 'Gestión' : 'Consulta'}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
        </>
      )}
    </div>
  );
}
