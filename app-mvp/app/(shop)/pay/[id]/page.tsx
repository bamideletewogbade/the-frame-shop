import { Check, MessageCircle } from '@/lib/icons';
import { PayForm } from '@/components/pay-form';
import { money } from '@/data/catalogue';
import { confirmPayment, payState } from '@/lib/online-payments';
import { getSettings } from '@/lib/settings';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Pay for your order | The Frame Shop',
  robots: { index: false, follow: false },
};

/**
 * One order's payment page. Linked from the order confirmation, the
 * customer's account, and the WhatsApp message the shop sends.
 *
 * Paystack sends the customer back here with `?reference=...`. That reference
 * is checked with Paystack before anything is said or recorded; the page never
 * takes the address bar's word that a payment happened.
 */
export default async function PayPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ reference?: string; trxref?: string; placed?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const reference = query.reference || query.trxref || '';

  let outcome: 'paid' | 'failed' | '' = '';
  if (reference) {
    try {
      const result = await confirmPayment(reference);
      outcome = result.ok && result.orderId === id ? 'paid' : 'failed';
    } catch (error) {
      console.error('[pay page] confirm failed', error instanceof Error ? error.message : error);
      outcome = 'failed';
    }
  }

  // A database blip shows a sentence and the WhatsApp link, never a crash page.
  const [state, { business }] = await Promise.all([
    payState(id).catch((error) => {
      console.error('[pay page] could not load the order', error instanceof Error ? error.message : error);
      return null;
    }),
    getSettings(),
  ]);
  const whatsapp = business.whatsapp;

  if (!state) {
    return (
      <main className="shell section pay-page">
        <h1>That order could not be found</h1>
        <p className="muted">Check the link, or message the shop.</p>
        <a className="btn btn-solid" href={`https://wa.me/${whatsapp}`} target="_blank" rel="noreferrer"><MessageCircle size={16} /> Message the shop</a>
      </main>
    );
  }

  const { order } = state;
  const firstName = order.customerName.split(' ')[0];

  return (
    <main className="shell section pay-page">
      <p className="eyebrow">Order {order.reference}</p>
      <h1>{state.dueMinor <= 0 ? 'Paid in full' : `Hello ${firstName}`}</h1>

      {query.placed && !outcome ? (
        <p className="pay-banner is-ok" role="status"><Check size={16} /> Order {order.reference} is placed. Nothing has been charged yet.</p>
      ) : null}

      {outcome === 'paid' ? (
        <p className="pay-banner is-ok" role="status"><Check size={16} /> Payment received, thank you. The shop has been told.</p>
      ) : outcome === 'failed' ? (
        <p className="pay-banner is-bad" role="alert">That payment did not go through. Nothing was taken. You can try again below.</p>
      ) : null}

      <section className="pay-card">
        {order.items.map((item) => (
          <div className="pay-line" key={`${item.productSlug}-${item.sizeLabel}`}>
            <span>{item.qty} x {item.name}<small>{item.sizeLabel} · {item.finish}</small></span>
            <b>{money(item.unitMinor * item.qty)}</b>
          </div>
        ))}
        <div className="pay-line is-muted">
          <span>Delivery{order.deliveryMinor ? '' : <small>Confirmed by the shop for your area</small>}</span>
          <b>{order.deliveryMinor ? money(order.deliveryMinor) : 'To follow'}</b>
        </div>
        <div className="pay-line is-total"><span>Total</span><b>{money(state.totalMinor)}</b></div>
        {state.paidMinor > 0 ? <div className="pay-line is-muted"><span>Paid so far</span><b>−{money(state.paidMinor)}</b></div> : null}
        {state.dueMinor > 0 ? <div className="pay-line is-due"><span>Left to pay</span><b>{money(state.dueMinor)}</b></div> : null}
      </section>

      {state.dueMinor <= 0 ? (
        <p className="muted">Nothing left to pay. The shop will be in touch about delivery. <a href="/account">See your orders</a>.</p>
      ) : state.blocked ? (
        <div className="pay-off">
          <p>
            {order.status === 'cancelled' ? state.blocked
              : business.accountNumber ? `Pay by bank transfer, using ${order.reference} as the reference. The shop confirms delivery to ${order.area || 'your area'} on WhatsApp.`
                : `The shop will confirm delivery to ${order.area || 'your area'} and send you how to pay on WhatsApp, to ${order.phone || 'your number'}.`}
          </p>
          {order.status !== 'cancelled' && business.accountNumber ? (
            <dl className="spec">
              <div><dt>Bank</dt><dd>{business.bankName}</dd></div>
              <div><dt>Account name</dt><dd>{business.accountName}</dd></div>
              <div><dt>Account number</dt><dd>{business.accountNumber}</dd></div>
              <div><dt>Reference</dt><dd>{order.reference}</dd></div>
            </dl>
          ) : null}
          <a className="btn btn-line" href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(`Hello! I would like to pay for order ${order.reference}.`)}`} target="_blank" rel="noreferrer">
            <MessageCircle size={16} /> Message the shop
          </a>
        </div>
      ) : (
        <PayForm
          orderId={order.id}
          dueMinor={state.dueMinor}
          depositMinor={state.depositMinor}
          depositPct={state.depositPct}
          email={state.email}
        />
      )}
    </main>
  );
}
