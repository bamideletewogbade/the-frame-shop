import { validSignature } from '@/lib/paystack';
import { confirmPayment } from '@/lib/online-payments';

/**
 * Paystack tells the shop a payment went through.
 *
 * Set this URL in the Paystack dashboard, Settings > API Keys & Webhooks:
 *   https://<the shop's domain>/api/paystack/webhook
 *
 * WHY A WEBHOOK AS WELL AS THE RETURN PAGE. A customer who pays and then loses
 * signal, or closes the tab, never comes back to /pay. The payment is still
 * real, so Paystack calls here and it is recorded anyway.
 *
 * The body is never believed on its own: the signature proves it came from
 * Paystack, and confirmPayment asks Paystack again before recording anything.
 */
export async function POST(request: Request) {
  const raw = await request.text();
  if (!await validSignature(raw, request.headers.get('x-paystack-signature'))) {
    return new Response('bad signature', { status: 401 });
  }

  let event: { event?: string; data?: { reference?: string } };
  try { event = JSON.parse(raw); } catch { return new Response('bad body', { status: 400 }); }

  if (event.event === 'charge.success' && event.data?.reference) {
    try {
      await confirmPayment(event.data.reference);
    } catch (error) {
      // A 500 makes Paystack retry later, which is what we want if Neon blinked.
      console.error('[paystack webhook]', error instanceof Error ? error.message : error);
      return new Response('retry', { status: 500 });
    }
  }
  return new Response('ok');
}
