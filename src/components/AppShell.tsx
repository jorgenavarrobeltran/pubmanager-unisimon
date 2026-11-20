'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ShieldAlert, LogOut } from 'lucide-react';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import Sidebar from '@/components/Sidebar';
import AIChatWidget from '@/components/AIChatWidget';

function resolveModuleFromPath(pathname: string): string | null {
  if (pathname === '/') return 'dashboard';
  if (pathname.startsWith('/articulos')) return 'articulos';
  if (pathname.startsWith('/planner')) return 'planner';
  if (pathname.startsWith('/journals')) return 'journals';
  if (pathname.startsWith('/books')) return 'books';
  if (pathname.startsWith('/apc')) return 'apc';
  if (pathname.startsWith('/traducciones')) return 'traducciones';
  if (pathname.startsWith('/mentorias')) return 'mentorias';
  if (pathname.startsWith('/jornadas')) return 'jornadas';
  if (pathname.startsWith('/editors-school')) return 'editors-school';
  if (pathname.startsWith('/team')) return 'team';
  if (pathname.startsWith('/finances')) return 'finances';
  if (pathname.startsWith('/certificates')) return 'certificates';
  if (pathname.startsWith('/policies')) return 'policies';
  if (pathname.startsWith('/reports')) return 'reports';
  if (pathname.startsWith('/settings')) return 'settings';
  return null;
}

function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { profile, loading, hasAccess, signOut } = useAuth();

  if (loading) {
    return (
      <div className="app-layout">
        <Sidebar />
        <main className="main-content" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '80vh' }}>
          <p style={{ color: 'var(--gray-500)', fontSize: '14px' }}>Verificando permisos...</p>
        </main>
      </div>
    );
  }

  // Deactivated or missing profile check
  if (profile && profile.active === false) {
    return (
      <div style={{
        minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: 'var(--gray-50)', padding: '24px',
      }}>
        <div className="card" style={{ maxWidth: '440px', width: '100%', textAlign: 'center', padding: '36px 28px' }}>
          <ShieldAlert size={48} color="#E53935" style={{ margin: '0 auto 16px' }} />
          <h2 style={{ fontSize: '20px', fontWeight: 700, color: 'var(--gray-900)', marginBottom: '8px' }}>
            Cuenta inactiva
          </h2>
          <p style={{ fontSize: '14px', color: 'var(--gray-500)', marginBottom: '24px', lineHeight: 1.6 }}>
            Tu cuenta se encuentra temporalmente desactivada. Comunícate con la Jefatura del Departamento de Publicaciones para habilitar el acceso.
          </p>
          <button className="btn btn-primary" onClick={signOut} style={{ width: '100%', justifyContent: 'center' }}>
            <LogOut size={16} /> Cerrar sesión
          </button>
        </div>
      </div>
    );
  }

  const requiredModule = resolveModuleFromPath(pathname);
  if (profile?.role === 'investigador' && pathname === '/') {
    if (typeof window !== 'undefined') {
      window.location.replace('/articulos');
    }
    return null;
  }
  const journalMatch = pathname.match(/^\/journals\/([^/]+)/);
  const journalSubId = journalMatch ? journalMatch[1] : null;

  const isOtherJournalBlocked =
    profile?.role === 'editor_jefe' &&
    Boolean(journalSubId) &&
    Boolean(profile.journal_id) &&
    journalSubId !== profile.journal_id;

  const isDenied =
    (requiredModule !== null && !hasAccess(requiredModule)) ||
    isOtherJournalBlocked;

  return (
    <div className="app-layout">
      <Sidebar />
      <main className="main-content">
        {isDenied ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '75vh', padding: '24px' }}>
            <div className="card" style={{ maxWidth: '460px', width: '100%', textAlign: 'center', padding: '36px 28px' }}>
              <ShieldAlert size={48} color="#F57C00" style={{ margin: '0 auto 16px' }} />
              <h2 style={{ fontSize: '20px', fontWeight: 700, color: 'var(--gray-900)', marginBottom: '8px' }}>
                Acceso restringido
              </h2>
              <p style={{ fontSize: '14px', color: 'var(--gray-500)', marginBottom: '24px', lineHeight: 1.6 }}>
                Tu perfil actual no incluye acceso a este módulo. Si requieres habilitarlo, contacta al administrador de PubManager.
              </p>
              <Link href="/" className="btn btn-primary" style={{ justifyContent: 'center' }}>
                Volver al Dashboard
              </Link>
            </div>
          </div>
        ) : (
          children
        )}
      </main>
      {profile?.role === 'admin' && <AIChatWidget />}
    </div>
  );
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isStandalonePublicPage =
    pathname.startsWith('/login') ||
    pathname.startsWith('/solicitar-certificado') ||
    pathname.startsWith('/portal-investigador') ||
    pathname.startsWith('/verificar-revista') ||
    pathname.startsWith('/verificar');

  return (
    <AuthProvider>
      {isStandalonePublicPage ? children : <ProtectedLayout>{children}</ProtectedLayout>}
    </AuthProvider>
  );
}
