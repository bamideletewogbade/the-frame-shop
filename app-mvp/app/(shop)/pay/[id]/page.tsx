import { Check, MessageCircle } from '@/lib/icons';
import { CopyText } from '@/components/copy-text';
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
        <h1>We could not load that order</h1>
        <p className="muted">Try refreshing the page. If it still does not load, check the link or message the shop.</p>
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
        <p className="pay-banner is-ok" role="status"><Check size={16} /> Order {order.reference} is saved. Complete your payment below.</p>
      ) : null}

      {outcome === 'paid' ? (
        <p className="pay-banner is-ok" role="status"><Check size={16} /> Payment received — thank you! We’ve notified the workshop.</p>
      ) : outcome === 'failed' ? (
        <p className="pay-banner is-bad" role="alert">We could not confirm this payment yet. If your bank shows a debit, please do not pay again — message us with {order.reference} so we can check.</p>
      ) : null}

      <section className="pay-card">
        {order.items.map((item, index) => (
          <div className="pay-line" key={`${item.productSlug}-${index}`}>
            <span>{item.qty} × {item.name}<small>{item.sizeLabel} · {item.finish}</small></span>
            <b>{money(item.unitMinor * item.qty)}</b>
          </div>
        ))}
        <div className="pay-line is-muted">
          {order.fulfilment === 'collection' ? (
            <>
              <span>Studio pickup<small>{business.address}</small></span>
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
      ) : state.blocked ? (
        <div className="pay-off">
          <p>
            {order.status === 'cancelled' ? state.blocked
              : business.accountNumber ? `Pay by bank transfer using ${order.reference} as the reference, then send your receipt on WhatsApp.`
                : `We’ll confirm delivery to ${order.area || 'your area'} and share payment details on WhatsApp (${order.phone || 'your number'}).`}
          </p>
          {order.status !== 'cancelled' && business.accountNumber ? (
            <dl className="spec">
              <div><dt>Bank</dt><dd>{business.bankName}</dd></div>
              <div><dt>Account name</dt><dd>{business.accountName}</dd></div>
              <div><dt>Account number</dt><dd><CopyText value={business.accountNumber} label="account number" /></dd></div>
              <div><dt>Reference</dt><dd><CopyText value={order.reference} label="reference" /></dd></div>
            </dl>
          ) : null}
          <a className="btn btn-solid" href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(`Hello! I have placed order ${order.reference} and would like to complete payment.`)}`} target="_blank" rel="noreferrer">
            <MessageCircle size={16} /> Confirm on WhatsApp
          </a>
        </div>
      ) : (
        <>
          <PayForm
            orderId={order.id}
            dueMinor={state.dueMinor}
            depositMinor={state.depositMinor}
            depositPct={state.depositPct}
            email={state.email}
          />
          <div className="pay-alt">
            {business.accountNumber ? (
              <details>
                <summary>Prefer direct bank transfer?</summary>
                <dl className="spec">
                  <div><dt>Bank</dt><dd>{business.bankName}</dd></div>
                  <div><dt>Account name</dt><dd>{business.accountName}</dd></div>
                  <div><dt>Account number</dt><dd><CopyText value={business.accountNumber} label="account number" /></dd></div>
                  <div><dt>Reference</dt><dd><CopyText value={order.reference} label="reference" /></dd></div>
                </dl>
              </details>
            ) : null}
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
