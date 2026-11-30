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
          cookiesToSet.forEach(({ name, value, options }) => request.cookies.set(name, value));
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

  const {
    data: { user },
  } = await supabase.auth.getUser();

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

  // Redirect legacy /portal-investigador to authenticated /articulos
  if (user && pathname.startsWith('/portal-investigador')) {
    const url = request.nextUrl.clone();
    url.pathname = '/articulos';
    return NextResponse.redirect(url);
  }

  // If logged in and on login page, redirect to their personalized panel or dashboard
  const metaAppRole = user?.user_metadata?.app_role;
  if (user && request.nextUrl.pathname.startsWith('/login')) {
    const url = request.nextUrl.clone();
    url.pathname =
      metaAppRole === 'investigador' || metaAppRole === 'decano_facultad'
        ? '/mi-panel'
        : '/';
    return NextResponse.redirect(url);
  }

  // Redirect Docentes and Faculties from root `/` directly to their 360° personal panel
  if (user && pathname === '/' && (metaAppRole === 'investigador' || metaAppRole === 'decano_facultad')) {
    const url = request.nextUrl.clone();
    url.pathname = '/mi-panel';
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}
