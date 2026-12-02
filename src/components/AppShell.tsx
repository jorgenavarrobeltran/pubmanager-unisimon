'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ShieldAlert, LogOut } from 'lucide-react';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import Sidebar from '@/components/Sidebar';
import AIChatWidget from '@/components/AIChatWidget';
import GlobalCommandPalette from '@/components/GlobalCommandPalette';
import NotificationBellBar from '@/components/NotificationBellBar';
import { fetchAndCacheJson, readInstantClientCache } from '@/lib/clientFastCache';

function resolveModuleFromPath(pathname: string): string | null {
  if (pathname === '/') return 'dashboard';
  if (pathname.startsWith('/mi-panel')) return 'mi-panel';
  if (pathname.startsWith('/scopus')) return 'scopus';
  if (pathname.startsWith('/articulos')) return 'articulos';
  if (pathname.startsWith('/portal-investigador')) return 'articulos';
  if (pathname.startsWith('/verificar-revista')) return null;
  if (pathname.startsWith('/similitud')) return 'similitud';
  if (pathname.startsWith('/planner')) return 'planner';
  if (pathname.startsWith('/journals')) return 'journals';
  if (pathname.startsWith('/books')) return 'books';
  if (pathname.startsWith('/apc')) return 'apc';
  if (pathname.startsWith('/traducciones')) return 'traducciones';
  if (pathname.startsWith('/mentorias')) return 'mentorias';
  if (pathname.startsWith('/jornadas')) return 'jornadas';
  if (pathname.startsWith('/editors-school')) return 'editors-school';
  if (pathname.startsWith('/team')) return 'team';
  if (pathname.startsWith('/docentes')) return 'docentes';
  if (pathname.startsWith('/finances')) return 'finances';
  if (pathname.startsWith('/aprobaciones')) return 'aprobaciones';
  if (pathname.startsWith('/certificates')) return 'certificates';
  if (pathname.startsWith('/solicitar-certificado')) return 'solicitar-certificado';
  if (pathname.startsWith('/solicitar')) return 'solicitar';
  if (pathname.startsWith('/policies')) return 'policies';
  if (pathname.startsWith('/boletin')) return 'reports';
  if (pathname.startsWith('/reports')) return 'reports';
  if (pathname.startsWith('/settings')) return 'settings';
  return null;
}

