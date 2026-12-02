'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import {
  LayoutDashboard,
  ClipboardList,
  BookOpen,
  Library,
  GraduationCap,
  DollarSign,
  Award,
  FileText,
  BarChart3,
  Settings,
  LogOut,
  ChevronDown,
  Users,
  Handshake,
  Receipt,
  Languages,
  Presentation,
  GitBranch,
  FileSearch,
  Megaphone,
  ShieldCheck,
  Sparkles,
  KeyRound,
  UserCheck,
  Globe,
  Search,
  HelpCircle,
  Camera,
  User,
  X,
  Check,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import { useState, Suspense, useEffect } from 'react';

function ActiveServicioSync({ onSync }: { onSync: (val: string) => void }) {
  const sp = useSearchParams();
  const s = sp.get('servicio') || '';
  useEffect(() => {
    onSync(s);
  }, [s, onSync]);
  return null;
}

const iconMap: Record<string, React.ComponentType<{ size?: number }>> = {
  LayoutDashboard,
  ClipboardList,
  BookOpen,
  Library,
  GraduationCap,
  DollarSign,
  Award,
  FileText,
  BarChart3,
  Settings,
  Users,
  Handshake,
  Receipt,
  Languages,
  Presentation,
  GitBranch,
  FileSearch,
  Megaphone,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Globe,
  HelpCircle,
  User,
};

// Menú explícito exclusivo para Docentes Investigadores (muestra TODOS los 7 servicios posibles con 1 clic)
const DOCENTE_NAV_ITEMS = [
  { section: 'Mi Espacio Docente' },
  { key: 'doc-panel', label: 'Mi Producción 360°', icon: 'UserCheck', href: '/mi-panel', badge: '360°' },
  { key: 'doc-perfil', label: 'Mi Perfil y Foto', icon: 'User', href: '/perfil' },
  { key: 'doc-tramites', label: 'Mis Solicitudes en Curso', icon: 'ClipboardList', href: '/solicitar?servicio=mis-tramites' },

  { section: 'Solicitar Servicios' },
  { key: 'doc-similitud', label: 'Solicitar Similitud', icon: 'FileSearch', href: '/solicitar?servicio=similitud' },
  { key: 'doc-traduccion', label: 'Solicitar Traducción', icon: 'Languages', href: '/solicitar?servicio=traduccion' },
  { key: 'doc-apc', label: 'Solicitar Pago APC', icon: 'Receipt', href: '/solicitar?servicio=apc' },
  { key: 'doc-publicacion', label: 'Notificar Publicación', icon: 'Megaphone', href: '/solicitar?servicio=publicacion' },
  { key: 'doc-mentoria', label: 'Agendar Mentoría', icon: 'Handshake', href: '/solicitar?servicio=mentoria' },
  { key: 'doc-revista', label: 'Evaluador de Revistas', icon: 'ShieldCheck', href: '/verificar-revista' },
  { key: 'doc-libro', label: 'Postular Libro / Cap.', icon: 'Library', href: '/solicitar?servicio=libro' },
  { key: 'doc-certificado', label: 'Solicitar Certificado', icon: 'Award', href: '/solicitar-certificado' },

  { section: 'Soporte y Metodología' },
  { key: 'doc-ayuda', label: 'Ayuda, Metodología y FAQ', icon: 'HelpCircle', href: '/ayuda' },
];

