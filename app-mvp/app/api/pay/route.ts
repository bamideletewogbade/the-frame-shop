import { body, caught, fail, json, text } from '@/lib/api';
import { guard, tooMany } from '@/lib/guard';
import { paystackConfigured } from '@/lib/paystack';
import { startPayment, type PayChoice } from '@/lib/online-payments';

/**
 * Paying for an order.
 *
 *   GET                             { enabled }: whether to offer "Pay now"
 *   POST { orderId, choice, email } { url }: where to send the customer
 *
 * Open to anyone holding the order's id, which is an unguessable UUID that
 * only the customer and the shop have. Paying someone else's order is not a
 * risk worth a sign in: the money still goes to the shop, against that order.
 */

export async function GET() {
  return json({ enabled: paystackConfigured() });
}

export async function POST(request: Request) {
  const verdict = guard(request, { bucket: 'pay', limit: 12, windowMs: 10 * 60_000, spends: false });
  if (!verdict.ok) return tooMany(verdict);

  const input = await body(request);
  const orderId = text(input.orderId, 60);
  if (!orderId) return fail('Which order?');
  const choice: PayChoice = input.choice === 'deposit' ? 'deposit' : 'full';

  try {
    const result = await startPayment({ orderId, choice, email: text(input.email, 120), origin: new URL(request.url).origin });
    return result.ok ? json({ url: result.url }) : fail(result.error);
  } catch (error) {
    return caught('pay', error);
  }
}
