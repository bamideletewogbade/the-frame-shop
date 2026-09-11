import { clearCookie, configured, issue, passcodeMatches, setCookie } from '@/lib/session';
import { clientAddress, guard, tooMany } from '@/lib/guard';

/**
 * Sign in and sign out. Deliberately outside the proxy's matcher, because the
 * one thing a signed out person must be able to reach is the way to sign in.
 *
 * The rate limit here is the important one in the whole app. A shared passcode
 * is only as good as the number of attempts allowed against it, and a passcode
 * a person can remember will not survive an unthrottled guesser.
 */

export async function POST(request: Request) {
  if (!configured()) {
    return Response.json({ error: 'ADMIN_PASSCODE is not set on the server.' }, { status: 503 });
  }

  const verdict = guard(request, { bucket: 'login', limit: 5, windowMs: 5 * 60_000, spends: false });
  if (!verdict.ok) {
    return tooMany({ ...verdict, message: 'Too many attempts. Wait a few minutes and try again.' });
  }

  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: 'Enter the passcode.' }, { status: 400 }); }

  const passcode = typeof (body as Record<string, unknown>)?.passcode === 'string'
    ? String((body as Record<string, unknown>).passcode) : '';

  if (!await passcodeMatches(passcode)) {
    console.warn('[admin] failed sign in from', clientAddress(request));
    // One message for a wrong passcode and for an empty one. Nothing is learned
    // from the difference except that guessing is worth continuing.
    return Response.json({ error: 'That passcode is not right.' }, { status: 401 });
  }

  return Response.json({ ok: true }, { headers: { 'set-cookie': setCookie(await issue()) } });
}

export async function DELETE() {
  return Response.json({ ok: true }, { headers: { 'set-cookie': clearCookie() } });
}
