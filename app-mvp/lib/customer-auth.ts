/**
 * Customer accounts: passwords, sessions, and the one function every protected
 * route calls.
 *
 * SERVER ONLY.
 *
 * WHY NOT THE ADMIN'S SESSION CODE. lib/session.ts signs an expiry into a
 * cookie and checks the signature. That is the right size for one shared
 * passcode, and it cannot do the three things customer accounts need: sign out
 * a single device, show somebody where they are signed in, and kill every
 * session the moment a password changes. So sessions live in a table and the
 * cookie carries an opaque random token and nothing else.
 *
 * WHY PBKDF2 AND NOT BCRYPT. This runs on Cloudflare Workers. bcrypt and scrypt
 * are native modules that are not available there, and reaching for a pure
 * JavaScript implementation would mean running a deliberately slow algorithm in
 * a runtime that bills CPU time. PBKDF2-HMAC-SHA256 is in WebCrypto, runs
 * natively, and at 210,000 iterations is the current OWASP figure for this
 * algorithm. The cost is real and intentional: roughly a tenth of a second per
 * attempt, which is nothing to a person signing in and everything to somebody
 * working through a leaked password list.
 */

import { db } from '@/lib/db';
import { phoneKey } from '@/lib/phone';

const ITERATIONS = 210_000;
const SESSION_DAYS = 30;

export const CUSTOMER_COOKIE = 'tfs_customer';

export type Customer = {
  id: string;
  name: string;
  email: string;
  phone: string;
  area: string;
  hasPassword: boolean;
  hasGoogle: boolean;
  createdAt: string;
};

type Row = Record<string, unknown>;
const str = (value: unknown, fallback = '') => (typeof value === 'string' ? value : fallback);

const bytesToBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const base64ToBytes = (text: string) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));

/** URL safe, so a token can sit in a cookie without being re-encoded. */
function randomToken(size = 32) {
  const bytes = crypto.getRandomValues(new Uint8Array(size));
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function sha256(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return bytesToBase64(new Uint8Array(digest));
}

/* ---- passwords --------------------------------------------------------- */

async function derive(password: string, salt: Uint8Array, iterations: number) {
  const material = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: salt as unknown as BufferSource, iterations, hash: 'SHA-256' },
    material,
    256,
  );
  return new Uint8Array(bits);
}

/**
 * Stored as `pbkdf2$iterations$salt$hash`, all base64.
 *
 * The iteration count travels WITH the hash rather than living only in the
 * constant above. When the recommended figure goes up, old passwords still
 * verify at the count they were made with, and can be upgraded on next sign in
 * instead of locking everybody out.
 */
export async function hashPassword(password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(password, salt, ITERATIONS);
  return `pbkdf2$${ITERATIONS}$${bytesToBase64(salt)}$${bytesToBase64(hash)}`;
}

/**
 * A real hash of nothing in particular, verified against when there is no
 * account or no password, so that case costs the same PBKDF2 run as a real one.
 *
 * Without it this returned false at once for a missing hash, and an unknown
 * email answered about a tenth of a second faster than a known one: exactly
 * the "which of your customers bank here" leak the sign in route says it
 * prevents. Computed once per isolate, lazily, so cold starts do not pay it.
 */
let decoy: Promise<string> | null = null;

export async function verifyPassword(password: string, stored: string | null) {
  if (!stored) {
    decoy ??= hashPassword(crypto.randomUUID());
    await verifyPassword(password, await decoy);
    return false;
  }
  const [scheme, iterations, salt, expected] = stored.split('$');
  if (scheme !== 'pbkdf2' || !iterations || !salt || !expected) return false;

  const actual = await derive(password, base64ToBytes(salt), Number(iterations));
  const want = base64ToBytes(expected);
  if (actual.length !== want.length) return false;

  // Constant time. A comparison that returns early leaks how much of the hash
  // matched, one byte at a time.
  let differences = 0;
  for (let index = 0; index < actual.length; index += 1) differences |= actual[index] ^ want[index];
  return differences === 0;
}

/* ---- sessions ---------------------------------------------------------- */

