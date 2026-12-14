'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ShieldAlert, LogOut } from 'lucide-react';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import Sidebar from '@/components/Sidebar';
import AIChatWidget from '@/components/AIChatWidget';
import GlobalCommandPalette from '@/components/GlobalCommandPalette';
import NotificationBellBar from '@/components/NotificationBellBar';
import MobileBottomDock from '@/components/MobileBottomDock';
import PrivacyConsentGateModal from '@/components/PrivacyConsentGateModal';
import { shouldEnforcePrivacyConsent } from '@/lib/privacyPolicyMaster';
import { fetchAndCacheJson, readInstantClientCache } from '@/lib/clientFastCache';
import {
  Button,
  Card,
  CardContent,
  Spinner,
  cn,
} from '@/components/ui/metrik-patterns';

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
  if (pathname.startsWith('/auditoria-retorno')) return 'auditoria-retorno';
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

function ProtectedLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { user, profile, loading, hasAccess, signOut, refreshProfile } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);

  const requiresPrivacyConsent = Boolean(
    profile &&
      profile.active !== false &&
      shouldEnforcePrivacyConsent({
        email: profile.email,
        acceptedVersion: profile.privacy_policy_version,
      })
  );

  // Idle background warmup of PostgreSQL SWR caches for heavy modules so navigation opens in 0 ms
  useEffect(() => {
    if (loading || !profile || !user || profile.active === false || requiresPrivacyConsent) return;
    const uid = profile.id || user.id;
    const timer = setTimeout(() => {
      const warmQueue: Array<[string, string]> = [];
      if (hasAccess('dashboard') && !readInstantClientCache(`command-center:${uid}`)) {
        warmQueue.push([`command-center:${uid}`, '/api/command-center']);
      }
      if (
        (hasAccess('team') || hasAccess('mi-panel')) &&
        !['investigador', 'director'].includes(profile.role) &&
        !readInstantClientCache(`team-360:main:${uid}`)
      ) {
        warmQueue.push([`team-360:main:${uid}`, '/api/team-360']);
      }
      if (hasAccess('docentes') && !readInstantClientCache('docentes-360')) {
        warmQueue.push(['docentes-360', '/api/docentes']);
      }
      if (hasAccess('scopus') && !readInstantClientCache('scopus-catalog')) {
        warmQueue.push(['scopus-catalog', '/api/scopus-catalog']);
      }
      if (
        hasAccess('reports') &&
        profile.role !== 'coord_proyectos' &&
        !readInstantClientCache(`exec-intel:${uid}`)
      ) {
        warmQueue.push([`exec-intel:${uid}`, '/api/executive-intelligence']);
      }
      if (
        hasAccess('editors-school') &&
        !readInstantClientCache('cloud-store:editors-school')
      ) {
        warmQueue.push(['cloud-store:editors-school', '/api/cloud-store?module=editors-school']);
      }

      (async () => {
        for (const [key, url] of warmQueue) {
          await fetchAndCacheJson(key, url).catch(() => null);
        }
      })();
    }, 650);

    return () => clearTimeout(timer);
  }, [loading, profile, user, hasAccess, requiresPrivacyConsent]);

  // Only external QR verification (/verificar/[code]) renders standalone when unauthenticated
  const isPublicQrVerify = pathname === '/verificar' || pathname.startsWith('/verificar/');

  if (!loading && !user && isPublicQrVerify) {
    return <>{children}</>;
  }

  if (loading) {
    return (
      <div className={cn('app-layout', sidebarCollapsed && 'sidebar-is-collapsed')}>
        <Sidebar
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        />
        {mobileMenuOpen ? (
          <div
            className="sidebar-backdrop"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
        ) : null}
        <main className="main-content metrik-scope bg-bg text-fg flex items-center justify-center min-h-[80dvh] p-6">
          <Card className="w-full max-w-xs rounded-xl">
            <CardContent className="pt-7 pb-6 px-6 flex flex-col items-center justify-center gap-3 text-center">
              <Spinner size="lg" label="Verificando permisos" />
              <p className="text-sm font-medium text-fg-muted">
                Verificando permisos...
              </p>
            </CardContent>
          </Card>
        </main>
      </div>
    );
  }

  if (profile && profile.active === false) {
    return (
      <div className="metrik-scope min-h-[100dvh] bg-bg text-fg flex items-center justify-center p-6">
        <Card className="w-full max-w-md rounded-xl shadow-sm">
          <CardContent className="pt-8 pb-7 px-7 flex flex-col items-center text-center">
            <div className="size-12 rounded-full bg-danger-soft text-danger flex items-center justify-center mb-4">
              <ShieldAlert className="size-6" aria-hidden="true" />
            </div>
            <h2 className="font-display text-xl font-bold text-fg tracking-tight mb-2">
              Cuenta inactiva
            </h2>
            <p className="text-sm text-fg-muted leading-relaxed mb-6">
              Tu cuenta se encuentra temporalmente desactivada. Comunícate con la Jefatura del Departamento de Publicaciones para habilitar el acceso.
            </p>
            <Button
              type="button"
              variant="primary"
              fullWidth
              leftIcon={<LogOut className="size-4" aria-hidden="true" />}
              onClick={() => {
                void signOut();
              }}
            >
              Cerrar sesión
            </Button>
          </CardContent>
        </Card>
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

  const isDirectorJournalProfileBlocked =
    profile?.role === 'director' && Boolean(journalSubId);

  const isJournalEvaluatorBlocked = false;

  const isNatalyDirector =
    (profile?.email || '').toLowerCase().trim() === 'nataly.galan@unisimon.edu.co';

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

  const isDenied =
    !effectiveAccess ||
    isOtherJournalBlocked ||
    isDirectorJournalProfileBlocked ||
    isJournalEvaluatorBlocked;

  return (
    <div className={cn('app-layout', sidebarCollapsed && 'sidebar-is-collapsed')}>
      <Sidebar
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
      />
      {mobileMenuOpen ? (
        <div
          className="sidebar-backdrop"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      ) : null}
      <main className="main-content">
        <NotificationBellBar onOpenMobileMenu={() => setMobileMenuOpen(true)} />
        {requiresPrivacyConsent && profile ? (
          <div className="metrik-scope min-h-[75dvh] p-6" aria-hidden="true" />
        ) : isDenied ? (
          <div className="metrik-scope flex items-center justify-center min-h-[75dvh] p-6">
            <Card className="w-full max-w-md rounded-xl shadow-sm">
              <CardContent className="pt-8 pb-7 px-7 flex flex-col items-center text-center">
                <div className="size-12 rounded-full bg-warning-soft text-warning flex items-center justify-center mb-4">
                  <ShieldAlert className="size-6" aria-hidden="true" />
                </div>
                <h2 className="font-display text-xl font-bold text-fg tracking-tight mb-2">
                  Acceso restringido
                </h2>
                <p className="text-sm text-fg-muted leading-relaxed mb-6">
                  Tu perfil actual no incluye acceso a este módulo interno. Puedes regresar a tu panel personalizado.
                </p>
                <Button asChild variant="primary" fullWidth>
                  <Link
                    href={
                      isDirectorJournalProfileBlocked
                        ? '/journals'
                        : hasAccess('mi-panel')
                          ? '/mi-panel'
                          : hasAccess('scopus') && !hasAccess('articulos')
                            ? '/scopus'
                            : hasAccess('articulos')
                              ? '/articulos'
                              : '/verificar-revista'
                    }
                    className="no-underline"
                  >
                    {isDirectorJournalProfileBlocked
                      ? 'Volver a vista general de Revistas'
                      : hasAccess('mi-panel')
                        ? 'Ir a Mi Panel 360°'
                        : hasAccess('scopus') && !hasAccess('articulos')
                          ? 'Ir a Producción Scopus'
                          : hasAccess('articulos')
                            ? 'Ir a Expedientes Artículos'
                            : 'Ir a Verificador de Revistas'}
                  </Link>
                </Button>
              </CardContent>
            </Card>
          </div>
        ) : (
          children
        )}
      </main>
      <MobileBottomDock onOpenMenu={() => setMobileMenuOpen(true)} />
      <GlobalCommandPalette />
      {requiresPrivacyConsent && profile ? (
        <PrivacyConsentGateModal
          profile={profile}
          onAccepted={refreshProfile}
          onDeclineSignOut={signOut}
        />
      ) : null}
      {profile?.role === 'admin' &&
      !requiresPrivacyConsent &&
      (profile?.email || '').toLowerCase().trim() === 'jorge.navarro@unisimon.edu.co' ? (
        <AIChatWidget />
      ) : null}
    </div>
  );
}

export default function AppShell({ children }: { children: ReactNode }) {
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
