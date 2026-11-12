import { validSignature } from '@/lib/bachs';
import { confirmPayment } from '@/lib/online-payments';

/**
 * Bachs tells the shop a payment went through.
 *
 * Add this URL in the Bachs Developer Portal, Webhooks, subscribed to
 * collection.succeeded and checkout.completed:
 *   https://<the shop's domain>/api/bachs/webhook
 * Then copy that endpoint's signing secret into BACHS_WEBHOOK_SECRET.
 *
 * WHY A WEBHOOK AS WELL AS THE RETURN PAGE. A customer who pays by transfer,
 * or pays and then loses signal, never comes back to /pay. The payment is
 * still real, so Bachs calls here and it is recorded anyway.
 *
 * The body is never believed on its own: the signature proves it came from
 * Bachs, and confirmPayment asks Bachs again before recording anything.
 * Duplicates are harmless: a payment is recorded once per checkout id.
 */
const PAID_EVENTS = new Set(['collection.succeeded', 'checkout.completed']);

export async function POST(request: Request) {
  const raw = await request.text();
  // Bachs does not retry a 400, which is right for a forged or stale delivery.
  if (!await validSignature(raw, request.headers)) {
    return new Response('bad signature', { status: 400 });
  }

  let event: { type?: string; data?: { checkout_id?: string } };
  try { event = JSON.parse(raw); } catch { return new Response('bad body', { status: 400 }); }

  const checkoutId = event.data?.checkout_id;
  if (event.type && PAID_EVENTS.has(event.type) && checkoutId) {
    try {
      await confirmPayment(checkoutId);
    } catch (error) {
      // A 500 makes Bachs retry later, which is what we want if Neon blinked.
      console.error('[bachs webhook]', error instanceof Error ? error.message : error);
      return new Response('retry', { status: 500 });
    }
  }
  return new Response('ok');
}