export async function createSession(customerId: string, userAgent = '') {
  const sql = db();
  const token = randomToken();
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000).toISOString();

  await sql`
    insert into customer_sessions (token_hash, customer_id, expires_at, user_agent)
    values (${await sha256(token)}, ${customerId}, ${expires}::timestamptz, ${userAgent.slice(0, 200)})
  `;

  return token;
}

export async function destroySession(token: string) {
  const sql = db();
  await sql`delete from customer_sessions where token_hash = ${await sha256(token)}`;
}

/** Everywhere. Used after a password change, and offered as "sign out everywhere". */
export async function destroyAllSessions(customerId: string) {
  const sql = db();
  await sql`delete from customer_sessions where customer_id = ${customerId}`;
}

function toCustomer(row: Row): Customer {
  return {
    id: str(row.id),
    name: str(row.name),
    email: str(row.email),
    phone: str(row.phone),
    area: str(row.area),
    hasPassword: Boolean(row.password_hash),
    hasGoogle: Boolean(row.google_sub),
    createdAt: str(row.created_at),
  };
}

/**
 * The one function protected routes call.
 *
 * Returns null for anything not signed in, rather than throwing, so a route can
 * decide whether that is a 401 or simply a page rendered logged out. Expired
 * rows are deleted as they are found: no cron, and the table stays honest.
 */
export async function currentCustomer(request: Request): Promise<Customer | null> {
  const token = readCookie(request, CUSTOMER_COOKIE);
  if (!token) return null;

  const sql = db();
  const hash = await sha256(token);

  const rows = await sql`
    select c.id, c.name, c.email, c.phone, c.area, c.password_hash, c.google_sub,
           to_char(c.created_at, 'YYYY-MM-DD') as created_at,
           s.expires_at
    from customer_sessions s
    join customers c on c.id = s.customer_id
    where s.token_hash = ${hash}
  ` as Row[];

  if (!rows.length) return null;

  if (new Date(str(rows[0].expires_at)) < new Date()) {
    await sql`delete from customer_sessions where token_hash = ${hash}`;
    return null;
  }

  return toCustomer(rows[0]);
}

/* ---- accounts ---------------------------------------------------------- */

export const normaliseEmail = (email: string) => email.trim().toLowerCase();

export async function findByEmail(email: string) {
  const sql = db();
  const rows = await sql`
    select id, name, email, phone, area, password_hash, google_sub,
           to_char(created_at, 'YYYY-MM-DD') as created_at
    from customers where lower(email) = ${normaliseEmail(email)}
  ` as Row[];
  return rows.length ? { customer: toCustomer(rows[0]), passwordHash: str(rows[0].password_hash) || null } : null;
}

/**
 * Creates an account.
 *
 * THE MATCH ON PHONE IS THE GOAL, NOT YET THE BEHAVIOUR. Somebody who has been
 * ordering over WhatsApp for a year already has a customer row, their orders
 * hang off it, and it has no email on it. Signing up with that number should
 * eventually show them their own history. It cannot happen on a typed number
 * alone, because a typed number proves nothing; see the note inside.
 */
export async function createAccount(input: {
  name: string;
  email: string;
  password?: string;
  phone?: string;
  googleSub?: string;
}): Promise<{ customer: Customer } | { error: string }> {
  const sql = db();
  const email = normaliseEmail(input.email);

  const existing = await findByEmail(email);
  if (existing) return { error: 'There is already an account with that email.' };

  const passwordHash = input.password ? await hashPassword(input.password) : null;
  const key = input.phone ? phoneKey(input.phone) : '';

  /**
   * A NUMBER THE SHOP ALREADY KNOWS IS NOT CLAIMED HERE.
   *
   * This used to attach the new account straight onto the existing customer
   * row, orders and all, which is what the comment above wants. But nothing
   * proved the person typing the number owns it, so anyone who knew a WhatsApp
   * customer's number could sign up with it and read their order history:
   * references, pieces, amounts paid, delivery area.
   *
   * Until the number is proved (a WhatsApp code, once the Cloud API is
   * connected, or Ope confirming it herself), the account keeps the number as
   * text but not as the key, so it links to nothing. The unique index is on the
   * key, so this does not collide with the existing row.
   */
  let claimKey = key;
  if (key) {
    const known = await sql`select id, email from customers where phone_key = ${key}` as Row[];
    if (known.length) {
      if (str(known[0].email)) return { error: 'That phone number is already on another account.' };
      claimKey = '';
    }
  }

  const rows = await sql`
    insert into customers (id, name, phone, phone_key, area, email, password_hash, google_sub, email_verified)
    values (${crypto.randomUUID()}, ${input.name}, ${input.phone ?? ''}, ${claimKey || null}, '',
            ${email}, ${passwordHash}, ${input.googleSub ?? null}, ${Boolean(input.googleSub)})
    returning id, name, email, phone, area, password_hash, google_sub,
              to_char(created_at, 'YYYY-MM-DD') as created_at
  ` as Row[];

  return { customer: toCustomer(rows[0]) };
}

