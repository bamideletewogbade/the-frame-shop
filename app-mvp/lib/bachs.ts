/**
 * Bachs (bachs.io), the card and bank transfer gateway.
 *
 * SERVER ONLY. The secret key never reaches a browser.
 *
 * HOSTED CHECKOUT, NOT A CARD FORM. A checkout session is created here, the
 * customer is sent to Bachs's own page (`checkout_url`) and comes back to
 * /pay/<order>?checkout_id=chk_... Card numbers never touch this site.
 *
 * Off until BACHS_SECRET_KEY is set. The key decides the environment: a
 * sandbox key (sk_sandbox_...) talks to the sandbox and moves no money; a live
 * key (sk_live_...) talks to production. Nothing else changes.
 *
 * Webhooks are signed with a separate per-endpoint secret, BACHS_WEBHOOK_SECRET,
 * copied from the endpoint's page in the Bachs Developer Portal.
 *
 * MONEY. Bachs counts in decimal strings at the currency's precision
 * ("42000.00"); this shop counts in kobo. The two conversions below are the
 * only place that difference is handled.
 *
 * Docs: https://docs.bachs.io/guides/checkout/checkout-sessions
 *       https://docs.bachs.io/guides/webhooks/overview
 */

const secret = () => process.env.BACHS_SECRET_KEY ?? '';

export const bachsConfigured = () => Boolean(secret());
export const bachsMode = (): 'live' | 'test' => (secret().startsWith('sk_live_') ? 'live' : 'test');
const api = () => (bachsMode() === 'live' ? 'https://api.bachs.io' : 'https://sandbox-api.bachs.io');

