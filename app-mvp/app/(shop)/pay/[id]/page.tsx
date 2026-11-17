import { Check, MessageCircle } from '@/lib/icons';
import { PayForm } from '@/components/pay-form';
import { money } from '@/data/catalogue';
import { confirmPayment, payState } from '@/lib/online-payments';
import { getSettings } from '@/lib/settings';
import { paysInStore } from '@/data/settings';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Pay for your order | The Frame Shop',
  robots: { index: false, follow: false },
};

/**
 * One order's payment page. Linked from the order confirmation, the
 * customer's account, and the WhatsApp message the shop sends.
 *
 * Bachs sends the customer back here with `?checkout_id=chk_...`. That
 * checkout is checked with Bachs before anything is said or recorded; the page
 * never takes the address bar's word that a payment happened.
 */
export default async function PayPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ checkout_id?: string; placed?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const checkoutId = /^chk_[\w-]{4,100}$/.test(query.checkout_id ?? '') ? query.checkout_id! : '';

  let outcome: 'paid' | 'pending' | 'failed' | '' = '';
  if (checkoutId) {
    try {
      const result = await confirmPayment(checkoutId);
      outcome = result.ok && result.orderId === id ? 'paid'
        // A bank transfer can still be on its way when the customer comes back; the webhook records it when it lands.
        : !result.ok && ['processing', 'requires_action', 'requires_confirmation', 'open'].includes(result.status) ? 'pending'
          : 'failed';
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
        <h1>We could not load that order</h1>
        <p className="muted">Try refreshing the page. If it still does not load, check the link or message the shop.</p>
        <a className="btn btn-solid" href={`https://wa.me/${whatsapp}`} target="_blank" rel="noreferrer"><MessageCircle size={16} /> Message the shop</a>
      </main>
    );
  }

  const { order } = state;
  const firstName = order.customerName.split(' ')[0];
  // Pick up and pay at the studio: the next step is WhatsApp, not the card form.
  const inStore = order.fulfilment === 'collection' && paysInStore(order.note) && order.status !== 'cancelled';
  const storeMessage = [
    `Hello! I have placed order ${order.reference} on the website. I will pick it up and pay at the studio.`,
    '',
    ...order.items.map((item) => `${item.qty} x ${item.name}${[item.sizeLabel, item.finish].filter(Boolean).length ? `, ${[item.sizeLabel, item.finish].filter(Boolean).join(', ')}` : ''}`),
    '',
    `Total: ${money(state.totalMinor)}`,
    `Name: ${order.customerName}`,
    'Please confirm when it will be ready for pickup.',
  ].join('\n');
  const storeLink = `https://wa.me/${whatsapp}?text=${encodeURIComponent(storeMessage)}`;

  return (
    <main className="shell section pay-page">
      <p className="eyebrow">Order {order.reference}</p>
      <h1>{state.dueMinor <= 0 ? 'Paid in full' : `Hello ${firstName}`}</h1>

      {query.placed && !outcome ? (
        <p className="pay-banner is-ok" role="status"><Check size={16} /> Order {order.reference} is saved. {inStore ? 'One more step: send it to us on WhatsApp.' : 'Complete your payment below.'}</p>
      ) : null}

      {outcome === 'paid' ? (
        <p className="pay-banner is-ok" role="status"><Check size={16} /> Payment received — thank you! We’ve notified the workshop.</p>
      ) : outcome === 'pending' ? (
        <p className="pay-banner is-ok" role="status">Your payment is being processed. If you paid by bank transfer it can take a few minutes; this page will show it as paid once it arrives. Please do not pay again.</p>
      ) : outcome === 'failed' ? (
        <p className="pay-banner is-bad" role="alert">We could not confirm this payment yet. If your bank shows a debit, please do not pay again — message us with {order.reference} so we can check.</p>
      ) : null}

      <section className="pay-card">
        {order.items.map((item, index) => (
          <div className="pay-line" key={`${item.productSlug}-${index}`}>
            <span>{item.qty} × {item.name}<small>{[item.sizeLabel, item.finish].filter(Boolean).join(' · ')}</small></span>
            <b>{money(item.unitMinor * item.qty)}</b>
          </div>
        ))}
        <div className="pay-line is-muted">
          {order.fulfilment === 'collection' ? (
            <>
              <span>Studio pickup{inStore ? ', pay at the studio' : ''}<small>{business.address}</small></span>
              <b>Free</b>
            </>
          ) : (
            <>
              <span>Delivery{order.deliveryMinor ? (order.area ? ` (${order.area})` : '') : <small>Confirmed for {order.area || 'your area'}</small>}</span>
              <b>{order.deliveryMinor ? money(order.deliveryMinor) : 'Confirmed on WhatsApp'}</b>
            </>
          )}
        </div>
        <div className="pay-line is-total"><span>Total</span><b>{money(state.totalMinor)}</b></div>
        {state.paidMinor > 0 ? <div className="pay-line is-muted"><span>Paid so far</span><b>−{money(state.paidMinor)}</b></div> : null}
        {state.dueMinor > 0 ? <div className="pay-line is-due"><span>Amount due</span><b>{money(state.dueMinor)}</b></div> : null}
      </section>

      {state.dueMinor <= 0 ? (
        <p className="muted">Your order is paid in full. <a href="/account">View your orders</a>.</p>
      ) : inStore ? (
        <div className="pay-store">
          <h2>Pay when you pick up</h2>
          <p>Send your order to the studio on WhatsApp. We will confirm it and tell you when it is ready. You pay {money(state.dueMinor)} when you collect it at {business.address}.</p>
          <a className="btn btn-solid pay-store-go" href={storeLink} target="_blank" rel="noreferrer">
            <MessageCircle size={18} /> Send order on WhatsApp
          </a>
          {state.blocked ? null : (
            <details className="pay-store-online">
              <summary>Prefer to pay online now?</summary>
              <PayForm orderId={order.id} dueMinor={state.dueMinor} email={state.email} />
            </details>
          )}
        </div>
      ) : state.blocked ? (
        <div className="pay-off">
          <p>{state.blocked}</p>
          {order.status !== 'cancelled' ? <p>Please contact the studio and we will help you complete payment.</p> : null}
          <a className="btn btn-solid" href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(`Hello! I have placed order ${order.reference} and would like to complete payment.`)}`} target="_blank" rel="noreferrer">
            <MessageCircle size={16} /> Confirm on WhatsApp
          </a>
        </div>
      ) : (
        <>
          <PayForm
            orderId={order.id}
            dueMinor={state.dueMinor}
            email={state.email}
          />
          <div className="pay-alt">
            <a className="co-link" href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(`Hello! I have a question about paying for order ${order.reference}.`)}`} target="_blank" rel="noreferrer">
              <MessageCircle size={14} /> Need help? Message us on WhatsApp
            </a>
          </div>
        </>
      )}

      <nav className="pay-next" aria-label="What next">
        <a href="/account">Your orders</a>
        <a href="/shop">Continue shopping</a>
      </nav>
    </main>
  );
}