/** Finds or creates the account behind a verified Google identity. */
export async function upsertGoogleAccount(profile: { sub: string; email: string; name: string }) {
  const sql = db();

  const bySub = await sql`
    select id, name, email, phone, area, password_hash, google_sub,
           to_char(created_at, 'YYYY-MM-DD') as created_at
    from customers where google_sub = ${profile.sub}
  ` as Row[];
  if (bySub.length) return toCustomer(bySub[0]);

  // Same person, signed up with a password first and now using the Google
  // button. Link the two rather than refusing, which would look to them like
  // the shop had forgotten them.
  //
  // BUT A PASSWORD ACCOUNT'S EMAIL WAS NEVER PROVED. Nothing checks it at
  // registration, so anybody can open an account in someone else's name ahead
  // of them. Linking straight onto that row handed the real owner's Google
  // sign in to an account a stranger still holds the password for, and every
  // order placed afterwards to both of them. Google has just proved the email,
  // so an unproved row is treated as a squatter: its password and every
  // session on it are cleared, and the verified owner gets the account.
  const byEmail = await findByEmail(profile.email);
  if (byEmail) {
    const [state] = await sql`select email_verified from customers where id = ${byEmail.customer.id}` as Row[];
    if (!state?.email_verified) await destroyAllSessions(byEmail.customer.id);

    const rows = await sql`
      update customers set
        google_sub = ${profile.sub},
        password_hash = case when email_verified then password_hash else null end,
        email_verified = true
      where id = ${byEmail.customer.id}
      returning id, name, email, phone, area, password_hash, google_sub,
                to_char(created_at, 'YYYY-MM-DD') as created_at
    ` as Row[];
    return toCustomer(rows[0]);
  }

  const created = await createAccount({
    name: profile.name || 'Customer',
    email: profile.email,
    googleSub: profile.sub,
  });
  if ('error' in created) throw new Error(created.error);
  return created.customer;
}

/* ---- done by hand in the back office ----------------------------------- */

const RESET_MINUTES = 30;

/**
 * A one-time password reset link, for Ope to paste into a WhatsApp chat.
 *
 * Issuing a new one cancels any unused one before it, so only the link most
 * recently sent can work. The token goes in the URL fragment, after the #,
 * because a fragment is never sent to a server: it cannot turn up in an access
 * log or in the Referer header of the next page the customer opens.
 */
export async function issueResetLink(customerId: string, origin: string) {
  const sql = db();
  const token = randomToken();
  const expires = new Date(Date.now() + RESET_MINUTES * 60_000).toISOString();

  await sql.transaction([
    sql`delete from password_resets where customer_id = ${customerId} and used_at is null`,
    sql`insert into password_resets (token_hash, customer_id, expires_at)
        values (${await sha256(token)}, ${customerId}, ${expires}::timestamptz)`,
  ]);

  return { url: `${origin}/account/reset#t=${token}`, minutes: RESET_MINUTES };
}

/**
 * Spends a reset token. Marked used in the same statement that checks it, so
 * two tabs racing the same link cannot both win. Every existing session is
 * ended, because whoever caused the reset may still be signed in somewhere.
 */
