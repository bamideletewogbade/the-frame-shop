'use client';

import { useEffect, useState } from 'react';
import { WallDesignReview } from '@/components/wall-design-review';
import { AdminShell } from '@/components/admin-shell';
import { money } from '@/data/catalogue';
import {
  ORDER_STATUS, PAYMENT_LABEL, orderTotal, outstanding,
  type Order, type OrderStatus, type PaymentStatus, type Store,
} from '@/data/admin-store';
import { fetchStore, patchOrder } from '@/lib/admin-client';
import { NewOrder } from '@/components/admin-new-order';
import { waNumber } from '@/lib/phone';

const label = (id: string) => ORDER_STATUS.find((s) => s.id === id)?.label ?? id;

type Patch = Partial<Pick<Order, 'status' | 'payment' | 'paidMinor' | 'dueDate' | 'note' | 'area'>>;

export default function AdminOrders() {
  const [store, setStore] = useState<Store | null>(null);
  const [filter, setFilter] = useState<'live' | 'all'>('live');
  const [openId, setOpenId] = useState<string | null>(null);
  const [failed, setFailed] = useState('');
  const [query, setQuery] = useState('');
  const [copied, setCopied] = useState('');

  useEffect(() => {
    fetchStore().then((result) => {
      setStore(result.store);
      if (!result.ok) setFailed(result.error);
    });
  }, []);

  if (!store) return <AdminShell current="/admin/orders" title="Orders">Loading...</AdminShell>;

  /**
   * Changes the row on screen straight away, then saves.
   *
   * Waiting for the round trip before moving the select made every change feel
   * broken on a Lagos connection. If the save fails the row is put back exactly
   * as it was and the reason is shown, so the screen never quietly disagrees
   * with the database.
   */
  function update(id: string, patch: Patch) {
    const before = store?.orders.find((order) => order.id === id);
    if (!before) return;

    setFailed('');
    setStore((current) => current && ({
      ...current,
      orders: current.orders.map((order) => order.id === id ? { ...order, ...patch } : order),
    }));

    patchOrder(id, patch)
      .then((saved) => {
        setStore((current) => current && ({
          ...current,
          orders: current.orders.map((order) => order.id === id ? saved : order),
        }));
      })
      .catch((error: unknown) => {
        setStore((current) => current && ({
          ...current,
          orders: current.orders.map((order) => order.id === id ? before : order),
        }));
        setFailed(error instanceof Error ? error.message : 'That change did not save.');
      });
  }

  // Searching looks through every order, finished ones included: a customer
  // who rings about last month's frame is not "active", and still needs finding.
  const wanted = query.trim().toLowerCase();
  const rows = wanted
    ? store.orders.filter((o) => `${o.reference} ${o.customerName} ${o.phone} ${o.area}`.toLowerCase().includes(wanted))
    : filter === 'live'
      ? store.orders.filter((o) => o.status !== 'delivered' && o.status !== 'cancelled')
      : store.orders;

  return (
    <AdminShell current="/admin/orders" title="Orders" lead="Every order from the shop, WhatsApp, Instagram or the counter.">
      {failed ? <p className="ad-fail" role="alert">{failed}</p> : null}

      {/* New orders go on top of the list, and the list switches to Everything
          so a newly saved order is never written to a filter that hides it. */}
      <NewOrder products={store.products} onCreated={(order) => {
        setStore((current) => current && ({ ...current, orders: [order, ...current.orders] }));
        setOpenId(order.id);
      }} />

      <div className="ad-panel">
        <header>
          <h2>{rows.length} order{rows.length === 1 ? '' : 's'}</h2>
          <div className="ord-tools">
            <input className="ad-input" type="search" value={query} placeholder="Find by name, phone or reference"
              aria-label="Find an order by name, phone or reference" onChange={(e) => setQuery(e.target.value)} />
            <button type="button" aria-pressed={!wanted && filter === 'live'} className={!wanted && filter === 'live' ? 'ad-btn ad-btn-primary' : 'ad-btn'} onClick={() => { setQuery(''); setFilter('live'); }}>Active</button>
            <button type="button" aria-pressed={!wanted && filter === 'all'} className={!wanted && filter === 'all' ? 'ad-btn ad-btn-primary' : 'ad-btn'} onClick={() => { setQuery(''); setFilter('all'); }}>All</button>
          </div>
        </header>

        {rows.length === 0 ? (
          <div className="row"><span className="muted">
            {wanted ? `No order matches “${query.trim()}”.` : filter === 'live' ? 'No active orders. Finished and cancelled ones are under All.' : 'No orders yet.'}
          </span></div>
        ) : null}

        {rows.map((order) => {
          const isOpen = openId === order.id;
          const due = outstanding(order);
          return (
            <div key={order.id}>
              <div className="row row-orders">
                <div>
                  <strong>{order.reference} · {order.customerName}</strong>
                  <small>{order.phone} · {order.area} · {order.channel.replace('_', ' ')}</small>
                </div>
                <div className="muted">{order.items.map((i) => `${i.name} x${i.qty}`).join(', ')}</div>
                {/* The two questions asked of every order: where is it, and has it been paid for. */}
                <div className="ord-state">
                  <span className="money">{money(orderTotal(order))}</span>
                  <span className={`pill pill-${order.status}`}>{label(order.status)}</span>
                  {order.status !== 'cancelled' ? <span className={`pill pill-${order.payment}`}>{PAYMENT_LABEL[order.payment] ?? order.payment}</span> : null}
                </div>
                <button type="button" className="ad-btn" aria-expanded={isOpen} onClick={() => setOpenId(isOpen ? null : order.id)}>
                  {isOpen ? 'Close' : 'Open'}
                </button>
              </div>

              {isOpen ? (
                <div className="row" style={{ background: 'var(--sunk)', display: 'grid', gap: 16 }}>
                  <div style={{ display: 'grid', gap: 6 }}>
                    {order.items.map((item) => (
                      <div key={item.productSlug} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: '.9375rem' }}>
                        <span>{item.name} · {item.sizeLabel} · {item.finish} x{item.qty}</span>
                        <span className="money">{money(item.unitMinor * item.qty)}</span>
                      </div>
                    ))}
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: '.9375rem' }} className="muted">
                      <span>Delivery to {order.area}</span><span className="money">{money(order.deliveryMinor)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, borderTop: '1px solid var(--line-2)', paddingTop: 8 }}>
                      <strong>Total</strong><span className="money">{money(orderTotal(order))}</span>
                    </div>
                    {due > 0 ? (
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, color: 'var(--brass)' }}>
                        <strong>Still owing</strong><span className="money">{money(due)}</span>
                      </div>
                    ) : null}
                  </div>

                  {/* A custom frame order carries the customer's photo, kept private
                      and only openable from here. */}
                  {(() => {
                    const photo = /wall-images\?id=([\w-]+)/.exec(order.note)?.[1];
                    return photo ? (
                      <a className="od-photo" href={`/api/admin/wall-images?id=${photo}`} target="_blank" rel="noreferrer">
                        <img src={`/api/admin/wall-images?id=${photo}`} alt="The customer's photo to frame" />
                        <span>Customer's photo · open full size to print</span>
                      </a>
                    ) : null;
                  })()}

                  {order.approvedDesign ? <WallDesignReview design={order.approvedDesign.design} selected={order.approvedDesign.design.selectedOptionId || ''} rooms={order.approvedDesign.rooms ?? 1} deliveryMinor={order.deliveryMinor} depositPct={0} locked /> : null}
                  <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
                    <label style={{ display: 'grid', gap: 5, fontSize: '.8125rem', color: 'var(--warm)' }}>
                      Where it has got to
                      <select className="ad-select" value={order.status} onChange={(e) => update(order.id, { status: e.target.value as OrderStatus })}>
                        {ORDER_STATUS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                      </select>
                    </label>
                    <label style={{ display: 'grid', gap: 5, fontSize: '.8125rem', color: 'var(--warm)' }}>
                      Payment
                      <select className="ad-select" value={order.payment} onChange={(e) => {
                        const payment = e.target.value as PaymentStatus;
                        update(order.id, { payment, paidMinor: payment === 'paid' ? orderTotal(order) : payment === 'unpaid' ? 0 : order.paidMinor });
                      }}>
                        {Object.entries(PAYMENT_LABEL).map(([id, text]) => <option key={id} value={id}>{text}</option>)}
                      </select>
                    </label>
                    <label style={{ display: 'grid', gap: 5, fontSize: '.8125rem', color: 'var(--warm)' }}>
                      Promised for
                      {!order.dueDate ? <small>Awaiting full payment or a confirmed production date</small> : null}
                      <input className="ad-input" type="date" value={order.dueDate} onChange={(e) => update(order.id, { dueDate: e.target.value })} />
                    </label>
                  </div>

                  <label style={{ display: 'grid', gap: 5, fontSize: '.8125rem', color: 'var(--warm)' }}>
                    Note
                    <textarea className="ad-input" rows={3} defaultValue={order.note} placeholder="Anything the workshop or the driver needs to know"
                      onBlur={(e) => update(order.id, { note: e.target.value.trim() })} />
                  </label>

                  {waNumber(order.phone) ? (
                    <a className="ad-btn" target="_blank" rel="noreferrer"
                      href={`https://wa.me/${waNumber(order.phone)}?text=${encodeURIComponent(
                        `Hello ${order.customerName}, an update on your order ${order.reference}: `,
                      )}`}>
                      Message {order.customerName} on WhatsApp
                    </a>
                  ) : null}

                  {/* The customer's own pay page: the full outstanding
                      amount by card or transfer, through Bachs. Recorded on
                      this order by itself once they pay. */}
                  {due > 0 && order.status !== 'cancelled' ? (
                    <div className="od-pay">
                      {waNumber(order.phone) ? (
                        <a className="ad-btn ad-btn-primary" target="_blank" rel="noreferrer"
                          href={`https://wa.me/${waNumber(order.phone)}?text=${encodeURIComponent(
                            `Hello ${order.customerName}, here is the secure link to pay for order ${order.reference} (${money(due)} left to pay). You can pay the full outstanding balance by card or bank transfer here:\n${window.location.origin}/pay/${order.id}`,
                          )}`}>
                          Send payment link
                        </a>
                      ) : null}
                      <button type="button" className="ad-btn" onClick={() => {
                        void navigator.clipboard?.writeText(`${window.location.origin}/pay/${order.id}`).then(() => {
                          setCopied(order.id);
                          window.setTimeout(() => setCopied((current) => current === order.id ? '' : current), 2000);
                        }).catch(() => {});
                      }}>{copied === order.id ? 'Link copied' : 'Copy payment link'}</button>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </AdminShell>
  );
}