function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, profile, loading, hasAccess, signOut } = useAuth();

  // Idle background warmup of PostgreSQL SWR caches for heavy modules so navigation opens in 0 ms
  useEffect(() => {
    if (loading || !profile || !user || profile.active === false) return;
    const uid = profile.id || user.id;
    const timer = setTimeout(() => {
      const warmQueue: Array<[string, string]> = [];
      if (hasAccess('dashboard') && !readInstantClientCache(`command-center:${uid}`)) {
        warmQueue.push([`command-center:${uid}`, '/api/command-center']);
      }
      if ((hasAccess('team') || hasAccess('mi-panel')) && !['investigador', 'director'].includes(profile.role) && !readInstantClientCache(`team-360:main:${uid}`)) {
        warmQueue.push([`team-360:main:${uid}`, '/api/team-360']);
      }
      if (hasAccess('docentes') && !readInstantClientCache('docentes-360')) {
        warmQueue.push(['docentes-360', '/api/docentes']);
      }
      if (hasAccess('scopus') && !readInstantClientCache('scopus-catalog')) {
        warmQueue.push(['scopus-catalog', '/api/scopus-catalog']);
      }
      if (hasAccess('reports') && profile.role !== 'coord_proyectos' && !readInstantClientCache(`exec-intel:${uid}`)) {
        warmQueue.push([`exec-intel:${uid}`, '/api/executive-intelligence']);
      }
      if (hasAccess('editors-school') && !readInstantClientCache('cloud-store:editors-school')) {
        warmQueue.push(['cloud-store:editors-school', '/api/cloud-store?module=editors-school']);
      }

      (async () => {
        for (const [key, url] of warmQueue) {
          await fetchAndCacheJson(key, url).catch(() => null);
        }
      })();
    }, 650);

    return () => clearTimeout(timer);
  }, [loading, profile, user, hasAccess]);

  // Only external QR verification (/verificar/[code]) renders standalone when unauthenticated
  const isPublicQrVerify = pathname === '/verificar' || pathname.startsWith('/verificar/');

  if (!loading && !user && isPublicQrVerify) {
    return <>{children}</>;
  }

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

  // Redirect roles without global Dashboard directly to Mi Panel 360° (or /articulos if Mi Panel is disabled)
  if (profile && pathname === '/' && !hasAccess('dashboard')) {
    const fallbackPath = hasAccess('mi-panel') ? '/mi-panel' : '/articulos';
    if (typeof window !== 'undefined') {
      window.location.replace(fallbackPath);
    }
    return null;
  }

  if (profile && pathname.startsWith('/mi-panel') && !hasAccess('mi-panel')) {
    if (typeof window !== 'undefined') {
      window.location.replace('/articulos');
    }
    return null;
  }

  const requiredModule = resolveModuleFromPath(pathname);
  const journalMatch = pathname.match(/^\/journals\/([^/]+)/);
  const journalSubId = journalMatch ? journalMatch[1] : null;

  const isOtherJournalBlocked =
    profile?.role === 'editor_jefe' &&
    Boolean(journalSubId) &&
    Boolean(profile.journal_id) &&
    journalSubId !== profile.journal_id;

  const isJournalEvaluatorBlocked =
    pathname.startsWith('/verificar-revista') && profile?.role === 'coord_proyectos';

  const isNatalyDirector = (profile?.email || '').toLowerCase().trim() === 'nataly.galan@unisimon.edu.co';

  // Allow any authenticated user to access /solicitar-certificado even if they also have /certificates,
  // and allow Dra. Nataly Galán (Directora de Investigación) to access /aprobaciones for ENAGO & APC VoBo
  const effectiveAccess =
    requiredModule === 'solicitar-certificado'
      ? Boolean(hasAccess('solicitar-certificado') || hasAccess('certificates'))
      : requiredModule === 'aprobaciones'
        ? Boolean(hasAccess('aprobaciones') || isNatalyDirector)
        : requiredModule !== null
          ? hasAccess(requiredModule)
          : true;

  const isDenied = !effectiveAccess || isOtherJournalBlocked || isJournalEvaluatorBlocked;

  return (
    <div className="app-layout">
      <Sidebar />
      <main className="main-content">
        <NotificationBellBar />
        {isDenied ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '75vh', padding: '24px' }}>
            <div className="card" style={{ maxWidth: '460px', width: '100%', textAlign: 'center', padding: '36px 28px' }}>
              <ShieldAlert size={48} color="#F57C00" style={{ margin: '0 auto 16px' }} />
              <h2 style={{ fontSize: '20px', fontWeight: 700, color: 'var(--gray-900)', marginBottom: '8px' }}>
                Acceso restringido
              </h2>
              <p style={{ fontSize: '14px', color: 'var(--gray-500)', marginBottom: '24px', lineHeight: 1.6 }}>
                Tu perfil actual no incluye acceso a este módulo interno. Puedes regresar a tu panel personalizado.
              </p>
              <Link href="/mi-panel" className="btn btn-primary" style={{ justifyContent: 'center' }}>
                Ir a Mi Panel 360°
              </Link>
            </div>
          </div>
        ) : (
          children
        )}
      </main>
      <GlobalCommandPalette />
      {profile?.role === 'admin' && <AIChatWidget />}
    </div>
  );
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isAlwaysStandalone =
    pathname.startsWith('/login') ||
    pathname.startsWith('/boletin-print');

  return (
    <AuthProvider>
      {isAlwaysStandalone ? children : <ProtectedLayout>{children}</ProtectedLayout>}
    </AuthProvider>
  );
}