// module key must match the key in AuthContext ACCESS_MATRIX
const NAV_ITEMS = [
  { section: 'Principal' },
  { key: 'mi-panel', label: 'Mi Panel 360°', icon: 'UserCheck', href: '/mi-panel', module: 'mi-panel', badge: '360°' },
  { key: 'dashboard', label: 'Dashboard', icon: 'LayoutDashboard', href: '/', module: 'dashboard' },
  { key: 'planner', label: 'Planificador', icon: 'ClipboardList', href: '/planner', module: 'planner' },

  { section: 'Sello Editorial' },
  { key: 'books', label: 'Libros', icon: 'Library', href: '/books', module: 'books' },
  { key: 'journals', label: 'Revistas', icon: 'BookOpen', href: '/journals', module: 'journals' },

  { section: 'Servicios como Docente' },
  { key: 'solicitar-jefe', label: 'Ventanilla Docente', icon: 'Sparkles', href: '/solicitar', module: 'solicitar', dualDocenteOnly: true },
  { key: 'evaluador-revista-dual', label: 'Evaluador de Revistas', icon: 'ShieldCheck', href: '/verificar-revista', module: 'solicitar', dualDocenteOnly: true },
  { key: 'certificado-dual', label: 'Solicitar Certificado', icon: 'Award', href: '/solicitar-certificado', module: 'solicitar-certificado', dualDocenteOnly: true },

  { section: 'Artículos y Apoyos' },
  { key: 'aprobaciones-nataly', label: 'Aprobar APC y Traducciones', icon: 'ShieldCheck', href: '/aprobaciones', badge: 'VoBo', natalyOnly: true },
  { key: 'articulos', label: 'Expedientes Artículos', icon: 'GitBranch', href: '/articulos', module: 'articulos' },
  { key: 'similitud', label: 'Similitud Compilatio', icon: 'FileSearch', href: '/similitud', module: 'similitud' },
  { key: 'traducciones', label: 'Traducciones', icon: 'Languages', href: '/traducciones', module: 'traducciones' },
  { key: 'apc', label: 'Pagos APC', icon: 'Receipt', href: '/apc', module: 'apc' },
  { key: 'scopus', label: 'Producción Scopus', icon: 'Globe', href: '/scopus', module: 'scopus' },

  { section: 'Formación y Acompañamiento' },
  { key: 'mentorias', label: 'Mentorías', icon: 'Handshake', href: '/mentorias', module: 'mentorias' },
  { key: 'jornadas', label: 'Jornadas Capacitación', icon: 'Presentation', href: '/jornadas', module: 'jornadas' },
  { key: 'editors-school', label: 'Escuela de Editores', icon: 'GraduationCap', href: '/editors-school', module: 'editors-school' },

  { section: 'Administración y Avales' },
  { key: 'aprobaciones', label: 'Firmas y VoBo Rápido', icon: 'ShieldCheck', href: '/aprobaciones', module: 'aprobaciones', badge: '1-Clic' },
  { key: 'solicitar-certificado', label: 'Solicitar Certificado', icon: 'Award', href: '/solicitar-certificado', module: 'solicitar-certificado' },
  { key: 'certificates', label: 'Certificados (Gestión)', icon: 'Award', href: '/certificates', module: 'certificates' },
  { key: 'finances', label: 'Finanzas', icon: 'DollarSign', href: '/finances', module: 'finances' },
  { key: 'team', label: 'Equipo y Rendimiento', icon: 'Users', href: '/team', module: 'team' },
  { key: 'policies', label: 'Políticas', icon: 'FileText', href: '/policies', module: 'policies' },

  { section: 'Analítica y Sistema' },
  { key: 'docentes', label: 'Docentes 360° (Gastos)', icon: 'Users', href: '/docentes', module: 'docentes', badge: '360°' },
  { key: 'reports', label: 'Informes', icon: 'BarChart3', href: '/reports', module: 'reports' },
  { key: 'settings', label: 'Configuración', icon: 'Settings', href: '/settings', module: 'settings' },
  { key: 'perfil', label: 'Mi Perfil y Foto', icon: 'User', href: '/perfil', alwaysVisible: true },
  { key: 'ayuda', label: 'Ayuda y Metodología', icon: 'HelpCircle', href: '/ayuda', alwaysVisible: true },
];

const ROLE_LABELS: Record<string, string> = {
  admin: 'Administrador',
  director: 'Vista Ejecutiva',
  decano_facultad: 'Decanatura / Facultad',
  coord_proyectos: 'Coord. de Proyectos',
  gestor_firmas: 'Firmas Vicerrectoría',
  editor_libros: 'Gestora Editorial',
  editor_revista: 'Coeditor(a) Revista',
  admin_ojs: 'Admin. OJS (5 Revistas)',
  editor_jefe: 'Editor(a) en Jefe',
  coord_libros: 'Coord. de Libros',
  mentor: 'Mentor(a)',
  asistente: 'Apoyo Editorial',
  apoyo_metrik: 'Gestor Metri-K',
  apoyo_biblioteca: 'Apoyo Biblioteca',
  apoyo_aliado: 'Equipo Aliado',
  investigador: 'Docente Investigador',
};

