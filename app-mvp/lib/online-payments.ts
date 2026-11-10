/**
 * Paying for an order online: what can be paid, starting it, and recording it.
 *
 * SERVER ONLY. Three doors lead here: the pay page (/pay/<order>), Paystack's
 * webhook, and the return from Paystack's checkout. Whichever arrives first
 * records the payment; the others find it already there, because the payment
 * carries Paystack's reference and that reference is unique.
 *
 * AMOUNTS ARE DECIDED HERE, never by the browser. The page asks for "deposit"
 * or "full" and this works out what that means for the order as it stands now.
 */

import { db } from '@/lib/db';
import { findOrder, recordExpense, recordPayment } from '@/lib/repo';
import { getSettings } from '@/lib/settings';
import { initialize, paystackConfigured, verifyTransaction } from '@/lib/paystack';
import { orderTotal, type Order } from '@/data/admin-store';

type Row = Record<string, unknown>;

export type PayChoice = 'deposit' | 'full';

export type PayState = {
  order: Order;
  totalMinor: number;
  paidMinor: number;
  dueMinor: number;
  /** What a down payment would be now, or null when only the full amount is offered. */
  depositMinor: number | null;
  depositPct: number;
  /** The signed in account's email, when the order is tied to one. Paystack needs an email. */
  email: string;
  /** Why it cannot be paid online, when it cannot. */
  blocked: string;
};

const roundUp100 = (minor: number) => Math.ceil(minor / 10_000) * 10_000; // to the next ₦100

export async function payState(orderId: string): Promise<PayState | null> {
  const order = await findOrder(orderId);
  if (!order) return null;

  const sql = db();
  const [quote, person] = await Promise.all([
    sql`select deposit_pct from quotes where order_id = ${orderId} limit 1` as Promise<Row[]>,
    sql`select c.email from orders o join customers c on c.id = o.customer_id where o.id = ${orderId}` as Promise<Row[]>,
  ]);
  const { payments } = await getSettings();

  // A quote set its own deposit when it was agreed; that wins over the default.
  const depositPct = quote.length ? Number(quote[0].deposit_pct) || 0 : payments.depositPct;
  const totalMinor = orderTotal(order);
  const paidMinor = order.paidMinor;
  const dueMinor = Math.max(0, totalMinor - paidMinor);

  let depositMinor: number | null = null;
  if (depositPct > 0 && depositPct < 100) {
    const owedForDeposit = roundUp100((totalMinor * depositPct) / 100) - paidMinor;
    if (owedForDeposit > 0 && owedForDeposit < dueMinor) depositMinor = owedForDeposit;
  }

  const blocked = order.status === 'cancelled' ? 'This order was cancelled.'
    : dueMinor <= 0 ? ''
      : !paystackConfigured() ? 'Online payment is not switched on yet.'
        : '';

  return {
    order, totalMinor, paidMinor, dueMinor, depositMinor, depositPct,
    email: typeof person[0]?.email === 'string' ? person[0].email : '',
    blocked,
  };
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Opens a Paystack checkout for this order and returns where to send the customer. */
export async function startPayment(input: { orderId: string; choice: PayChoice; email: string; origin: string }) {
  const state = await payState(input.orderId);
  if (!state) return { ok: false as const, error: 'That order could not be found.' };
  if (state.blocked) return { ok: false as const, error: state.blocked };
  if (state.dueMinor <= 0) return { ok: false as const, error: 'This order is already paid in full.' };

  const email = (input.email || state.email).trim().toLowerCase();
  if (!EMAIL.test(email)) return { ok: false as const, error: 'Enter an email address for the receipt.' };

  const amountMinor = input.choice === 'deposit' && state.depositMinor ? state.depositMinor : state.dueMinor;
  if (amountMinor < 10_000) return { ok: false as const, error: 'That amount is too small to pay by card. Pay by transfer instead.' };

  // Readable in her Paystack dashboard, unique per attempt.
  const reference = `${state.order.reference}-${crypto.randomUUID().slice(0, 8)}`;
  const { authorizationUrl } = await initialize({
    email,
    amountMinor,
    reference,
    callbackUrl: `${input.origin}/pay/${state.order.id}`,
    metadata: {
      orderId: state.order.id,
      orderReference: state.order.reference,
      choice: input.choice,
      custom_fields: [
        { display_name: 'Order', variable_name: 'order', value: state.order.reference },
        { display_name: 'Paying', variable_name: 'paying', value: amountMinor === state.dueMinor ? 'In full' : `Down payment (${state.depositPct}%)` },
      ],
    },
  });
  return { ok: true as const, url: authorizationUrl };
}

/**
 * Checks a payment with Paystack and records it against its order, once.
 * Safe to call any number of times for the same reference.
 */
export async function confirmPayment(reference: string): Promise<
  { ok: true; orderId: string; amountMinor: number; already: boolean } | { ok: false; status: string; orderId?: string }
> {
  const verified = await verifyTransaction(reference);
  const orderId = typeof verified.metadata.orderId === 'string' ? verified.metadata.orderId : '';
  if (verified.status !== 'success' || verified.currency !== 'NGN' || !orderId) {
    return { ok: false, status: verified.status || 'unknown', orderId: orderId || undefined };
  }

  const sql = db();
  const seen = await sql`select id from payments where provider_ref = ${verified.reference}` as Row[];
  if (seen.length) return { ok: true, orderId, amountMinor: verified.amountMinor, already: true };

  const when = /^\d{4}-\d{2}-\d{2}/.test(verified.paidAt) ? verified.paidAt.slice(0, 10) : undefined;
  try {
    const order = await recordPayment({
      orderId,
      amountMinor: verified.amountMinor,
      method: 'card',
      receivedAt: when,
      note: `Paystack ${verified.reference}${verified.channel ? ` (${verified.channel})` : ''}`,
      providerRef: verified.reference,
    });
    if (!order) return { ok: false, status: 'order-missing', orderId };

    // Paystack keeps its fee before paying out, so it is a real cost of the
    // sale. Logged as an expense so Financials and the profit and loss are true.
    if (verified.feesMinor > 0) {
      await recordExpense({
        description: `Paystack fee, ${order.reference}`,
        category: 'fees',
        amountMinor: verified.feesMinor,
        spentAt: when,
        supplier: 'Paystack',
      }).catch((error) => console.error('[paystack] fee not recorded', error instanceof Error ? error.message : error));
    }
    return { ok: true, orderId, amountMinor: verified.amountMinor, already: false };
  } catch (error) {
    // Two doors arrived together and the other one recorded it first.
    const code = (error as { code?: string })?.code;
    if (code === '23505') return { ok: true, orderId, amountMinor: verified.amountMinor, already: true };
    throw error;
  }
}
