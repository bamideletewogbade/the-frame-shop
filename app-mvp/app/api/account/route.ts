import { body, caught, fail, json, text, withCustomer } from '@/lib/api';
import { guard, tooMany } from '@/lib/guard';
import {
  CUSTOMER_COOKIE, clearCustomerCookie, createAccount, createSession, destroySession,
  findByEmail, readCookie, redeemReset, setCustomerCookie, touch, verifyPassword,
} from '@/lib/customer-auth';
import { isCustomerNumber } from '@/lib/phone';

/**
 * Register, sign in, sign out, and "who am I".
 *
 * One file rather than four, because they are one concern and the client only
 * ever needs to know one URL. The action is in the body.
 *
 * THE RATE LIMIT IS THE IMPORTANT PART. A password endpoint without one is a
 * list of leaked passwords waiting to be tried, and PBKDF2 at 210,000
 * iterations makes each attempt expensive for the SERVER too, so an unthrottled
 * endpoint is also a way to burn the shop's CPU budget.
 */

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** GET: the signed in customer, or 401. The client uses this to decide what to render. */
export const GET = withCustomer('account/me', async (_request, customer) => json({ customer }));

export async function POST(request: Request) {
  const input = await body(request);
  const action = text(input.action, 20);

  if (action === 'logout') {
    const token = readCookie(request, CUSTOMER_COOKIE);
    if (token) await destroySession(token).catch(() => {});
    return json({ ok: true }, { headers: { 'set-cookie': clearCustomerCookie() } });
  }

  const verdict = guard(request, { bucket: `account:${action}`, limit: 8, windowMs: 10 * 60_000, spends: false });
  if (!verdict.ok) return tooMany({ ...verdict, message: 'Too many attempts. Wait a few minutes and try again.' });

  const email = text(input.email, 200);
  const password = typeof input.password === 'string' ? input.password : '';

  // A new password from a link the shop sent. No email is asked for: the
  // token is the proof, and it is single use and dies in thirty minutes.
  if (action === 'reset') {
    const token = text(input.token, 100);
    if (!token) return fail('That reset link is incomplete. Ask the shop for a new one.');
    if (password.length < 8) return fail('Use at least 8 characters for your password.');
    try {
      const customer = await redeemReset(token, password);
      if (!customer) return fail('That reset link has expired or was already used. Ask the shop for a new one.', 410);
      const session = await createSession(customer.id, request.headers.get('user-agent') ?? '');
      return json({ customer }, { headers: { 'set-cookie': setCustomerCookie(session) } });
    } catch (error) {
      return caught('account/reset', error);
    }
  }

  if (!EMAIL.test(email)) return fail('That email does not look right.');

  try {
    if (action === 'register') {
      const name = text(input.name, 120);
      if (!name) return fail('What should we call you?');

      // Eight is the floor, not the advice. A length rule is the only password
      // rule worth enforcing: complexity requirements push people toward
      // Password1! and away from anything they would actually remember.
      if (password.length < 8) return fail('Use at least 8 characters for your password.');

      const phone = text(input.phone, 24);
      if (phone && !isCustomerNumber(phone)) return fail('That phone number does not look right.');

      const result = await createAccount({ name, email, password, phone: phone || undefined });
      if ('error' in result) return fail(result.error, 409);

      const token = await createSession(result.customer.id, request.headers.get('user-agent') ?? '');
      return json({ customer: result.customer }, { status: 201, headers: { 'set-cookie': setCustomerCookie(token) } });
    }

    if (action === 'login') {
      const found = await findByEmail(email);

      // ONE MESSAGE FOR BOTH FAILURES, and the password is verified even when
      // no account exists. Answering faster for an unknown email tells a
      // stranger which of your customers bank here, and saying "no account with
      // that email" tells them outright.
      const ok = found ? await verifyPassword(password, found.passwordHash) : await verifyPassword(password, null);
      if (!found || !ok) return fail('That email and password do not match.', 401);

      if (!found.passwordHash) {
        return fail('This account signs in with Google. Use the Google button.', 409);
      }

      const token = await createSession(found.customer.id, request.headers.get('user-agent') ?? '');
      await touch(found.customer.id);
      return json({ customer: found.customer }, { headers: { 'set-cookie': setCustomerCookie(token) } });
    }

    return fail(`Unknown action: ${action}`);
  } catch (error) {
    return caught(`account/${action}`, error);
  }
}
