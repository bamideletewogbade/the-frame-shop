'use client';

import { useEffect, useState } from 'react';
import { ArrowRight, Check, Package, Star } from '@/lib/icons';
import { useAccount } from '@/components/account';
import { CustomerSettings } from '@/components/customer-settings';
import { PayNow } from '@/components/pay-now';
import { deviceOrders, type DeviceOrder } from '@/lib/device-orders';
import { money } from '@/data/catalogue';

/**
 * The customer's own page: who they are, and what they have ordered.
 *
 * RENDERED ON THE CLIENT, on purpose. This page has nothing a search engine
 * should index and everything a customer should only see when signed in, and
 * the session already lives in a cookie the API reads. Server rendering it
 * would mean a second way of resolving the session and a second place to get it
 * wrong.
 */

type Order = {
  id: string;
  reference: string; status: string; payment: string; area: string;
  dueDate: string; createdAt: string; totalMinor: number; paidMinor: number;
  items: Array<{ slug: string; name: string; sizeLabel: string; finish: string; qty: number; unitMinor: number }>;
};

const STATUS: Record<string, string> = {
  new: 'Received', confirmed: 'Confirmed', in_production: 'Being made', ready: 'Ready',
  out_for_delivery: 'On the way', delivered: 'Delivered', cancelled: 'Cancelled',
};

const PAYMENT: Record<string, string> = {
  unpaid: 'Not paid yet', part_paid: 'Part paid', paid: 'Paid',
};

/** Opens the review page for a delivered order (the same page the shop sends on WhatsApp). */
function ReviewOrder({ orderId }: { orderId: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function open() {
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/account/review', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ orderId }),
      });
      const data = await response.json().catch(() => ({})) as { url?: string; error?: string };
      if (!response.ok || !data.url) throw new Error(data.error || 'That did not open. Try again.');
      window.location.href = data.url;
    } catch (failure) {
      setBusy(false);
      setError(failure instanceof Error ? failure.message : 'That did not open. Try again.');
    }
  }
  return (
    <>
      {error ? <small role="alert">{error}</small> : null}
      <button type="button" className="btn btn-line" onClick={open} disabled={busy}>
        <Star size={16} aria-hidden="true" /> {busy ? 'Opening…' : 'Review your order'}
      </button>
    </>
  );
}

