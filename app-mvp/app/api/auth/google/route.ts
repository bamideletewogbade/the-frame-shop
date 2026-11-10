import { createSession, setCustomerCookie, upsertGoogleAccount, readCookie } from '@/lib/customer-auth';

/**
 * Sign in with Google, both halves of the round trip in one route.
 *
 *   GET /api/auth/google              starts it
 *   GET /api/auth/google?code=...     Google sends them back here
 *
 * DEGRADES RATHER THAN BREAKS. With no client id configured this answers a
 * plain sentence and the button is hidden on the front end, exactly like the
 * assistant does without an API key. A half configured shop should not show a
 * button that leads to a Google error page.
 *
 * THE ID TOKEN IS TRUSTED WITHOUT VERIFYING ITS SIGNATURE, and that is correct
 * HERE and nowhere else. It did not arrive from the browser; this server asked
 * Google's token endpoint for it directly, over TLS, authenticated with the
 * client secret. There is no path for anyone else to have put it there. An id
 * token arriving from a client would need its signature checked against
 * Google's keys before a single claim in it could be believed.
 */

const AUTHORIZE = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN = 'https://oauth2.googleapis.com/token';
const STATE_COOKIE = 'tfs_oauth_state';

export function googleConfigured() {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

/**
 * Built from the request rather than configured, so the same code works on
 * localhost and on the deployed URL without a second environment variable that
 * somebody will forget to change.
 */
function redirectUri(request: Request) {
  const url = new URL(request.url);
  return `${url.origin}/api/auth/google`;
}

function stateCookie(value: string, maxAge: number) {
  const secure = process.env.NODE_ENV === 'production' ? ' Secure;' : '';
  return `${STATE_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax;${secure} Max-Age=${maxAge}`;
}

function landing(url: URL, message: string) {
  return Response.redirect(`${url.origin}/account?notice=${encodeURIComponent(message)}`, 302);
}

export async function GET(request: Request) {
  const url = new URL(request.url);

  if (!googleConfigured()) {
    return new Response('Google sign in is not configured on this shop.', {
      status: 503, headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  }

  if (url.searchParams.get('error')) return landing(url, 'Google sign in was cancelled. You can try again or use email and password.');
  const code = url.searchParams.get('code');

  /* ---- leg one: send them to Google ---------------------------------- */
  if (!code) {
    // A random state, stored in a cookie and echoed back by Google. It is the
    // only thing standing between this endpoint and somebody walking a customer
    // through a sign in they did not start.
    const state = crypto.randomUUID();
    const next = url.searchParams.get('next');

    const authorize = new URL(AUTHORIZE);
    authorize.searchParams.set('client_id', process.env.GOOGLE_CLIENT_ID!);
    authorize.searchParams.set('redirect_uri', redirectUri(request));
    authorize.searchParams.set('response_type', 'code');
    authorize.searchParams.set('scope', 'openid email profile');
    authorize.searchParams.set('state', state);
    // Asks Google to pick an account rather than silently reusing the one
    // already signed in, which on a shared phone is somebody else's.
    authorize.searchParams.set('prompt', 'select_account');

    const cookie = stateCookie(`${state}|${next && /^\/[^/\\]/.test(next) && !/[;|\r\n]/.test(next) ? next : '/account'}`, 600);
    return new Response(null, { status: 302, headers: { location: authorize.toString(), 'set-cookie': cookie } });
  }

  /* ---- leg two: they came back --------------------------------------- */
  if (url.searchParams.get('error')) return landing(url, 'Google sign in was cancelled.');

  const stored = readCookie(request, STATE_COOKIE) ?? '';
  const [expectedState, next = '/account'] = stored.split('|');

  if (!expectedState || url.searchParams.get('state') !== expectedState) {
    return landing(url, 'That sign in link had expired. Please try again.');
  }

  try {
    const response = await fetch(TOKEN, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID!,
        client_secret: process.env.GOOGLE_CLIENT_SECRET!,
        redirect_uri: redirectUri(request),
        grant_type: 'authorization_code',
      }),
    });

    if (!response.ok) throw new Error(`Google token exchange ${response.status}`);
    const payload = await response.json() as { id_token?: string };
    if (!payload.id_token) throw new Error('no id_token');

    const claims = JSON.parse(atob(payload.id_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) as {
      sub?: string; email?: string; name?: string; email_verified?: boolean;
    };

    if (!claims.sub || !claims.email) throw new Error('id_token missing sub or email');

    // The email is what links a Google sign in to an existing account, so it
    // has to be one Google has actually confirmed. An unconfirmed address is
    // just a string somebody typed into their Google profile.
    if (claims.email_verified !== true) {
      return landing(url, 'Google has not confirmed that email address yet. Confirm it with Google, or use email and password.');
    }

    const customer = await upsertGoogleAccount({
      sub: claims.sub,
      email: claims.email,
      name: claims.name || claims.email.split('@')[0],
    });

    const token = await createSession(customer.id, request.headers.get('user-agent') ?? '');
    return new Response(null, {
      status: 302,
      headers: [
        ['location', `${url.origin}${next}`],
        ['set-cookie', setCustomerCookie(token)],
        ['set-cookie', stateCookie('', 0)],
      ],
    });
  } catch (error) {
    console.error('[auth/google]', error instanceof Error ? error.message : error);
    return landing(url, 'Google sign in did not work. Try email and password.');
  }
}
