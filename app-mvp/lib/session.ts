/**
 * A shared passcode and a signed cookie. No user table, no password hashing,
 * no third party.
 *
 * That is the right size for what this guards: one owner and a small team
 * looking at one shop's orders. Per user accounts become worth their weight
 * when there are staff to add and remove, and that is a package two
 * conversation, not a reason to carry an auth provider through the demo.
 *
 * What it is not is decoration. The cookie is HMAC signed, HttpOnly, SameSite
 * strict and Secure in production, and the passcode is compared in constant
 * time. Before this existed, /admin answered 200 to anyone who typed the URL.
 *
 * WebCrypto only, because this runs on Cloudflare Workers where node:crypto is
 * not the thing to reach for.
 */

export const COOKIE = 'tfs_admin';
const TTL_SECONDS = 60 * 60 * 12;

/**
 * The signing key is derived from the passcode rather than configured
 * separately. One secret to set instead of two, and changing the passcode
 * invalidates every session that was issued under the old one, which is the
 * behaviour you want anyway the day someone leaves.
 */
async function key() {
  const passcode = process.env.ADMIN_PASSCODE;
  if (!passcode) throw new Error('ADMIN_PASSCODE is not set.');
  const seed = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`tfs-admin-v1:${passcode}`));
  return crypto.subtle.importKey('raw', seed, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
}

function hex(buffer: ArrayBuffer) {
  return Array.from(new Uint8Array(buffer)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function sign(payload: string) {
  return hex(await crypto.subtle.sign('HMAC', await key(), new TextEncoder().encode(payload)));
}

export function configured() {
  return Boolean(process.env.ADMIN_PASSCODE);
}

/**
 * Constant time by construction: both sides are run through the same HMAC and
 * the digests are compared, so the loop always sees two equal length strings
 * and cannot leak the passcode a character at a time.
 */
export async function passcodeMatches(attempt: string) {
  const expected = process.env.ADMIN_PASSCODE;
  if (!expected) return false;
  const [a, b] = await Promise.all([sign(`attempt:${attempt}`), sign(`attempt:${expected}`)]);
  let differences = 0;
  for (let index = 0; index < a.length; index += 1) {
    differences |= a.charCodeAt(index) ^ b.charCodeAt(index);
  }
  return differences === 0;
}

export async function issue() {
  const expires = Date.now() + TTL_SECONDS * 1000;
  return `${expires}.${await sign(String(expires))}`;
}

export async function valid(token: string | null | undefined) {
  if (!token) return false;
  const separator = token.indexOf('.');
  if (separator < 1) return false;

  const expires = Number(token.slice(0, separator));
  const signature = token.slice(separator + 1);
  if (!Number.isFinite(expires) || expires < Date.now()) return false;

  const expected = await sign(String(expires));
  if (expected.length !== signature.length) return false;

  let differences = 0;
  for (let index = 0; index < expected.length; index += 1) {
    differences |= expected.charCodeAt(index) ^ signature.charCodeAt(index);
  }
  return differences === 0;
}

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
 * Secure is conditional because the dev server is plain http on localhost and a
 * Secure cookie would simply never come back, which looks like a broken login
 * rather than a misconfiguration.
 */
export function setCookie(token: string) {
  const secure = process.env.NODE_ENV === 'production' ? ' Secure;' : '';
  return `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict;${secure} Max-Age=${TTL_SECONDS}`;
}

export function clearCookie() {
  const secure = process.env.NODE_ENV === 'production' ? ' Secure;' : '';
  return `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict;${secure} Max-Age=0`;
}

export async function signedIn(request: Request) {
  return valid(readCookie(request, COOKIE));
}
