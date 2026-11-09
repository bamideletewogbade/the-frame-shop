/**
 * Paystack, the card and transfer gateway.
 *
 * SERVER ONLY. The secret key never reaches a browser.
 *
 * HOSTED CHECKOUT, NOT A CARD FORM. The customer is sent to Paystack's own
 * page (`initialize` returns its URL) and comes back to /pay/<order>. Card
 * numbers never touch this site, which keeps it out of PCI scope entirely and
 * lets Paystack offer card, bank transfer and USSD from the one page.
 *
 * Off until PAYSTACK_SECRET_KEY is set. A test key (sk_test_...) takes test
 * cards and moves no money; swap it for the live key (sk_live_...) to go live.
 * Nothing else changes.
 */

const API = 'https://api.paystack.co';

export const paystackConfigured = () => Boolean(process.env.PAYSTACK_SECRET_KEY);
export const paystackMode = (): 'live' | 'test' => ((process.env.PAYSTACK_SECRET_KEY ?? '').startsWith('sk_live_') ? 'live' : 'test');

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const key = process.env.PAYSTACK_SECRET_KEY;
  if (!key) throw new Error('Paystack is not set up yet.');
  const response = await fetch(`${API}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', ...(init?.headers ?? {}) },
  });
  const body = await response.json().catch(() => ({})) as { status?: boolean; message?: string; data?: T };
  if (!response.ok || !body.status || !body.data) {
    // Paystack's message is safe to log and says what went wrong ("Invalid key").
    throw new Error(`Paystack: ${body.message || response.status}`);
  }
  return body.data;
}

/** Starts a payment. `amountMinor` is kobo, which is also what Paystack counts in. */
export async function initialize(input: {
  email: string; amountMinor: number; reference: string; callbackUrl: string; metadata: Record<string, unknown>;
}): Promise<{ authorizationUrl: string }> {
  const data = await call<{ authorization_url: string }>('/transaction/initialize', {
    method: 'POST',
    body: JSON.stringify({
      email: input.email,
      amount: input.amountMinor,
      currency: 'NGN',
      reference: input.reference,
      callback_url: input.callbackUrl,
      metadata: input.metadata,
    }),
  });
  return { authorizationUrl: data.authorization_url };
}

export type Verified = {
  status: string;
  reference: string;
  amountMinor: number;
  feesMinor: number;
  currency: string;
  channel: string;
  paidAt: string;
  metadata: Record<string, unknown>;
};

/**
 * Asks Paystack what actually happened. The ONLY thing trusted: a return URL
 * or a webhook body says "it worked", and this is how it is checked.
 */
export async function verifyTransaction(reference: string): Promise<Verified> {
  const data = await call<Record<string, unknown>>(`/transaction/verify/${encodeURIComponent(reference)}`);
  const meta = data.metadata;
  return {
    status: String(data.status ?? ''),
    reference: String(data.reference ?? reference),
    amountMinor: Number(data.amount) || 0,
    feesMinor: Number(data.fees) || 0,
    currency: String(data.currency ?? ''),
    channel: String(data.channel ?? ''),
    paidAt: String(data.paid_at ?? data.paidAt ?? ''),
    metadata: meta && typeof meta === 'object' ? meta as Record<string, unknown> : {},
  };
}

/**
 * Checks a webhook really came from Paystack: an HMAC-SHA512 of the raw body
 * with the secret key, in the x-paystack-signature header. Compared in constant
 * time so the check itself leaks nothing.
 */
export async function validSignature(raw: string, signature: string | null): Promise<boolean> {
  const key = process.env.PAYSTACK_SECRET_KEY;
  if (!key || !signature) return false;
  const hmac = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
  const digest = new Uint8Array(await crypto.subtle.sign('HMAC', hmac, new TextEncoder().encode(raw)));
  const expected = [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  if (expected.length !== signature.length) return false;
  let diff = 0;
  for (let index = 0; index < expected.length; index += 1) diff |= expected.charCodeAt(index) ^ signature.charCodeAt(index);
  return diff === 0;
}
