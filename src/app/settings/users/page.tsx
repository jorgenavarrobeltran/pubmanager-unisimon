'use client';

import { useEffect, useState, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import {
  Plus, Pencil, Shield, X, UserCheck, UserX, ArrowLeft, Camera,
  Sparkles, Copy, Check, KeyRound, AlertTriangle,
} from 'lucide-react';
import Link from 'next/link';
import { PUBLICACIONES_TEAM_MASTER } from '@/lib/unisimonTeamMaster';

const ROLE_OPTIONS = [
  { value: 'admin', label: '🛡️ Administrador (Jefatura)', desc: 'Control total de módulos operativos, Finanzas DataWave, Equipo SLA y Configuración' },
  { value: 'director', label: '🏛️ Vista Ejecutiva (Vicerrectoría / Dirección)', desc: 'Menú ejecutivo limpio + Bandeja de Firmas/VoBo (sin Finanzas ni evaluación interna del equipo)' },
  { value: 'decano_facultad', label: '🏛️ Decanatura / Dirección de Facultad', desc: 'Panel 360° exclusivo de su propia facultad asignada' },
  { value: 'coord_proyectos', label: '📊 Coordinador de Proyectos', desc: 'Edición total en todo el bloque Artículos y Apoyos (Expedientes, Similitud Compilatio, Traducciones ENAGO, Pagos APC y Producción Scopus / AF-ID)' },
  { value: 'gestor_firmas', label: '✍️ Gestión de Firmas (Vicerrectoría)', desc: 'Bandeja 1-Clic, carga masiva de certificados firmados y consulta de Libros/Expedientes' },
  { value: 'editor_libros', label: '📚 Gestora Editorial', desc: 'Libros, Certificados, su revista asignada, Expedientes y lectura en APC/Traducciones prefiltrados a su Facultad' },
  { value: 'editor_revista', label: '📰 Coeditor(a) / Gestor(a) de Facultad', desc: 'Su revista asignada, Expedientes, Mentorías y lectura en APC/Traducciones prefiltrados a su Facultad' },
  { value: 'admin_ojs', label: '🌐 Administradora OJS (5 Revistas)', desc: 'Edición técnica transversal de las 5 Revistas Científicas, Planificador, Similitud y Mentorías' },
  { value: 'editor_jefe', label: '🎓 Editor(a) en Jefe de Revista', desc: 'Vista dual: gestión exclusiva de su propia revista + su panel y ventanilla como Docente Investigador' },
  { value: 'asistente', label: '🛠️ Apoyo Editorial', desc: 'Edición en Planificador, Similitud, Mentorías y Escuela; consulta en Revistas y Libros' },
  { value: 'apoyo_metrik', label: '📈 Gestor Metri-K (Vicerrectoría)', desc: 'Consulta analítica transversal + Informes CNA/ODS y Auditor Preventivo Minciencias (sin Similitud)' },
  { value: 'apoyo_biblioteca', label: '📖 Apoyo Biblioteca', desc: 'Consulta de Libros, Bonga, Revistas y Scopus publicados (sin acceso a manuscritos inéditos en trámite)' },
  { value: 'investigador', label: '🔬 Investigador(a) Docente', desc: 'Acceso personal por Cédula a Mi Producción 360° y Ventanilla Docente de 7 servicios' },
];

const ROLE_COLORS: Record<string, { bg: string; color: string }> = {
  admin: { bg: '#FFEBEE', color: '#E53935' },
  director: { bg: '#F3E5F5', color: '#7B1FA2' },
  decano_facultad: { bg: '#EDE9FE', color: '#6D28D9' },
  coord_proyectos: { bg: '#E0F7FA', color: '#00838F' },
  gestor_firmas: { bg: '#FCE4EC', color: '#AD1457' },
  editor_libros: { bg: '#E0F2F1', color: '#00897B' },
  editor_revista: { bg: '#E3F2FD', color: '#1565C0' },
  admin_ojs: { bg: '#E0F2FE', color: '#0284C7' },
  editor_jefe: { bg: '#E8F5E9', color: '#2E7D32' },
  coord_libros: { bg: '#FFF3E0', color: '#F57C00' },
  mentor: { bg: '#E1F5FE', color: '#0277BD' },
  asistente: { bg: '#ECEFF1', color: '#546E7A' },
  apoyo_metrik: { bg: '#EEF2FF', color: '#4338CA' },
  apoyo_biblioteca: { bg: '#F0FDFA', color: '#0F766E' },
  apoyo_aliado: { bg: '#F0F9FF', color: '#0369A1' },
  investigador: { bg: '#ECFDF5', color: '#09843B' },
};

const SCOPED_JOURNAL_ROLES = ['editor_revista', 'editor_libros', 'editor_jefe'];

const OFFICIAL_ROSTER_PREVIEW = PUBLICACIONES_TEAM_MASTER.filter(
  (m) => m.active && m.appRole !== 'admin'
).map((m) => ({
  email: m.email,
  full_name: m.canonicalName,
  role: m.appRole,
  journal_name: m.journalName,
}));

export default function UsersPage() {
  const { profile } = useAuth();
  const [users, setUsers] = useState<any[]>([]);
  const [journals, setJournals] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasServiceKey, setHasServiceKey] = useState<boolean | null>(null);

  // Create / Edit modal
  const [showModal, setShowModal] = useState(false);
  const [editUser, setEditUser] = useState<any>(null);
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('asistente');
  const [journalId, setJournalId] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState('');

  // Batch Provisioning modal
  const [showProvisionModal, setShowProvisionModal] = useState(false);
  const [defaultPassword, setDefaultPassword] = useState('Unisimon2026*');
  const [resetExistingPasswords, setResetExistingPasswords] = useState(true);
  const [provisioning, setProvisioning] = useState(false);
  const [provisionResults, setProvisionResults] = useState<any[] | null>(null);
  const [provisionError, setProvisionError] = useState('');
  const [copiedCredentials, setCopiedCredentials] = useState(false);

  const loadData = useCallback(async () => {
    const supabase = createClient();
    const [uRes, jRes, cfgRes] = await Promise.all([
      supabase.from('user_profiles').select('*').order('full_name', { ascending: true }),
      supabase.from('journals').select('id, name').order('name'),
      fetch('/api/admin/users').then(r => r.ok ? r.json() : null).catch(() => null),
    ]);
    const overrides: Record<string, string> = cfgRes?.roleOverrides || {};
    const mergedUsers = (uRes.data || []).map((u: any) => {
      const mail = u.email?.toLowerCase()?.trim();
      return {
        ...u,
        role: overrides[u.id] || (mail === 'fernando.penaranda@unisimon.edu.co' ? 'coord_proyectos' : mail === 'lizyany.coronado@unisimon.edu.co' ? 'gestor_firmas' : u.role),
      };
    });
    setUsers(mergedUsers);
    setJournals(jRes.data || []);
    if (cfgRes && typeof cfgRes.hasServiceRoleKey === 'boolean') {
      setHasServiceKey(cfgRes.hasServiceRoleKey);
    }
    setLoading(false);
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  const openCreateFromPending = (pending: { email: string; full_name: string; role: string; journal_name: string | null }) => {
    setEditUser(null);
    setEmail(pending.email);
    setFullName(pending.full_name);
    setPassword('Unisimon2026*');
    setRole(pending.role);
    const matchedJournal = pending.journal_name
      ? journals.find(j => j.name?.toLowerCase()?.trim() === pending.journal_name?.toLowerCase()?.trim())
      : null;
    setJournalId(matchedJournal ? matchedJournal.id : '');
    setFormError('');
    setAvatarFile(null);
    setAvatarPreview('');
    setShowModal(true);
  };

  // Merge DB users + pending official roster members not yet in DB
  const existingEmails = new Set(users.map(u => (u.email || '').toLowerCase().trim()));
  const pendingRoster = OFFICIAL_ROSTER_PREVIEW.filter(m => !existingEmails.has(m.email.toLowerCase().trim()));
  const openCreate = () => {
    setEditUser(null);
    setEmail(''); setFullName(''); setPassword(''); setRole('asistente'); setJournalId('');
    setFormError('');
    setAvatarFile(null); setAvatarPreview('');
    setShowModal(true);
  };

  const openEdit = (u: any) => {
    setEditUser(u);
    setEmail(u.email || '');
    setFullName(u.full_name || '');
    setPassword('');
    setRole(u.role || 'asistente');
    setJournalId(u.journal_id || '');
    setFormError('');
    setAvatarFile(null); setAvatarPreview(u.avatar_url || '');
    setShowModal(true);
  };

  const uploadAvatar = async (userId: string): Promise<string | null> => {
    if (!avatarFile) return null;
    const supabase = createClient();
    const ext = avatarFile.name.split('.').pop();
    const path = `${userId}.${ext}`;
    const { error } = await supabase.storage.from('avatars').upload(path, avatarFile, { upsert: true });
    if (error) { console.error('Avatar upload error:', error); return null; }
    const { data: urlData } = supabase.storage.from('avatars').getPublicUrl(path);
    return urlData.publicUrl;
  };

  const handleSave = async () => {
    setFormError('');
    if (!editUser && (!email.trim() || !password)) {
      setFormError('Email y contraseña son obligatorios');
      return;
    }
    if (SCOPED_JOURNAL_ROLES.includes(role) && !journalId) {
      setFormError('Selecciona la revista asignada para este perfil');
      return;
    }

    setSaving(true);
    try {
      if (editUser) {
        const avatarUrl = await uploadAvatar(editUser.id);
        const res = await fetch('/api/admin/users', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: editUser.id,
            full_name: fullName.trim() || null,
            role,
            journal_id: SCOPED_JOURNAL_ROLES.includes(role) ? (journalId || null) : null,
            avatar_url: avatarUrl,
            password: password.trim() || undefined,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setSaving(false);
          setFormError(data.error || 'Error al actualizar el usuario');
          return;
        }
      } else {
        const res = await fetch('/api/admin/users', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: email.trim(),
            password,
            full_name: fullName.trim() || null,
            role,
            journal_id: SCOPED_JOURNAL_ROLES.includes(role) ? (journalId || null) : null,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setSaving(false);
          setFormError(data.error || 'Error al crear el usuario');
          return;
        }
        if (avatarFile && data.id) {
          const avatarUrl = await uploadAvatar(data.id);
          if (avatarUrl) {
            await fetch('/api/admin/users', {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: data.id, avatar_url: avatarUrl }),
            });
          }
        }
      }

      setSaving(false);
      setShowModal(false);
      loadData();
    } catch (err: any) {
      setSaving(false);
      setFormError(err.message || 'Error de conexión');
    }
  };

  const toggleActive = async (u: any) => {
    if (u.id === profile?.id) return;
    await fetch('/api/admin/users', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: u.id, active: !u.active }),
    });
    loadData();
  };

  const handleProvisionTeam = async () => {
    setProvisionError('');
    setProvisionResults(null);
    if (!defaultPassword.trim() || defaultPassword.trim().length < 6) {
      setProvisionError('Ingresa una contraseña inicial de mínimo 6 caracteres.');
      return;
    }
    setProvisioning(true);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'provision_team',
          defaultPassword: defaultPassword.trim(),
          resetExistingPasswords,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setProvisionError(data.error || 'Error al sincronizar el equipo');
      } else {
        setProvisionResults(data.results || []);
        loadData();
      }
    } catch (err: any) {
      setProvisionError(err.message || 'Error de red');
    } finally {
      setProvisioning(false);
    }
  };

  const copyCredentialsList = async () => {
    if (!provisionResults) return;
    const lines = [
      'ACCESOS PUBMANAGER — UNIVERSIDAD SIMÓN BOLÍVAR',
      '====================================================',
      ...provisionResults
        .filter(r => r.success)
        .map(r => {
          const roleLabel = ROLE_OPTIONS.find(o => o.value === r.role)?.label?.replace(/^[^\s]+\s/, '') || r.role;
          const pwdInfo = r.passwordApplied ? defaultPassword.trim() : '(conserva su clave actual)';
          return `• ${r.full_name} (${roleLabel}${r.journal_name ? ` - ${r.journal_name}` : ''})\n  Usuario: ${r.email}\n  Clave: ${pwdInfo}`;
        }),
    ];
    await navigator.clipboard.writeText(lines.join('\n\n'));
    setCopiedCredentials(true);
    setTimeout(() => setCopiedCredentials(false), 2500);
  };

  if (profile && profile.role !== 'admin') {
    return (
      <>
        <div className="page-header"><h2>Acceso Denegado</h2></div>
        <div className="page-content">
          <div className="empty-state">
            <div className="empty-icon">🔒</div>
            <h3>Sin permisos</h3>
            <p>Solo los administradores pueden gestionar usuarios.</p>
            <Link href="/" className="btn btn-primary">Ir al Dashboard</Link>
          </div>
        </div>
      </>
    );
  }

  if (loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
        <p style={{ color: 'var(--gray-500)' }}>Cargando usuarios...</p>
      </div>
    );
  }

  return (
    <div className="page-container">
      <div
        style={{
          background: 'linear-gradient(135deg, #04391B 0%, #09843B 48%, #0E7490 100%)',
          borderRadius: '20px',
          padding: '26px 32px',
          color: 'white',
          marginBottom: '22px',
          boxShadow: '0 14px 34px -10px rgba(6, 78, 36, 0.38)',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '20px',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        <div style={{ zIndex: 1, maxWidth: '640px' }}>
          <Link
            href="/settings"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              background: 'rgba(255,255,255,0.16)',
              padding: '5px 13px',
              borderRadius: '30px',
              fontSize: '11.5px',
              fontWeight: 700,
              color: 'white',
              textDecoration: 'none',
              marginBottom: '12px',
              border: '1px solid rgba(255,255,255,0.26)',
            }}
          >
            <ArrowLeft size={14} /> VOLVER A CONFIGURACIÓN GENERAL
          </Link>
          <h1 style={{ fontSize: '28px', fontWeight: 800, margin: '0 0 6px 0', lineHeight: 1.2 }}>
            Gestión de Usuarios, Roles y Perfiles RBAC
          </h1>
          <p style={{ fontSize: '13.5px', color: 'rgba(255,255,255,0.9)', margin: 0, lineHeight: 1.5 }}>
            {users.length} cuentas activas en base de datos
            {pendingRoster.length > 0 ? ` · ${pendingRoster.length} pendientes por activar clave` : ' · Equipo oficial completo'}
          </p>
        </div>

        <div style={{ zIndex: 1, display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => {
              setProvisionError('');
              setProvisionResults(null);
              setShowProvisionModal(true);
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '10px 15px',
              borderRadius: '10px',
              background: 'rgba(255,255,255,0.16)',
              border: '1px solid rgba(255,255,255,0.32)',
              color: 'white',
              fontSize: '12.5px',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <Sparkles size={15} /> Configurar Equipo Oficial ({OFFICIAL_ROSTER_PREVIEW.length})
          </button>
          <button
            type="button"
            onClick={openCreate}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '10px 16px',
              borderRadius: '10px',
              border: 'none',
              background: 'white',
              color: '#065F46',
              fontSize: '13px',
              fontWeight: 800,
              cursor: 'pointer',
              boxShadow: '0 4px 14px rgba(0,0,0,0.14)',
            }}
          >
            <Plus size={17} /> Nuevo Usuario
          </button>
        </div>
      </div>

      <div>
        {hasServiceKey === false && (
          <div style={{
            display: 'flex', alignItems: 'flex-start', gap: '12px',
            padding: '14px 18px', borderRadius: '12px', marginBottom: '20px',
            background: '#FFF8E1', border: '1px solid #FFE082', color: '#6D4C41', fontSize: '13px',
          }}>
            <AlertTriangle size={18} color="#F57C00" style={{ flexShrink: 0, marginTop: '2px' }} />
            <div>
              <strong style={{ color: '#E65100' }}>Modo sin llave administrativa (<code>SUPABASE_SERVICE_ROLE_KEY</code>):</strong>{' '}
              Puedes crear usuarios nuevos y actualizar todos los roles, pero para cambiar o sobrescribir contraseñas de usuarios ya existentes desde aquí, agrega <code>SUPABASE_SERVICE_ROLE_KEY</code> en <code>.env.local</code> y reinicia el servidor.
            </div>
          </div>
        )}

        <div className="card">
          <div className="card-body" style={{ padding: 0, overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Usuario</th>
                  <th>Email</th>
                  <th>Perfil / Rol</th>
                  <th>Revista Asignada</th>
                  <th>Estado</th>
                  <th>Creado</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {users.map(u => (
                  <tr key={u.id} style={{ opacity: u.active ? 1 : 0.5 }}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        {u.avatar_url ? (
                          <img src={u.avatar_url} alt={u.full_name} style={{
                            width: '36px', height: '36px', borderRadius: '50%', objectFit: 'cover',
                          }} />
                        ) : (
                          <div style={{
                            width: '36px', height: '36px', borderRadius: '50%',
                            background: `${ROLE_COLORS[u.role]?.color || '#78909C'}22`,
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            fontSize: '12px', fontWeight: 700,
                            color: ROLE_COLORS[u.role]?.color || '#78909C',
                          }}>
                            {(u.full_name || u.email || '?').substring(0, 2).toUpperCase()}
                          </div>
                        )}
                        <span style={{ fontWeight: 600 }}>{u.full_name || '—'}</span>
                      </div>
                    </td>
                    <td style={{ fontSize: '13px', color: 'var(--gray-500)' }}>{u.email}</td>
                    <td>
                      <span style={{
                        fontSize: '11px', fontWeight: 600, padding: '4px 10px', borderRadius: '12px',
                        background: ROLE_COLORS[u.role]?.bg || '#ECEFF1',
                        color: ROLE_COLORS[u.role]?.color || '#78909C',
                        whiteSpace: 'nowrap',
                      }}>
                        {ROLE_OPTIONS.find(r => r.value === u.role)?.label?.replace(/^[^\s]+\s/, '') || u.role}
                      </span>
                    </td>
                    <td style={{ fontSize: '12px', color: 'var(--gray-500)' }}>
                      {SCOPED_JOURNAL_ROLES.includes(u.role)
                        ? (journals.find(j => j.id === u.journal_id)?.name || '—')
                        : '—'}
                    </td>
                    <td>
                      <span className={`badge ${u.active ? 'badge-success' : 'badge-neutral'}`}>
                        {u.active ? 'Activo' : 'Inactivo'}
                      </span>
                    </td>
                    <td style={{ fontSize: '12px', color: 'var(--gray-400)', whiteSpace: 'nowrap' }}>
                      {u.created_at ? new Date(u.created_at).toLocaleDateString('es-CO') : '—'}
                    </td>
                    <td>
                      <div className="flex gap-1">
                        <button className="btn btn-ghost btn-icon" title="Editar perfil o clave" onClick={() => openEdit(u)}>
                          <Pencil size={14} />
                        </button>
                        {u.id !== profile?.id && (
                          <button
                            className="btn btn-ghost btn-icon"
                            title={u.active ? 'Desactivar acceso' : 'Activar acceso'}
                            onClick={() => toggleActive(u)}
                          >
                            {u.active ? <UserX size={14} color="#F57C00" /> : <UserCheck size={14} color="#43A047" />}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}

                {/* Pending official team members not yet created in Supabase Auth */}
                {pendingRoster.map(m => (
                  <tr key={m.email} style={{ background: '#FAFAFA' }}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <div style={{
                          width: '36px', height: '36px', borderRadius: '50%',
                          background: `${ROLE_COLORS[m.role]?.color || '#78909C'}18`,
                          border: '1px dashed var(--gray-300)',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          fontSize: '12px', fontWeight: 700,
                          color: ROLE_COLORS[m.role]?.color || '#78909C',
                        }}>
                          {m.full_name.substring(0, 2).toUpperCase()}
                        </div>
                        <span style={{ fontWeight: 600, color: 'var(--gray-700)' }}>{m.full_name}</span>
                      </div>
                    </td>
                    <td style={{ fontSize: '13px', color: 'var(--gray-500)' }}>{m.email}</td>
                    <td>
                      <span style={{
                        fontSize: '11px', fontWeight: 600, padding: '4px 10px', borderRadius: '12px',
                        background: ROLE_COLORS[m.role]?.bg || '#ECEFF1',
                        color: ROLE_COLORS[m.role]?.color || '#78909C',
                        whiteSpace: 'nowrap',
                      }}>
                        {ROLE_OPTIONS.find(r => r.value === m.role)?.label?.replace(/^[^\s]+\s/, '') || m.role}
                      </span>
                    </td>
                    <td style={{ fontSize: '12px', color: 'var(--gray-500)' }}>
                      {m.journal_name || '—'}
                    </td>
                    <td>
                      <span className="badge badge-warning">
                        Pendiente activar
                      </span>
                    </td>
                    <td style={{ fontSize: '12px', color: 'var(--gray-400)' }}>—</td>
                    <td>
                      <button
                        className="btn btn-primary btn-sm"
                        onClick={() => openCreateFromPending(m)}
                        style={{ whiteSpace: 'nowrap', fontSize: '12px', padding: '5px 10px' }}
                      >
                        <KeyRound size={12} /> Activar clave
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Create / Edit Modal */}
      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '540px' }}>
            <div className="modal-header">
              <h3>{editUser ? 'Editar Usuario y Permisos' : 'Nuevo Usuario'}</h3>
              <button className="btn btn-ghost btn-icon" onClick={() => setShowModal(false)}><X size={18} /></button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {formError && (
                <div style={{ padding: '10px 12px', background: '#FFEBEE', borderRadius: 'var(--radius-md)', fontSize: '13px', color: '#E53935', fontWeight: 500 }}>
                  {formError}
                </div>
              )}

              {/* Avatar Upload */}
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '4px' }}>
                <label style={{ position: 'relative', cursor: 'pointer' }}>
                  <input type="file" accept="image/jpeg,image/png,image/webp" style={{ display: 'none' }}
                    onChange={e => {
                      const file = e.target.files?.[0];
                      if (file) {
                        setAvatarFile(file);
                        setAvatarPreview(URL.createObjectURL(file));
                      }
                    }}
                  />
                  {avatarPreview ? (
                    <img src={avatarPreview} alt="Avatar" style={{
                      width: '76px', height: '76px', borderRadius: '50%', objectFit: 'cover',
                      border: '3px solid var(--gray-100)',
                    }} />
                  ) : (
                    <div style={{
                      width: '76px', height: '76px', borderRadius: '50%',
                      background: 'var(--gray-50)', border: '2px dashed var(--gray-200)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      flexDirection: 'column', gap: '4px',
                    }}>
                      <Camera size={18} color="var(--gray-400)" />
                      <span style={{ fontSize: '10px', color: 'var(--gray-400)' }}>Foto</span>
                    </div>
                  )}
                </label>
              </div>

              <div className="form-group">
                <label className="form-label">Correo institucional *</label>
                <input
                  type="email"
                  className="form-input"
                  value={email}
                  disabled={Boolean(editUser)}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="usuario@unisimon.edu.co"
                  style={editUser ? { background: 'var(--gray-50)', color: 'var(--gray-500)' } : {}}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Nombre Completo</label>
                <input
                  type="text"
                  className="form-input"
                  value={fullName}
                  onChange={e => setFullName(e.target.value)}
                  placeholder="Nombre y apellidos"
                />
              </div>

              <div className="form-group">
                <label className="form-label" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <KeyRound size={13} />
                  {editUser ? 'Asignar Nueva Contraseña (opcional)' : 'Contraseña Inicial *'}
                </label>
                <input
                  type="text"
                  className="form-input"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder={editUser ? 'Dejar vacío para conservar su clave actual' : 'Mínimo 6 caracteres (ej. Unisimon2026*)'}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Perfil de Acceso *</label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {ROLE_OPTIONS.map(r => (
                    <label
                      key={r.value}
                      style={{
                        display: 'flex', alignItems: 'flex-start', gap: '10px',
                        padding: '10px 12px', borderRadius: 'var(--radius-md)', cursor: 'pointer',
                        border: `2px solid ${role === r.value ? (ROLE_COLORS[r.value]?.color || 'var(--primary)') : 'var(--gray-200)'}`,
                        background: role === r.value ? `${ROLE_COLORS[r.value]?.bg || '#F5F5F5'}` : 'white',
                        transition: 'all 0.15s',
                      }}
                    >
                      <input type="radio" name="role" value={r.value} checked={role === r.value} onChange={e => setRole(e.target.value)} style={{ display: 'none' }} />
                      <Shield size={16} color={ROLE_COLORS[r.value]?.color || '#78909C'} style={{ marginTop: '2px', flexShrink: 0 }} />
                      <div>
                        <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--gray-900)' }}>{r.label}</div>
                        <div style={{ fontSize: '11px', color: 'var(--gray-500)', lineHeight: 1.4 }}>{r.desc}</div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              {SCOPED_JOURNAL_ROLES.includes(role) && (
                <div className="form-group">
                  <label className="form-label">Revista Asignada *</label>
                  <select className="form-select" value={journalId} onChange={e => setJournalId(e.target.value)}>
                    <option value="">Seleccionar revista...</option>
                    {journals.map(j => <option key={j.id} value={j.id}>{j.name}</option>)}
                  </select>
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setShowModal(false)}>Cancelar</button>
              <button className="btn btn-primary" onClick={handleSave} disabled={saving}>
                {saving ? 'Guardando...' : editUser ? 'Guardar Cambios' : 'Crear Usuario'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Batch Official Team Provisioning Modal */}
      {showProvisionModal && (
        <div className="modal-overlay" onClick={() => !provisioning && setShowProvisionModal(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '680px' }}>
            <div className="modal-header">
              <h3>⚡ Configurar Equipo Oficial ({OFFICIAL_ROSTER_PREVIEW.length} Perfiles)</h3>
              <button className="btn btn-ghost btn-icon" onClick={() => !provisioning && setShowProvisionModal(false)}><X size={18} /></button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <p style={{ fontSize: '13px', color: 'var(--gray-600)', margin: 0, lineHeight: 1.55 }}>
                Esta herramienta crea automáticamente las cuentas faltantes (<strong>Dr. Luis Ortiz</strong>, <strong>Dra. Nataly Galán</strong>, <strong>Fernando Peñaranda</strong> y los <strong>5 Editores en Jefe</strong>) y sincroniza los roles y revistas de todo el equipo según la matriz aprobada, sin modificar tu cuenta de Administrador.
              </p>

              {provisionError && (
                <div style={{ padding: '10px 12px', background: '#FFEBEE', borderRadius: 'var(--radius-md)', fontSize: '13px', color: '#E53935', fontWeight: 500 }}>
                  {provisionError}
                </div>
              )}

              <div className="form-group">
                <label className="form-label">Contraseña inicial para entregar al equipo *</label>
                <input
                  type="text"
                  className="form-input"
                  value={defaultPassword}
                  onChange={e => setDefaultPassword(e.target.value)}
                  placeholder="Ej. Unisimon2026*"
                />
                <span style={{ fontSize: '12px', color: 'var(--gray-500)' }}>
                  Cada usuario podrá cambiarla luego desde el menú inferior izquierdo (<em>Cambiar contraseña</em>).
                </span>
              </div>

              <label style={{
                display: 'flex', alignItems: 'flex-start', gap: '10px', fontSize: '13px',
                color: 'var(--gray-700)', cursor: 'pointer', padding: '10px 12px',
                background: 'var(--gray-50)', borderRadius: 'var(--radius-md)', border: '1px solid var(--gray-200)',
              }}>
                <input
                  type="checkbox"
                  checked={resetExistingPasswords}
                  onChange={e => setResetExistingPasswords(e.target.checked)}
                  style={{ marginTop: '3px' }}
                />
                <span>
                  Aplicar también esta contraseña a los 7 integrantes que ya tenían cuenta creada{' '}
                  <em style={{ color: 'var(--gray-500)', fontSize: '12px' }}>(requiere <code>SUPABASE_SERVICE_ROLE_KEY</code>)</em>
                </span>
              </label>

              {provisionResults && (
                <div style={{ marginTop: '4px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                    <strong style={{ fontSize: '13px', color: 'var(--gray-800)' }}>
                      Resultado ({provisionResults.filter(r => r.success).length}/{provisionResults.length} listos)
                    </strong>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={copyCredentialsList}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                    >
                      {copiedCredentials ? <><Check size={14} color="#2E7D32" /> ¡Copiado!</> : <><Copy size={14} /> Copiar accesos</>}
                    </button>
                  </div>

                  <div style={{ border: '1px solid var(--gray-200)', borderRadius: '10px', overflow: 'hidden', maxHeight: '280px', overflowY: 'auto' }}>
                    <table className="data-table" style={{ fontSize: '12px' }}>
                      <thead>
                        <tr>
                          <th>Nombre</th>
                          <th>Usuario</th>
                          <th>Estado</th>
                        </tr>
                      </thead>
                      <tbody>
                        {provisionResults.map((r, idx) => (
                          <tr key={idx}>
                            <td style={{ fontWeight: 600 }}>{r.full_name || r.email}</td>
                            <td style={{ fontFamily: 'monospace', fontSize: '11px' }}>{r.email}</td>
                            <td>
                              {r.success ? (
                                <span style={{ color: '#2E7D32', fontWeight: 600 }}>
                                  {r.createdNew ? '✅ Cuenta creada + clave asignada' : r.passwordApplied ? '✅ Perfil + clave actualizados' : `✅ Perfil actualizado${r.note ? ` (${r.note})` : ''}`}
                                </span>
                              ) : (
                                <span style={{ color: '#E53935', fontWeight: 500 }}>❌ {r.error}</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setShowProvisionModal(false)} disabled={provisioning}>
                Cerrar
              </button>
              <button className="btn btn-primary" onClick={handleProvisionTeam} disabled={provisioning}>
                {provisioning ? 'Sincronizando cuentas...' : `Sincronizar los ${OFFICIAL_ROSTER_PREVIEW.length} Usuarios`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
