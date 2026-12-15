import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { normalizeAppRole, type Role } from '@/lib/roleAccessMatrix';
import {
  SIGED_ACTIVITY_COOKIE,
  SIGED_ACTIVITY_COOKIE_MAX_AGE_SEC,
  isSessionStampExpired,
  parseSessionStamp,
  serializeSessionStamp,
} from '@/lib/sessionTimeoutPolicy';

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  let user = null;
  try {
    const { data } = await supabase.auth.getUser();
    user = data?.user ?? null;
  } catch {
    // Transient network blip talking to Supabase Auth: fall back safely without crashing with HTTP 500
    user = null;
  }

  const pathname = request.nextUrl.pathname;
  // Todo trámite requiere iniciar sesión obligatoriamente.
  // Solo permanecen públicas: /login, /auth, /verificar/[code] (verificación externa de QR impreso en certificados),
  // /boletin-print y el endpoint de inicio de sesión unificado.
  const isPublicRoute =
    pathname.startsWith('/login') ||
    pathname.startsWith('/auth') ||
    pathname.startsWith('/verificar/') ||
    pathname === '/verificar' ||
    pathname.startsWith('/boletin-print') ||
    pathname.startsWith('/api/public/unified-login') ||
    pathname.startsWith('/api/public/verify-certificate') ||
    pathname === '/api/v1/metrik/openapi.json' ||
    (pathname.startsWith('/api/v1/metrik') &&
      (Boolean(request.headers.get('authorization')) || Boolean(request.headers.get('x-siged-api-key')))) ||
    (pathname.startsWith('/api/cron/') && Boolean(request.headers.get('authorization'))) ||
    (pathname.startsWith('/api/live-sync') && Boolean(request.headers.get('x-internal-sync')));

  // If not logged in and not on a public route, redirect to login
  if (!user && !isPublicRoute) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Debes iniciar sesión para realizar este trámite.' }, { status: 401 });
    }
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    return NextResponse.redirect(url);
  }

  // Control servidor de expiración de sesión por inactividad (45 min) o fin de jornada (10 h máx., evita sesiones abiertas de un día para otro)
  if (user && !isPublicRoute) {
    const nowMs = Date.now();
    const rawStamp = request.cookies.get(SIGED_ACTIVITY_COOKIE)?.value;
    const parsedStamp = parseSessionStamp(rawStamp);

    if (parsedStamp && isSessionStampExpired(parsedStamp, nowMs).expired) {
      await supabase.auth.signOut().catch(() => null);

      const expiredResponse = pathname.startsWith('/api/')
        ? NextResponse.json(
            { error: 'Sesión expirada automáticamente por inactividad. Inicia sesión nuevamente.' },
            { status: 401 }
          )
        : (() => {
            const url = request.nextUrl.clone();
            url.pathname = '/login';
            url.search = '?reason=timeout';
            return NextResponse.redirect(url);
          })();

      expiredResponse.cookies.delete(SIGED_ACTIVITY_COOKIE);
      for (const ck of request.cookies.getAll()) {
        if (ck.name.startsWith('sb-')) {
          expiredResponse.cookies.delete(ck.name);
        }
      }
      return expiredResponse;
    }

    // Inicializar o refrescar marca de actividad en navegaciones activas (no refrescar en llamadas pasivas de lectura de notificaciones)
    const isPassiveCheck = pathname === '/api/notifications' && request.method === 'GET';
    if (!parsedStamp || !isPassiveCheck) {
      const startMs = parsedStamp ? parsedStamp.sessionStartMs : nowMs;
      supabaseResponse.cookies.set(
        SIGED_ACTIVITY_COOKIE,
        serializeSessionStamp(nowMs, startMs),
        {
          path: '/',
          maxAge: SIGED_ACTIVITY_COOKIE_MAX_AGE_SEC,
          sameSite: 'lax',
          secure: request.nextUrl.protocol === 'https:',
        }
      );
    }
  }

  const rawMetaRole = (user?.app_metadata?.app_role || user?.user_metadata?.app_role) as
    | string
    | undefined;
  const metaAppRole: Role | null = rawMetaRole ? normalizeAppRole(rawMetaRole) : null;

  // Redirect legacy /portal-investigador to /solicitar for docentes / dir_biblioteca, or /articulos for staff
  if (user && pathname.startsWith('/portal-investigador')) {
    const url = request.nextUrl.clone();
    url.pathname =
      metaAppRole === 'investigador' || metaAppRole === 'dir_biblioteca'
        ? '/solicitar'
        : '/articulos';
    return NextResponse.redirect(url);
  }

  // If logged in and on login page, redirect to their personalized panel, articulos, or dashboard
  const rolesWithoutGlobalDashboard = new Set<Role>([
    'investigador',
    'decano_facultad',
    'gestor_firmas',
    'editor_jefe',
    'gestor_mentoria',
    'dir_biblioteca',
    'directora_metrik',
  ]);
  if (user && request.nextUrl.pathname.startsWith('/login')) {
    const url = request.nextUrl.clone();
    url.pathname =
      metaAppRole === 'coord_proyectos'
        ? '/articulos'
        : metaAppRole === 'apoyo_metrik'
          ? '/scopus'
          : metaAppRole && rolesWithoutGlobalDashboard.has(metaAppRole)
            ? '/mi-panel'
            : '/';
    return NextResponse.redirect(url);
  }

  // Block individual journal profile (/journals/[id]) for director and directora_metrik roles (only general overview /journals allowed)
  if (
    user &&
    (metaAppRole === 'director' || metaAppRole === 'directora_metrik') &&
    /^\/journals\/[^/]+/.test(pathname)
  ) {
    const url = request.nextUrl.clone();
    url.pathname = '/journals';
    return NextResponse.redirect(url);
  }

  // Redirect coord_proyectos (sin Dashboard, Mi Panel 360°, Ventanilla de Servicios ni Producción Scopus) hacia `/articulos`
  if (
    user &&
    metaAppRole === 'coord_proyectos' &&
    (pathname === '/' ||
      pathname.startsWith('/mi-panel') ||
      pathname.startsWith('/solicitar') ||
      pathname.startsWith('/scopus'))
  ) {
    const url = request.nextUrl.clone();
    url.pathname = '/articulos';
    return NextResponse.redirect(url);
  }

  // Redirect apoyo_metrik (vista focalizada a Producción Scopus y Evaluador Anti-Depredadoras) desde `/` o `/mi-panel` hacia `/scopus`
  if (user && metaAppRole === 'apoyo_metrik' && (pathname === '/' || pathname.startsWith('/mi-panel'))) {
    const url = request.nextUrl.clone();
    url.pathname = '/scopus';
    return NextResponse.redirect(url);
  }

  // Redirect roles without global Dashboard from root `/` directly to their 360° personal panel
  if (user && pathname === '/' && metaAppRole && rolesWithoutGlobalDashboard.has(metaAppRole)) {
    const url = request.nextUrl.clone();
    url.pathname = '/mi-panel';
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}
