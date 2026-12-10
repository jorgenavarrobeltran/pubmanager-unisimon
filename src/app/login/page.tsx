'use client';

import { useState, type FormEvent } from 'react';
import {
  Lock,
  User,
  Eye,
  EyeOff,
  GraduationCap,
  Users,
  Building2,
  ShieldCheck,
  Moon,
  Sun,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { writeClientSessionStamp } from '@/lib/sessionTimeoutPolicy';
import { useSigedTheme } from '@/lib/sigedTheme';
import SigedLogo from '@/components/SigedLogo';
import {
  Alert,
  AlertDescription,
  Button,
  Card,
  Input,
  Label,
  Tabs,
  TabsList,
  TabsTrigger,
} from '@/components/ui/metrik-patterns';

type ProfileTab = 'docente' | 'equipo' | 'facultad';

const TAB_HINTS: Record<
  ProfileTab,
  { label: string; placeholder: string; pwdHint: string; helpText: string }
> = {
  docente: {
    label: 'Número de Cédula o Correo Institucional',
    placeholder: 'Ej: 32754662 o tu.correo@unisimon.edu.co',
    pwdHint: 'Tu cédula (sin puntos) o tu clave personal',
    helpText:
      'Ingresa con tu número de cédula como usuario y contraseña inicial para consultar tus publicaciones, APC, traducciones, libros, mentorías y certificados.',
  },
  equipo: {
    label: 'Cédula, Usuario o Correo del Equipo Editorial',
    placeholder: 'Ej: juan.pinerez, 1140838199 o correo@unisimon.edu.co',
    pwdHint: 'Tu cédula o contraseña asignada',
    helpText:
      'Acceso para Jefatura, Coordinación, Coeditores de Revistas, Gestores por Facultad, Apoyo Editorial y Editores en Jefe.',
  },
  facultad: {
    label: 'Usuario o Código de Facultad / Departamento',
    placeholder: 'Ej: salud, ingenierias, juridicas, basicas, administracion, humanas',
    pwdHint: 'Código institucional de facultad (ej: 340204)',
    helpText:
      'Panel ejecutivo consolidado por Decanatura / Dirección con métricas de todos sus docentes, inversión APC, traducciones, Scopus y comparativo interanual.',
  },
};

export default function LoginPage() {
  const { isDark, toggleTheme } = useSigedTheme();
  const [profileTab, setProfileTab] = useState<ProfileTab>('docente');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [timedOutBanner] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('reason') === 'timeout';
  });

  const handleLogin = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const res = await fetch('/api/public/unified-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: identifier.trim(),
          password: password.trim(),
        }),
      });

      const payload = await res.json();
      if (!res.ok || !payload?.ok) {
        setLoading(false);
        setError(payload?.error || 'Usuario/cédula o contraseña incorrectos');
        return;
      }

      const supabase = createClient();
      // Clear any corrupted/expired local session state before establishing the new session
      await supabase.auth.signOut({ scope: 'local' }).catch(() => null);

      const { error: authError } = await supabase.auth.signInWithPassword({
        email: payload.resolvedEmail,
        password: payload.authPassword,
      });

      if (authError) {
        setLoading(false);
        setError('No se pudo establecer la sesión. Verifica tus credenciales.');
        return;
      }

      // Registrar inicio fresco de sesión para política institucional de cierre por inactividad (45m) / jornada (10h)
      writeClientSessionStamp(Date.now(), true);

      // Hard navigation guarantees fresh SSR cookies reach Vercel Middleware without RSC router.refresh() race
      window.location.assign(payload.redirectTo || '/mi-panel');
    } catch {
      setLoading(false);
      setError('Error de conexión al iniciar sesión.');
    }
  };

  const hint = TAB_HINTS[profileTab];

  return (
    <div className="metrik-scope relative min-h-[100dvh] bg-bg text-fg font-sans flex items-center justify-center p-4">
      <div className="fixed top-3.5 right-3.5 z-sticky">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={toggleTheme}
          aria-label={isDark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
          leftIcon={
            isDark ? (
              <Sun className="size-3.5 text-warning" aria-hidden="true" />
            ) : (
              <Moon className="size-3.5 text-fg-muted" aria-hidden="true" />
            )
          }
          className="h-8 px-2.5 text-xs bg-surface"
        >
          {isDark ? 'Tema claro' : 'Tema oscuro'}
        </Button>
      </div>
      <div className="w-full max-w-md min-w-0 space-y-6">
        {/* Bloque oficial de marca institucional — docs/LOGO-MANIFEST.md */}
        <div className="text-center space-y-1">
          <SigedLogo
            className="size-16 mx-auto mb-3.5 shadow-sm"
            title="SIGED — Universidad Simón Bolívar"
          />
          <h1 className="font-display text-2xl sm:text-[27px] font-extrabold tracking-tight text-fg">
            SIGED
          </h1>
          <p className="text-xs sm:text-[13px] font-medium text-fg-muted">
            Sistema de Gestión Editorial de Libros y Revistas Científicas · Universidad Simón Bolívar
          </p>
        </div>

        {/* Tarjeta de inicio de sesión */}
        <Card className="w-full max-w-md rounded-xl p-5 sm:p-8 shadow-sm">
          <Tabs
            value={profileTab}
            onValueChange={(next) => {
              setProfileTab(next as ProfileTab);
              setError('');
            }}
            className="space-y-4"
          >
            <TabsList variant="pill" className="grid w-full grid-cols-3 p-1">
              <TabsTrigger value="docente" className="gap-1.5 px-1.5 text-xs">
                <GraduationCap
                  className="hidden min-[380px]:inline-block size-3.5 shrink-0"
                  aria-hidden="true"
                />
                <span>Docente</span>
              </TabsTrigger>
              <TabsTrigger value="equipo" className="gap-1.5 px-1.5 text-xs">
                <Users
                  className="hidden min-[380px]:inline-block size-3.5 shrink-0"
                  aria-hidden="true"
                />
                <span>Equipo Pub.</span>
              </TabsTrigger>
              <TabsTrigger value="facultad" className="gap-1.5 px-1.5 text-xs">
                <Building2
                  className="hidden min-[380px]:inline-block size-3.5 shrink-0"
                  aria-hidden="true"
                />
                <span>Facultad</span>
              </TabsTrigger>
            </TabsList>

            <p className="rounded-lg border border-border bg-surface-muted/60 px-3 py-2.5 text-xs leading-relaxed text-fg-muted">
              {hint.helpText}
            </p>
          </Tabs>

          {timedOutBanner && !error ? (
            <Alert tone="info" className="mt-4">
              <AlertDescription>
                Tu sesión anterior se cerró automáticamente por inactividad para proteger tu cuenta y los recursos del servidor.
              </AlertDescription>
            </Alert>
          ) : null}

          {error ? (
            <Alert tone="danger" className="mt-4">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          <form onSubmit={handleLogin} className="mt-4 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="login-identifier" required>
                {hint.label}
              </Label>
              <div className="relative flex items-center">
                <User
                  className="pointer-events-none absolute left-3 size-4 text-fg-subtle"
                  aria-hidden="true"
                />
                <Input
                  id="login-identifier"
                  type="text"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={hint.placeholder}
                  required
                  autoFocus
                  autoComplete="username"
                  state={error ? 'error' : 'default'}
                  className="pl-9"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="login-password" required>
                Contraseña
              </Label>
              <div className="relative flex items-center">
                <Lock
                  className="pointer-events-none absolute left-3 size-4 text-fg-subtle"
                  aria-hidden="true"
                />
                <Input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={hint.pwdHint}
                  required
                  autoComplete="current-password"
                  state={error ? 'error' : 'default'}
                  className="pl-9 pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  className="absolute right-2 inline-flex size-7 items-center justify-center rounded-md text-fg-subtle transition-colors duration-fast hover:bg-surface-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {showPassword ? (
                    <EyeOff className="size-4" aria-hidden="true" />
                  ) : (
                    <Eye className="size-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <Button
              type="submit"
              variant="primary"
              className="w-full"
              loading={loading}
              disabled={loading || !identifier.trim() || !password.trim()}
            >
              {loading ? 'Verificando acceso...' : 'Ingresar a Mi Panel 360°'}
            </Button>
          </form>

          {/* Aviso de autenticación obligatoria */}
          <div className="mt-5 pt-4 border-t border-border flex items-start gap-2.5 text-left">
            <ShieldCheck
              className="size-4 shrink-0 text-primary mt-0.5"
              aria-hidden="true"
            />
            <p className="text-xs leading-relaxed text-fg-muted">
              <strong className="font-semibold text-fg">
                Inicio de sesión obligatorio para todo trámite:
              </strong>{' '}
              Similitud, Traducción ENAGO, Pago APC, Evaluación de Revista y Solicitud de
              Certificados Minciencias se gestionan autenticándote con tu cédula o usuario
              institucional.
            </p>
          </div>
        </Card>

        <p className="text-center text-xs text-fg-subtle tabular-nums">
          © {new Date().getFullYear()} Universidad Simón Bolívar — Departamento de Publicaciones
        </p>
      </div>
    </div>
  );
}
