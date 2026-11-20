'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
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
  KeyRound,
  X,
  Check,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import { useState } from 'react';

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
};

// module key must match the key in AuthContext ACCESS_MATRIX
const NAV_ITEMS = [
  { section: 'Principal' },
  { key: 'dashboard', label: 'Dashboard', icon: 'LayoutDashboard', href: '/', module: 'dashboard' },
  { key: 'planner', label: 'Planificador', icon: 'ClipboardList', href: '/planner', module: 'planner' },
  { section: 'Gestión Editorial' },
  { key: 'articulos', label: 'Trazabilidad Artículos', icon: 'GitBranch', href: '/articulos', module: 'articulos' },
  { key: 'journals', label: 'Revistas', icon: 'BookOpen', href: '/journals', module: 'journals' },
  { key: 'books', label: 'Libros', icon: 'Library', href: '/books', module: 'books' },
  { key: 'apc', label: 'Pagos APC', icon: 'Receipt', href: '/apc', module: 'apc' },
  { key: 'traducciones', label: 'Traducciones', icon: 'Languages', href: '/traducciones', module: 'traducciones' },
  { key: 'mentorias', label: 'Mentorías', icon: 'Handshake', href: '/mentorias', module: 'mentorias' },
  { key: 'jornadas', label: 'Jornadas Capacitación', icon: 'Presentation', href: '/jornadas', module: 'jornadas' },
  { key: 'editors-school', label: 'Escuela de Editores', icon: 'GraduationCap', href: '/editors-school', module: 'editors-school' },
  { key: 'team', label: 'Equipo', icon: 'Users', href: '/team', module: 'team' },
  { section: 'Administración' },
  { key: 'finances', label: 'Finanzas', icon: 'DollarSign', href: '/finances', module: 'finances' },
  { key: 'certificates', label: 'Certificados', icon: 'Award', href: '/certificates', module: 'certificates' },
  { key: 'policies', label: 'Políticas', icon: 'FileText', href: '/policies', module: 'policies' },
  { section: 'Reportes' },
  { key: 'reports', label: 'Informes', icon: 'BarChart3', href: '/reports', module: 'reports' },
  { key: 'settings', label: 'Configuración', icon: 'Settings', href: '/settings', module: 'settings' },
];

const ROLE_LABELS: Record<string, string> = {
  admin: 'Administrador',
  director: 'Vista Ejecutiva',
  coord_proyectos: 'Coord. de Proyectos',
  gestor_firmas: 'Firmas Vicerrectoría',
  editor_libros: 'Gestora Editorial',
  editor_revista: 'Coeditor(a) Revista',
  editor_jefe: 'Editor(a) en Jefe',
  coord_libros: 'Coord. de Libros',
  mentor: 'Mentor(a)',
  asistente: 'Apoyo Editorial',
  investigador: 'Investigador(a)',
};

const ROLE_COLORS: Record<string, string> = {
  admin: '#E53935',
  director: '#7B1FA2',
  coord_proyectos: '#00838F',
  gestor_firmas: '#AD1457',
  editor_libros: '#00897B',
  editor_revista: '#1565C0',
  editor_jefe: '#2E7D32',
  coord_libros: '#F57C00',
  mentor: '#0277BD',
  asistente: '#546E7A',
  investigador: '#09843B',
};

export default function Sidebar() {
  const pathname = usePathname();
  const { user, profile, hasAccess, signOut, loading } = useAuth();
  const [showUserMenu, setShowUserMenu] = useState(false);

  // Password change modal
  const [showPwdModal, setShowPwdModal] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdError, setPwdError] = useState('');
  const [pwdSuccess, setPwdSuccess] = useState(false);

  // Filter nav items strictly based on role — never flash unauthorized modules while loading
  const visibleItems = NAV_ITEMS.filter(item => {
    if ('section' in item && !('key' in item)) return true;
    if (loading || !profile) return 'key' in item && item.key === 'dashboard';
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
    const { error } = await supabase.auth.updateUser({ password: newPassword });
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
      <aside className="sidebar">
        <div className="sidebar-header">
          <div className="sidebar-logo">PM</div>
          <div className="sidebar-title">
            <h1>PubManager</h1>
            <span>Universidad Simón Bolívar</span>
          </div>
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
            const isActive =
              item.href === '/'
                ? pathname === '/'
                : pathname.startsWith(item.href);

            return (
              <Link
                key={item.key}
                href={item.href}
                className={`nav-item ${isActive ? 'active' : ''}`}
              >
                {Icon && <Icon size={20} />}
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
          padding: '12px 16px', borderTop: '1px solid var(--gray-100)',
          position: 'relative',
        }}>
          <div
            onClick={() => setShowUserMenu(!showUserMenu)}
            style={{
              display: 'flex', alignItems: 'center', gap: '10px',
              padding: '8px 10px', borderRadius: 'var(--radius-md)',
              cursor: 'pointer', transition: 'background 0.15s',
              background: showUserMenu ? 'var(--gray-50)' : 'transparent',
            }}
            onMouseEnter={e => (e.currentTarget.style.background = 'var(--gray-50)')}
            onMouseLeave={e => { if (!showUserMenu) e.currentTarget.style.background = 'transparent'; }}
          >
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
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--gray-800)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {profile?.full_name || user?.email?.split('@')[0] || 'Usuario'}
              </div>
              <div style={{
                fontSize: '10px', fontWeight: 600,
                color: profile ? (ROLE_COLORS[profile.role] || '#78909C') : '#09843B',
                textTransform: 'uppercase', letterSpacing: '0.3px',
              }}>
                {profile ? (ROLE_LABELS[profile.role] || profile.role) : 'Cargando...'}
              </div>
            </div>
            <ChevronDown size={14} color="var(--gray-400)" style={{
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
