import { body, caught, fail, json, text } from '@/lib/api';
import { guard, tooMany } from '@/lib/guard';
import { paystackConfigured } from '@/lib/paystack';
import { startPayment } from '@/lib/online-payments';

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
  if (input.choice !== undefined && input.choice !== 'full') return fail('Orders require full payment. Refresh the payment page to continue.');

  try {
    const result = await startPayment({ orderId, email: text(input.email, 120), origin: new URL(request.url).origin });
    return result.ok ? json({ url: result.url }) : fail(result.error);
  } catch (error) {
    // Paystack's refusals are the customer's to fix (a mistyped email) or the
    // shop's (a bad key); either way they are not "the database". Said plainly.
    const message = error instanceof Error ? error.message : '';
    if (message.startsWith('Paystack:')) {
      console.error('[pay]', message);
      if (/email/i.test(message)) return fail('Paystack did not accept that email address. Check it and try again.');
      return fail('Paystack could not start the payment just now. Please try again shortly or contact the studio.', 502);
    }
    return caught('pay', error);
  }
}