export async function redeemReset(token: string, password: string): Promise<Customer | null> {
  const sql = db();
  const claimed = await sql`
    update password_resets set used_at = now()
    where token_hash = ${await sha256(token)} and used_at is null and expires_at > now()
    returning customer_id
  ` as Row[];
  if (!claimed.length) return null;

  const customerId = str(claimed[0].customer_id);
  await destroyAllSessions(customerId);
  const rows = await sql`
    update customers set password_hash = ${await hashPassword(password)}
    where id = ${customerId}
    returning id, name, email, phone, area, password_hash, google_sub,
              to_char(created_at, 'YYYY-MM-DD') as created_at
  ` as Row[];
  return rows.length ? toCustomer(rows[0]) : null;
}

/**
 * The customer row the shop already holds under an account's phone number,
 * if there is one waiting to be linked: same number, no email, not itself.
 */
export async function unclaimedRowFor(accountId: string) {
  const sql = db();
  const [account] = await sql`select phone, phone_key from customers where id = ${accountId}` as Row[];
  if (!account || account.phone_key) return null;
  const key = phoneKey(str(account.phone));
  if (!key) return null;
  const rows = await sql`
    select c.id, c.name, c.area, count(o.id)::int as orders
    from customers c left join orders o on o.customer_id = c.id
    where c.phone_key = ${key} and c.email is null and c.id <> ${accountId}
    group by c.id
  ` as Row[];
  return rows.length ? { id: str(rows[0].id), key, name: str(rows[0].name), orders: Number(rows[0].orders) } : null;
}

/**
 * Gives an account the history the shop already has under its number.
 *
 * Only ever run from the back office, after Ope has confirmed the person on
 * WhatsApp is messaging from that number: that confirmation is the proof a
 * typed number could not give. The old row's orders and conversations move to
 * the account, the old row goes, and the account takes the number as its key
 * so future WhatsApp orders land on it. One transaction, so a failure halfway
 * cannot leave orders pointing at a row that no longer exists.
 */
export async function linkPastOrders(accountId: string) {
  const row = await unclaimedRowFor(accountId);
  if (!row) return null;
  const sql = db();
  await sql.transaction([
    sql`update orders set customer_id = ${accountId} where customer_id = ${row.id}`,
    sql`update conversations set customer_id = ${accountId} where customer_id = ${row.id}`,
    sql`update customers a set area = r.area
        from customers r where a.id = ${accountId} and r.id = ${row.id} and a.area = ''`,
    sql`delete from customers where id = ${row.id}`,
    sql`update customers set phone_key = ${row.key} where id = ${accountId}`,
  ]);
  return row;
}

export async function touch(customerId: string) {
  const sql = db();
  await sql`update customers set last_seen_at = now() where id = ${customerId}`;
}

/* ---- cookies ----------------------------------------------------------- */

export function readCookie(request: Request, name: string) {
  const header = request.headers.get('cookie');
  if (!header) return null;
  for (const part of header.split(';')) {
    const [rawName, ...rest] = part.split('=');
    if (rawName.trim() === name) return decodeURIComponent(rest.join('=').trim());
  }
  return null;
}

/**
 * SameSite is Lax here, NOT Strict as on the admin cookie, and the difference
 * is load bearing. Google sends the customer back to this site from
 * accounts.google.com, and a Strict cookie is withheld on a cross site
 * navigation. The session would be created, the redirect would arrive, the
 * cookie would not, and the customer would land on their account page signed
 * out with nothing in the logs to explain it. Lax sends the cookie on exactly
 * this kind of top level navigation and withholds it from the cross site POSTs
 * that CSRF actually cares about.
 */
export function setCustomerCookie(token: string) {
  const secure = process.env.NODE_ENV === 'production' ? ' Secure;' : '';
  return `${CUSTOMER_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax;${secure} Max-Age=${SESSION_DAYS * 86_400}`;
}

export function clearCustomerCookie() {
  const secure = process.env.NODE_ENV === 'production' ? ' Secure;' : '';
  return `${CUSTOMER_COOKIE}=; Path=/; HttpOnly; SameSite=Lax;${secure} Max-Age=0`;
}
