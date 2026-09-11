import { NextResponse, type NextRequest } from 'next/server';
import { configured, signedIn } from '@/lib/session';

/**
 * The gate in front of the back office.
 *
 * It covers the admin pages, the admin API under /api/admin (every order,
 * customer and phone number in the shop reads and writes through there), and
 * /api/assist, because the extractor is a staff tool that spends money on every
 * call and has no business being open. The customer agent on /api/concierge is
 * deliberately not here: customers cannot sign in, so it is protected by the
 * rate limit and the spend ceiling in lib/guard.ts instead.
 *
 * TWO DOORS ARE OPEN, and both have to be, because they are how signing in
 * happens: the login page, and the login endpoint underneath it. Note that the
 * endpoint lives at /api/admin/session, INSIDE the matcher above, so gating the
 * admin API without this exemption locks every person out of the building
 * including the one holding the key.
 *
 * With no ADMIN_PASSCODE set this refuses everything rather than waving it
 * through. A missing secret is the exact situation where failing open is how
 * an admin ends up on the public internet.
 */

const OPEN = new Set(['/admin/login', '/api/admin/session']);

export const config = {
  matcher: ['/admin/:path*', '/api/admin/:path*', '/api/assist'],
};

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (OPEN.has(pathname)) return NextResponse.next();

  if (!configured()) {
    return new NextResponse(
      'The admin is locked because ADMIN_PASSCODE is not set. Add one to .env and restart.',
      { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8' } },
    );
  }

  if (await signedIn(request)) return NextResponse.next();

  // An API caller wants a status it can act on. A person wants the login form.
  if (pathname.startsWith('/api/')) {
    return NextResponse.json({ error: 'Sign in to the admin first.' }, { status: 401 });
  }

  const login = request.nextUrl.clone();
  login.pathname = '/admin/login';
  login.search = pathname === '/admin' ? '' : `?next=${encodeURIComponent(pathname)}`;
  return NextResponse.redirect(login);
}