/** Kobo to Bachs's decimal string: 4_200_000 -> "42000.00". */
export const toDecimal = (minor: number) => (Math.round(minor) / 100).toFixed(2);
/** Bachs's decimal string to kobo: "42000.00" -> 4_200_000. */
export const toMinor = (value: unknown) => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.round(number * 100) : 0;
};

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const key = secret();
  if (!key) throw new Error('Bachs is not set up yet.');
  const response = await fetch(`${api()}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', ...(init?.headers ?? {}) },
  });
  const body = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) {
    // Bachs's own message is safe to log and says what went wrong ("Invalid API key").
    const nested = body.error && typeof body.error === 'object' ? (body.error as Record<string, unknown>).message : body.error;
    const message = String(body.message ?? nested ?? body.detail ?? response.status);
    throw new Error(`Bachs: ${message}`);
  }
  // Bachs returns objects flat, with no { data } wrapper.
  return body as T;
}

/** Starts a payment and returns where to send the customer. */
export async function createCheckout(input: {
  email: string; amountMinor: number; reference: string; returnUrl: string; metadata: Record<string, string>;
}): Promise<{ checkoutId: string; url: string }> {
  const data = await call<{ checkout_id?: string; checkout_url?: string }>('/v1/checkout-sessions', {
    method: 'POST',
    body: JSON.stringify({
      pricing: { currency: 'NGN', amount: toDecimal(input.amountMinor) },
      customer: { email: input.email },
      // Bachs appends ?checkout_id=... to the success URL.
      success_url: input.returnUrl,
      cancel_url: input.returnUrl,
      reference: input.reference,
      metadata: input.metadata,
      billing_currency: 'NGN',
    }),
  });
  if (!data.checkout_id || !data.checkout_url) throw new Error('Bachs: no checkout link came back.');
  return { checkoutId: data.checkout_id, url: data.checkout_url };
}

export type Verified = {
  /** The session: open, completed, expired or cancelled. */
  status: string;
  /** The money: succeeded, processing, failed... */
  paymentStatus: string;
  /** The charge itself, when there is one: succeeded, overpaid, underpaid... */
  chargeStatus: string;
  checkoutId: string;
  reference: string;
  amountMinor: number;
  feesMinor: number;
  currency: string;
  method: string;
  paidAt: string;
  metadata: Record<string, unknown>;
};

/**
 * Asks Bachs what actually happened. The ONLY thing trusted: a return URL or
 * a webhook body says "it worked", and this is how it is checked.
 */
export async function verifyCheckout(checkoutId: string): Promise<Verified> {
  const data = await call<Record<string, unknown>>(`/v1/checkout-sessions/${encodeURIComponent(checkoutId)}`);
  const charge = data.charge && typeof data.charge === 'object' ? data.charge as Record<string, unknown> : {};
  const fees = charge.fees && typeof charge.fees === 'object' ? charge.fees as Record<string, unknown> : {};
  const details = charge.payment_method_details && typeof charge.payment_method_details === 'object'
    ? charge.payment_method_details as Record<string, unknown> : {};
  const methodOf = (value: unknown) => value && typeof value === 'object'
    ? String((value as Record<string, unknown>).type ?? '') : String(value ?? '');
  const method = methodOf(details.type) || methodOf(charge.payment_method) || methodOf(data.payment_method);
  // What actually arrived; on an overpayment that is more than was asked.
  const paid = toMinor(charge.amount_paid);
  const meta = data.metadata;
  return {
    status: String(data.status ?? '').toLowerCase(),
    paymentStatus: String(data.payment_status ?? '').toLowerCase(),
    chargeStatus: String(charge.status ?? '').toLowerCase(),
    checkoutId: String(data.checkout_id ?? checkoutId),
    reference: String(data.reference ?? ''),
    amountMinor: paid > 0 ? paid : toMinor(data.amount),
    // The fee is only counted when it is in naira, so it can be booked as an expense as is.
    feesMinor: String(fees.currency ?? '').toUpperCase() === 'NGN' ? toMinor(fees.amount) : 0,
    currency: String(data.currency ?? '').toUpperCase(),
    method,
    paidAt: String(data.completed_at ?? charge.completed_at ?? ''),
    metadata: meta && typeof meta === 'object' ? meta as Record<string, unknown> : {},
  };
}

/** A completed session whose money has fully arrived. Underpaid and processing do not count. */
export const isPaid = (v: Verified) =>
  v.paymentStatus === 'succeeded' || v.chargeStatus === 'succeeded' || v.chargeStatus === 'overpaid';

const hex = (buffer: ArrayBuffer) => [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) diff |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return diff === 0;
}

/**
 * Checks a webhook really came from Bachs: a hex HMAC-SHA256 of
 * "{timestamp}.{raw body}" with the endpoint's signing secret.
 *
 * Reads X-Bachs-Signature-V2 ("t=...,v1=...,v1=..."), which carries one v1 per
 * valid secret while a secret is being rotated, and falls back to the older
 * X-Bachs-Timestamp + X-Bachs-Signature pair. Anything older than five minutes
 * is refused, so a captured delivery cannot be replayed later.
 */
export async function validSignature(raw: string, headers: Headers, now = Date.now()): Promise<boolean> {
  const key = process.env.BACHS_WEBHOOK_SECRET;
  if (!key) return false;

  let timestamp = '';
  let signatures: string[] = [];
  const v2 = headers.get('x-bachs-signature-v2');
  if (v2) {
    for (const part of v2.split(',')) {
      const [name, ...rest] = part.trim().split('=');
      const value = rest.join('=');
      if (name === 't') timestamp = value;
      if (name === 'v1' && value) signatures.push(value.toLowerCase());
    }
  } else {
    timestamp = headers.get('x-bachs-timestamp') ?? '';
    const v1 = headers.get('x-bachs-signature');
    if (v1) signatures = [v1.toLowerCase()];
  }
  const seconds = Number(timestamp);
  if (!signatures.length || !Number.isFinite(seconds) || Math.abs(now / 1000 - seconds) > 300) return false;

  const hmac = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const expected = hex(await crypto.subtle.sign('HMAC', hmac, new TextEncoder().encode(`${timestamp}.${raw}`)));
  return signatures.some((signature) => same(expected, signature));
}
