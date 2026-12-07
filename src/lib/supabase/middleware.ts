import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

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

  const metaAppRole = user?.user_metadata?.app_role;

  // Redirect legacy /portal-investigador to /solicitar for docentes, or /articulos for staff
  if (user && pathname.startsWith('/portal-investigador')) {
    const url = request.nextUrl.clone();
    url.pathname = metaAppRole === 'investigador' ? '/solicitar' : '/articulos';
    return NextResponse.redirect(url);
  }

  // If logged in and on login page, redirect to their personalized panel, articulos, or dashboard
  const rolesWithoutGlobalDashboard = new Set([
    'investigador',
    'decano_facultad',
    'gestor_firmas',
    'editor_jefe',
    'mentor',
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

  // Block individual journal profile (/journals/[id]) for director role (only general overview /journals allowed)
  if (user && metaAppRole === 'director' && /^\/journals\/[^/]+/.test(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = '/journals';
    return NextResponse.redirect(url);
  }

  // Redirect coord_proyectos (sin Dashboard ni Mi Panel 360°) desde `/` o `/mi-panel` hacia `/articulos`
  if (user && metaAppRole === 'coord_proyectos' && (pathname === '/' || pathname.startsWith('/mi-panel'))) {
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