const ROLE_COLORS: Record<string, string> = {
  admin: '#E53935',
  director: '#7B1FA2',
  decano_facultad: '#0D9488',
  coord_proyectos: '#00838F',
  gestor_firmas: '#AD1457',
  editor_libros: '#00897B',
  editor_revista: '#1565C0',
  admin_ojs: '#0284C7',
  editor_jefe: '#2E7D32',
  coord_libros: '#F57C00',
  mentor: '#0277BD',
  asistente: '#546E7A',
  apoyo_metrik: '#4F46E5',
  apoyo_biblioteca: '#0F766E',
  apoyo_aliado: '#475569',
  investigador: '#09843B',
};

export default function Sidebar() {
  const pathname = usePathname();
  const { user, profile, hasAccess, signOut, loading } = useAuth();
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [activeServicio, setActiveServicio] = useState('');

  // Password change modal
  const [showPwdModal, setShowPwdModal] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdError, setPwdError] = useState('');
  const [pwdSuccess, setPwdSuccess] = useState(false);

  // Filter nav items strictly based on role — never flash unauthorized modules while loading
  const visibleItems =
    profile?.role === 'investigador'
      ? DOCENTE_NAV_ITEMS
      : NAV_ITEMS.filter(item => {
          if ('section' in item && !('key' in item)) return true;
          if (loading || !profile) return 'key' in item && item.key === 'mi-panel';
          const isDualDocente = profile.role === 'editor_jefe' || profile.role === 'director';
          const isNatalyDirector = (profile.email || '').toLowerCase().trim() === 'nataly.galan@unisimon.edu.co';
          if ('natalyOnly' in item && (item as any).natalyOnly) {
            return isNatalyDirector;
          }
          if ('dualDocenteOnly' in item && (item as any).dualDocenteOnly && !isDualDocente) {
            return false;
          }
          if ('key' in item && item.key === 'solicitar-certificado' && (hasAccess('certificates') || isDualDocente)) {
            return false;
          }
          if ('alwaysVisible' in item && item.alwaysVisible) {
            return true;
          }
          if ('module' in item && item.module) {
            return hasAccess(item.module);
          }
          return false;
        });

  // Remove consecutive section headers (when all items in section are hidden)
  const filteredItems = visibleItems.filter((item, i) => {
    if ('section' in item && !('key' in item)) {
      const next = visibleItems[i + 1];
      if (!next || ('section' in next && !('key' in next))) return false;
    }
    return true;
  });

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError('');
    if (newPassword.length < 6) {
      setPwdError('La contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwdError('Las contraseñas no coinciden.');
      return;
    }
    setPwdSaving(true);
    const supabase = createClient();
    const { error } = await supabase.auth.updateUser({
      password: newPassword,
      data: { custom_password_changed: true },
    });
    setPwdSaving(false);
    if (error) {
      setPwdError(error.message);
      return;
    }
    setPwdSuccess(true);
    setNewPassword('');
    setConfirmPassword('');
    setTimeout(() => {
      setShowPwdModal(false);
      setPwdSuccess(false);
    }, 1500);
  };

  return (
    <>
      <Suspense fallback={null}>
        <ActiveServicioSync onSync={setActiveServicio} />
      </Suspense>
      <aside className="sidebar">
        <div className="sidebar-header">
          <div className="sidebar-logo">PM</div>
          <div className="sidebar-title">
            <h1>PubManager</h1>
            <span>Universidad Simón Bolívar</span>
          </div>
        </div>

        <div style={{ padding: '6px 12px 10px' }}>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('open-command-palette'))}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px',
              padding: '8px 11px',
              borderRadius: '10px',
              border: '1px solid rgba(255,255,255,0.16)',
              background: 'rgba(255,255,255,0.08)',
              color: 'rgba(255,255,255,0.86)',
              fontSize: '12.5px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px' }}>
              <Search size={14} /> Buscar en todo...
            </span>
            <kbd
              style={{
                padding: '1px 6px',
                borderRadius: '5px',
                background: 'rgba(0,0,0,0.28)',
                border: '1px solid rgba(255,255,255,0.18)',
                fontSize: '10px',
                fontWeight: 800,
                color: 'rgba(255,255,255,0.9)',
              }}
            >
              Ctrl+K
            </kbd>
          </button>
        </div>

        <nav className="sidebar-nav">
          {filteredItems.map((item, i) => {
            if ('section' in item && !('key' in item)) {
              return (
                <div key={`section-${i}`} className="nav-section-label">
                  {item.section}
                </div>
              );
            }

            if (!('key' in item) || !item.href) return null;

            const Icon = iconMap[item.icon || ''];
            const [hrefPath, hrefQuery] = item.href.split('?');
            const expectedServicio = hrefQuery ? new URLSearchParams(hrefQuery).get('servicio') : null;
            const isActive = expectedServicio
              ? pathname === hrefPath && (activeServicio || 'similitud') === expectedServicio
              : item.href === '/'
                ? pathname === '/'
                : pathname === hrefPath || (hrefPath !== '/solicitar' && pathname.startsWith(hrefPath));

            return (
              <Link
                key={item.key}
                href={item.href}
                className={`nav-item ${isActive ? 'active' : ''}`}
              >
                {Icon && <Icon size={18} />}
                <span>{item.label}</span>
                {'badge' in item && Boolean((item as any).badge) && (
                  <span className="nav-badge">{String((item as any).badge)}</span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* User footer */}
        <div style={{
          padding: '12px 16px', borderTop: '1px solid rgba(255, 255, 255, 0.08)',
          position: 'relative',
        }}>
          <div
            onClick={() => setShowUserMenu(!showUserMenu)}
            style={{
              display: 'flex', alignItems: 'center', gap: '10px',
              padding: '8px 10px', borderRadius: 'var(--radius-md)',
              cursor: 'pointer', transition: 'background 0.15s',
              background: showUserMenu ? 'rgba(255, 255, 255, 0.10)' : 'transparent',
            }}
            onMouseEnter={e => (e.currentTarget.style.background = 'rgba(255, 255, 255, 0.08)')}
            onMouseLeave={e => { if (!showUserMenu) e.currentTarget.style.background = 'transparent'; }}
          >
            {profile?.avatar_url ? (
              <img
                src={profile.avatar_url}
                alt={profile.full_name || 'Mi foto'}
                style={{
                  width: '34px', height: '34px', borderRadius: '10px',
                  objectFit: 'cover', flexShrink: 0,
                  border: '1.5px solid rgba(134, 239, 172, 0.85)',
                }}
              />
            ) : (
              <div style={{
                width: '34px', height: '34px', borderRadius: '10px',
                background: profile
                  ? `linear-gradient(135deg, ${ROLE_COLORS[profile.role] || '#78909C'}, ${ROLE_COLORS[profile.role] || '#78909C'}aa)`
                  : 'linear-gradient(135deg, #09843B, #0aa64d)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: 'white', fontSize: '14px', fontWeight: 700, flexShrink: 0,
              }}>
                {(profile?.full_name || profile?.email || user?.email || '?').substring(0, 2).toUpperCase()}
              </div>
            )}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: '13px', fontWeight: 600, color: 'rgba(255, 255, 255, 0.92)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {profile?.full_name || user?.email?.split('@')[0] || 'Usuario'}
              </div>
              <div style={{
                fontSize: '10px', fontWeight: 700,
                color: '#86EFAC',
                textTransform: 'uppercase', letterSpacing: '0.3px',
              }}>
                {profile ? (ROLE_LABELS[profile.role] || profile.role) : 'Cargando...'}
              </div>
            </div>
            <ChevronDown size={14} color="rgba(255, 255, 255, 0.6)" style={{
              transition: 'transform 0.2s',
              transform: showUserMenu ? 'rotate(180deg)' : 'none',
            }} />
          </div>

          {showUserMenu && (
            <div style={{
              position: 'absolute', bottom: '100%', left: '12px', right: '12px',
              background: 'white', borderRadius: 'var(--radius-lg)',
              boxShadow: '0 -8px 32px rgba(0,0,0,0.12)',
              border: '1px solid var(--gray-100)', overflow: 'hidden',
              marginBottom: '4px', zIndex: 50,
            }}>
              <div style={{ padding: '12px 14px', borderBottom: '1px solid var(--gray-50)' }}>
                <div style={{ fontSize: '12px', color: 'var(--gray-400)', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {profile?.email || user?.email || ''}
                </div>
              </div>
              <Link
                href="/perfil"
                onClick={() => setShowUserMenu(false)}
                style={{
                  width: '100%', display: 'flex', alignItems: 'center', gap: '8px',
                  padding: '10px 14px', background: 'none',
                  borderBottom: '1px solid var(--gray-50)',
                  cursor: 'pointer', fontSize: '13px', fontWeight: 700,
                  color: '#065F46', textDecoration: 'none', transition: 'background 0.15s',
                }}
                onMouseEnter={e => (e.currentTarget.style.background = '#ECFDF5')}
                onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
              >
                <Camera size={16} color="#09843B" /> Mi Perfil y Subir Foto
              </Link>
              <button
                onClick={() => {
                  setShowUserMenu(false);
                  setPwdError('');
                  setPwdSuccess(false);
                  setNewPassword('');
                  setConfirmPassword('');
                  setShowPwdModal(true);
                }}
                style={{
                  width: '100%', display: 'flex', alignItems: 'center', gap: '8px',
                  padding: '10px 14px', background: 'none', border: 'none',
                  borderBottom: '1px solid var(--gray-50)',
                  cursor: 'pointer', fontSize: '13px', fontWeight: 600,
                  color: 'var(--gray-700)', transition: 'background 0.15s',
                }}
                onMouseEnter={e => (e.currentTarget.style.background = 'var(--gray-50)')}
                onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
              >
                <KeyRound size={16} color="var(--primary)" /> Cambiar contraseña
              </button>
              <button
                onClick={signOut}
                style={{
                  width: '100%', display: 'flex', alignItems: 'center', gap: '8px',
                  padding: '10px 14px', background: 'none', border: 'none',
                  cursor: 'pointer', fontSize: '13px', fontWeight: 600,
                  color: '#E53935', transition: 'background 0.15s',
                }}
                onMouseEnter={e => (e.currentTarget.style.background = '#FFEBEE')}
                onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
              >
                <LogOut size={16} /> Cerrar Sesión
              </button>
            </div>
          )}
        </div>
      </aside>

      {showPwdModal && (
        <div className="modal-overlay" onClick={() => setShowPwdModal(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '420px' }}>
            <div className="modal-header">
              <h3>Cambiar mi contraseña</h3>
              <button className="btn btn-ghost btn-icon" onClick={() => setShowPwdModal(false)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handlePasswordChange}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                {pwdError && (
                  <div style={{ padding: '8px 12px', background: '#FFEBEE', borderRadius: 'var(--radius-md)', fontSize: '13px', color: '#E53935', fontWeight: 500 }}>
                    {pwdError}
                  </div>
                )}
                {pwdSuccess && (
                  <div style={{ padding: '8px 12px', background: '#E8F5E9', borderRadius: 'var(--radius-md)', fontSize: '13px', color: '#2E7D32', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Check size={16} /> Contraseña actualizada exitosamente.
                  </div>
                )}
                <div className="form-group">
                  <label className="form-label">Nueva contraseña *</label>
                  <input
                    type="password"
                    className="form-input"
                    value={newPassword}
                    onChange={e => setNewPassword(e.target.value)}
                    placeholder="Mínimo 6 caracteres"
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Confirmar nueva contraseña *</label>
                  <input
                    type="password"
                    className="form-input"
                    value={confirmPassword}
                    onChange={e => setConfirmPassword(e.target.value)}
                    placeholder="Repite la contraseña"
                    required
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setShowPwdModal(false)}>
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary" disabled={pwdSaving}>
                  {pwdSaving ? 'Guardando...' : 'Actualizar contraseña'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