export default function AccountPage() {
  const { customer, ready, signOut, ask } = useAccount();
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [notice, setNotice] = useState('');
  const [orderError, setOrderError] = useState('');
  const [retry, setRetry] = useState(0);
  const [device, setDevice] = useState<DeviceOrder[]>([]);
  useEffect(() => { setDevice(deviceOrders()); }, []);

  // The Google callback sends people back here with a message when something
  // went wrong, because there is nowhere better to tell them.
  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get('notice');
    if (value) {
      setNotice(value);
      window.history.replaceState({}, '', '/account');
    }
  }, []);

  useEffect(() => {
    if (!customer) { setOrders(null); return; }
    const controller = new AbortController();
    setOrders(null); setOrderError('');
    fetch('/api/account/orders', { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error('Your orders could not be loaded. Please try again.');
        return response.json() as Promise<{ orders: Order[] }>;
      })
      .then((data) => setOrders(data.orders ?? []))
      .catch((error) => { if (!controller.signal.aborted) setOrderError(error instanceof Error ? error.message : 'Could not load your orders.'); });
    return () => controller.abort();
  }, [customer, retry]);

  if (!ready) {
    return <main className="shell section"><p className="acc-quiet">One moment...</p></main>;
  }

  if (!customer) {
    return (
      <main className="shell section acc-page">
        <h1>Your orders</h1>
        {notice ? <p className="acc-error" role="alert">{notice}</p> : null}

        {/* Guests: what was ordered on this phone or computer, each with the
            way back to paying for it. No account needed. */}
        {device.length ? (
          <section className="acc-orders">
            <h2><Package size={17} /> Ordered on this device</h2>
            {device.map((order) => (
              <a className="acc-device" key={order.id} href={`/pay/${order.id}`}>
                <span>
                  <strong>{order.reference}</strong>
                  <small>Placed {new Date(order.placedAt).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })}</small>
                </span>
                {order.totalMinor ? <span className="price">{money(order.totalMinor)}</span> : null}
                <em>View and pay <ArrowRight size={14} /></em>
              </a>
            ))}
          </section>
        ) : (
          <p className="acc-quiet">Orders you place on this device appear here, with the link to pay for them. No account needed.</p>
        )}

        <div className="acc-signup">
          <p><b>Sign in to access your orders across devices</b> and save your delivery addresses.</p>
          <div className="hero-actions">
            <button type="button" className="btn btn-solid" onClick={() => ask('/account')}>Sign in or create account</button>
            <a className="btn btn-line" href="/shop">Browse frames <ArrowRight size={16} /></a>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="shell section acc-page">
      <header className="acc-head">
        <div>
          <p className="eyebrow">Your account</p>
          <h1>{customer.name}</h1>
          <p className="acc-quiet">
            {customer.email}
            {customer.phone ? ` · ${customer.phone}` : ''}
          </p>
        </div>
        <button type="button" className="btn btn-line" onClick={signOut}>Sign out</button>
      </header>

      {notice ? <p className="acc-error" role="alert">{notice}</p> : null}

      <section className="acc-orders">
        <h2><Package size={17} /> Your orders</h2>

        {orderError ? (
          <div role="alert"><p className="acc-error">{orderError}</p><button type="button" className="btn btn-line" onClick={() => setRetry((value) => value + 1)}>Try again</button></div>
        ) : orders === null ? (
          <p className="acc-quiet">Loading your orders...</p>
        ) : orders.length === 0 ? (
          <div className="acc-empty">
            <p>You have not ordered anything yet.</p>
            <a className="btn btn-brass" href="/shop">Browse frames <ArrowRight size={16} /></a>
          </div>
        ) : orders.map((order) => (
          <article className="acc-order" key={order.reference}>
            <header>
              <div>
                <strong>{order.reference}</strong>
                <small>Placed {order.createdAt} · {order.area || 'Delivery to be confirmed'}</small>
              </div>
              <div className="acc-tags">
                <span className={`acc-tag s-${order.status}`}>{STATUS[order.status] ?? order.status}</span>
                <span className={order.payment === 'paid' ? 'acc-tag paid' : 'acc-tag'}>
                  {order.payment === 'paid' ? <Check size={12} /> : null}
                  {PAYMENT[order.payment] ?? order.payment}
                </span>
              </div>
            </header>

            {order.items.map((item, index) => (
              <div className="acc-line" key={`${item.slug}-${index}`}>
                <span>
                  {item.slug && item.slug !== 'custom-frame' ? <a href={`/shop/${item.slug}`}>{item.name}</a> : <span>{item.name}</span>}
                  <small>{item.sizeLabel} · {item.finish}</small>
                </span>
                <span className="acc-qty">&times;{item.qty}</span>
                <span className="price">{money(item.unitMinor * item.qty)}</span>
              </div>
            ))}

            <footer>
              <span>{order.dueDate ? `Ready by ${order.dueDate}` : 'Date confirmed upon payment'}</span>
              <strong className="price">{money(order.totalMinor)}</strong>
            </footer>
            {order.payment !== 'paid' && order.status !== 'cancelled' && order.id ? (
              <div className="acc-pay">
                {order.paidMinor > 0 ? <small>{money(order.totalMinor - order.paidMinor)} balance remaining</small> : <span />}
                <PayNow orderId={order.id} label={order.paidMinor > 0 ? 'Pay balance' : 'Pay now'} />
              </div>
            ) : null}
            {order.status === 'delivered' && order.id ? (
              <div className="acc-pay">
                <small>How did we do?</small>
                <ReviewOrder orderId={order.id} />
              </div>
            ) : null}
          </article>
        ))}
      </section>

      <CustomerSettings />
    </main>
  );
}
