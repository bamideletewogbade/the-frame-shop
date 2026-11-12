/**
 * Paying for an order online: what can be paid, starting it, and recording it.
 *
 * SERVER ONLY. Three doors lead here: the pay page (/pay/<order>), the Bachs
 * webhook, and the return from Bachs's checkout. Whichever arrives first
 * records the payment; the others find it already there, because the payment
 * carries the Bachs checkout id and that id is unique.
 *
 * The server always charges the entire outstanding balance, crediting prior payments.
 */

import { db } from '@/lib/db';
import { findOrder, recordExpense, recordPayment } from '@/lib/repo';
import { bachsConfigured, createCheckout, isPaid, verifyCheckout } from '@/lib/bachs';
import { orderTotal, type Order } from '@/data/admin-store';

type Row = Record<string, unknown>;


export type PayState = {
  order: Order;
  totalMinor: number;
  paidMinor: number;
  dueMinor: number;
  /** The signed in account's email, when the order is tied to one. The checkout needs an email for the receipt. */
  email: string;
  /** Why it cannot be paid online, when it cannot. */
  blocked: string;
};


export async function payState(orderId: string): Promise<PayState | null> {
  const order = await findOrder(orderId);
  if (!order) return null;

  const sql = db();
  const person = await sql`select c.email from orders o join customers c on c.id = o.customer_id where o.id = ${orderId}` as Row[];
  const totalMinor = orderTotal(order);
  const paidMinor = order.paidMinor;
  const dueMinor = Math.max(0, totalMinor - paidMinor);

  const blocked = order.status === 'cancelled' ? 'This order was cancelled.'
    : dueMinor <= 0 ? ''
      : !bachsConfigured() ? 'Online payment is not switched on yet.'
        : '';

  return {
    order, totalMinor, paidMinor, dueMinor,
    email: typeof person[0]?.email === 'string' ? person[0].email : '',
    blocked,
  };
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** The calendar day in Lagos for a UTC timestamp, so a payment at 00:30 WAT is not filed under yesterday. */
export function lagosDate(iso: string): string | undefined {
  const when = new Date(iso);
  if (!iso || Number.isNaN(when.getTime())) return undefined;
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos', year: 'numeric', month: '2-digit', day: '2-digit' }).format(when);
}

/**
 * Where the customer comes back to after paying. Bachs refuses localhost, so a
 * checkout started from a developer's machine returns to the public site
 * (PUBLIC_BASE_URL) instead, which reads the same orders.
 */
function returnBase(origin: string) {
  const local = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|[^/]+\.localhost)(:\d+)?$/i.test(origin);
  const base = (process.env.PUBLIC_BASE_URL ?? '').replace(/\/+$/, '');
  return local && base ? base : origin;
}

/** Opens a Bachs checkout for this order and returns where to send the customer. */
export async function startPayment(input: { orderId: string; email: string; origin: string }) {
  const state = await payState(input.orderId);
  if (!state) return { ok: false as const, error: 'That order could not be found.' };
  if (state.blocked) return { ok: false as const, error: state.blocked };
  if (state.dueMinor <= 0) return { ok: false as const, error: 'This order is already paid in full.' };

  const email = (input.email || state.email).trim().toLowerCase();
  if (!EMAIL.test(email)) return { ok: false as const, error: 'Enter an email address for the receipt.' };

  const amountMinor = state.dueMinor;
  if (amountMinor < 10_000) return { ok: false as const, error: 'That amount is too small to pay by card. Please contact the studio for help.' };

  // Readable in her Bachs dashboard, unique per attempt (Bachs requires that).
  const reference = `${state.order.reference}-${crypto.randomUUID().slice(0, 8)}`;
  const { url } = await createCheckout({
    email,
    amountMinor,
    reference,
    returnUrl: `${returnBase(input.origin)}/pay/${state.order.id}`,
    metadata: {
      orderId: state.order.id,
      orderReference: state.order.reference,
      choice: 'full',
    },
  });
  return { ok: true as const, url };
}

/**
 * Checks a payment with Bachs and records it against its order, once.
 * Safe to call any number of times for the same checkout id.
 */
export async function confirmPayment(checkoutId: string): Promise<
  { ok: true; orderId: string; amountMinor: number; already: boolean } | { ok: false; status: string; orderId?: string }
> {
  const verified = await verifyCheckout(checkoutId);
  const orderId = typeof verified.metadata.orderId === 'string' ? verified.metadata.orderId : '';
  if (!isPaid(verified) || verified.currency !== 'NGN' || !orderId || verified.amountMinor <= 0) {
    return { ok: false, status: verified.paymentStatus || verified.status || 'unknown', orderId: orderId || undefined };
  }

  const sql = db();
  const seen = await sql`select id from payments where provider_ref = ${verified.checkoutId}` as Row[];
  if (seen.length) return { ok: true, orderId, amountMinor: verified.amountMinor, already: true };

  const when = lagosDate(verified.paidAt);
  // Bachs names methods in capitals, "NGN_BANK_TRANSFER" or "NGN_CARD".
  const method = /transfer/i.test(verified.method) ? 'transfer' : 'card';
  try {
    const order = await recordPayment({
      orderId,
      amountMinor: verified.amountMinor,
      method,
      receivedAt: when,
      note: `Bachs ${verified.reference || verified.checkoutId}${verified.method ? ` (${verified.method.replace(/_/g, ' ').toLowerCase()})` : ''}`,
      providerRef: verified.checkoutId,
    });
    if (!order) return { ok: false, status: 'order-missing', orderId };

    // Bachs keeps its fee before paying out, so it is a real cost of the
    // sale. Logged as an expense so Financials and the profit and loss are true.
    if (verified.feesMinor > 0) {
      await recordExpense({
        description: `Bachs fee, ${order.reference}`,
        category: 'fees',
        amountMinor: verified.feesMinor,
        spentAt: when,
        supplier: 'Bachs',
      }).catch((error) => console.error('[bachs] fee not recorded', error instanceof Error ? error.message : error));
    }
    return { ok: true, orderId, amountMinor: verified.amountMinor, already: false };
  } catch (error) {
    // Two doors arrived together and the other one recorded it first.
    const code = (error as { code?: string })?.code;
    if (code === '23505') return { ok: true, orderId, amountMinor: verified.amountMinor, already: true };
    throw error;
  }
}
