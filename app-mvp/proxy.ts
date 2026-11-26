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

/** Admin screens off the menu for now. The code stays; see lib/features.ts. */
const RETIRED = ['/admin/order-desk', '/admin/agent', '/admin/assistant', '/admin/projects', '/admin/production'];

export const config = {
  matcher: ['/admin/:path*', '/api/admin/:path*', '/api/assist'],
};

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (OPEN.has(pathname)) return NextResponse.next();

  // Money was renamed Financials (2026-11); old links still arrive.
  if (pathname === '/admin/money') {
    const next = request.nextUrl.clone();
    next.pathname = '/admin/financials';
    return NextResponse.redirect(next);
  }

  // Screens taken off the menu for now (2026-11). An old bookmark lands on
  // Today rather than on a screen that is no longer looked after.
  if (RETIRED.some((path) => pathname === path || pathname.startsWith(`${path}/`))) {
    const today = request.nextUrl.clone();
    today.pathname = '/admin';
    today.search = '';
    return NextResponse.redirect(today);
  }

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
