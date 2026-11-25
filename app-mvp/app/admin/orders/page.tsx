'use client';

import { useEffect, useState } from 'react';
import { WallDesignReview } from '@/components/wall-design-review';
import { AdminShell } from '@/components/admin-shell';
import { money } from '@/data/catalogue';
import {
  ORDER_STATUS, PAYMENT_LABEL, orderTotal, outstanding, extractOrderPhoto, mergeOrderPhoto, lagosToday,
  type Order, type OrderStatus, type Store,
} from '@/data/admin-store';
import { fetchStore, patchOrder } from '@/lib/admin-client';
import { NewOrder } from '@/components/admin-new-order';
import { waNumber } from '@/lib/phone';
import { shareableOrigin } from '@/lib/public-url';

const label = (id: string) => ORDER_STATUS.find((s) => s.id === id)?.label ?? id;

/** How the order reached the shop, in her words. */
const CHANNEL_LABEL: Record<Order['channel'], string> = {
  shop: 'Website', whatsapp: 'WhatsApp', instagram: 'Instagram', walk_in: 'In person',
};

const METHODS = [
  { id: 'transfer', label: 'Bank transfer' },
  { id: 'cash', label: 'Cash' },
  { id: 'pos', label: 'POS' },
  { id: 'card', label: 'Card online' },
  { id: 'other', label: 'Something else' },
];

const PAGE_SIZE = 20;

/** Page numbers to show: always the first and last, the current one and its neighbours, gaps as null. */
function pageList(current: number, pages: number): (number | null)[] {
  const keep = new Set([0, pages - 1, current - 1, current, current + 1].filter((n) => n >= 0 && n < pages));
  const out: (number | null)[] = [];
  let last = -1;
  for (const n of [...keep].sort((a, b) => a - b)) {
    if (n - last > 1) out.push(null);
    out.push(n);
    last = n;
  }
  return out;
}

type Patch =Partial<Pick<Order, 'status' | 'dueDate' | 'note' | 'area'>>;

export default function AdminOrders() {
  const [store, setStore] = useState<Store | null>(null);
  const [filter, setFilter] = useState<'live' | 'all'>('live');
  const [openId, setOpenId] = useState<string | null>(null);
  const [failed, setFailed] = useState('');
  const [query, setQuery] = useState('');
  const [copied, setCopied] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('transfer');
  const [paying, setPaying] = useState(false);
  const [paidNote, setPaidNote] = useState('');
  const [page, setPage] = useState(0);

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

  /** Asks first when a status change has a side effect she might not expect. */
  function changeStatus(order: Order, status: OrderStatus) {
    const due = outstanding(order);
    if (status === 'cancelled' && !window.confirm(`Cancel ${order.reference}? Its pieces go back into stock.`)) return;
    if (status === 'delivered' && due > 0 && !window.confirm(`${money(due)} is still owed on ${order.reference}. Mark it delivered anyway?`)) return;
    update(order.id, { status });
  }

  /**
   * Money in, recorded as a payment, the same as on Financials. The order's
   * paid amount and Paid / Part paid / Unpaid then follow from the payments,
   * so this screen and Financials can never disagree.
   */
  async function recordPayment(order: Order) {
    const amountMinor = Math.round((Number(payAmount.replace(/[^\d.]/g, '')) || 0) * 100);
    if (paying || amountMinor <= 0) return;
    setPaying(true); setFailed(''); setPaidNote('');
    try {
      const response = await fetch('/api/admin/money', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ orderId: order.id, amountMinor, method: payMethod, receivedAt: lagosToday() }),
      });
      const body = await response.json() as { order?: Order; error?: string };
      if (!response.ok || !body.order) { setFailed(body.error || 'That payment did not save.'); return; }
      const saved = body.order;
      setStore((current) => current && ({ ...current, orders: current.orders.map((entry) => entry.id === order.id ? saved : entry) }));
      setPayAmount('');
      setPaidNote(`${money(amountMinor)} recorded on ${order.reference}.`);
    } catch {
      setFailed('That payment did not save.');
    } finally {
      setPaying(false);
    }
  }

  // Searching looks through every order, finished ones included: a customer
  // who rings about last month's frame is not "active", and still needs finding.
  const wanted = query.trim().toLowerCase();
  const rows = wanted
    ? store.orders.filter((o) => `${o.reference} ${o.customerName} ${o.phone} ${o.area}`.toLowerCase().includes(wanted))
    : filter === 'live'
      ? store.orders.filter((o) => o.status !== 'delivered' && o.status !== 'cancelled')
      : store.orders;

  // Twenty to a page. Search and the Active / All buttons go back to page one.
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const first = current * PAGE_SIZE;
  const shown = rows.slice(first, first + PAGE_SIZE);
  const goTo = (next: number) => {
    setPage(next);
    setOpenId(null);
    document.getElementById('orders-list')?.scrollIntoView({ block: 'start' });
  };

  return (
    <AdminShell current="/admin/orders" title="Orders" lead="Every order from the shop, WhatsApp, Instagram or the counter.">
      {failed ? <p className="ad-fail" role="alert">{failed}</p> : null}

      {/* New orders go on top of the list, and the list switches to Everything
          so a newly saved order is never written to a filter that hides it. */}
      <NewOrder products={store.products} onCreated={(order) => {
        setStore((current) => current && ({ ...current, orders: [order, ...current.orders] }));
        setPage(0);
        setOpenId(order.id);
      }} />

      <div className="ad-panel" id="orders-list">
        <header>
          <h2>{rows.length} order{rows.length === 1 ? '' : 's'}</h2>
          <div className="ord-tools">
            <input className="ad-input" type="search" value={query} placeholder="Find by name, phone or reference"
              aria-label="Find an order by name, phone or reference" onChange={(e) => { setQuery(e.target.value); setPage(0); }} />
            <button type="button" aria-pressed={!wanted && filter === 'live'} className={!wanted && filter === 'live' ? 'ad-btn ad-btn-primary' : 'ad-btn'} onClick={() => { setQuery(''); setFilter('live'); setPage(0); }}>Active</button>
            <button type="button" aria-pressed={!wanted && filter === 'all'} className={!wanted && filter === 'all' ? 'ad-btn ad-btn-primary' : 'ad-btn'} onClick={() => { setQuery(''); setFilter('all'); setPage(0); }}>All</button>
          </div>
        </header>

        {rows.length === 0 ? (
          <div className="row"><span className="muted">
            {wanted ? `No order matches “${query.trim()}”.` : filter === 'live' ? 'No active orders. Finished and cancelled ones are under All.' : 'No orders yet.'}
          </span></div>
        ) : null}

        {shown.map((order) => {
          const isOpen = openId === order.id;
          const due = outstanding(order);
          return (
            <div key={order.id}>
              <div className="row row-orders">
                <div>
                  <strong>{order.reference} · {order.customerName}</strong>
                  <small>{[order.phone, order.area, CHANNEL_LABEL[order.channel] ?? order.channel].filter(Boolean).join(' · ')}</small>
                </div>
                <div className="muted">{order.items.map((i) => `${i.name} x${i.qty}`).join(', ')}</div>
                {/* The two questions asked of every order: where is it, and has it been paid for. */}
                <div className="ord-state">
                  <span className="money">{money(orderTotal(order))}</span>
                  <span className={`pill pill-${order.status}`}>{label(order.status)}</span>
                  {order.status !== 'cancelled' ? <span className={`pill pill-${order.payment}`}>{PAYMENT_LABEL[order.payment] ?? order.payment}</span> : null}
                </div>
                <button type="button" className="ad-btn" aria-expanded={isOpen} onClick={() => { setOpenId(isOpen ? null : order.id); setPayAmount(''); setPaidNote(''); }}>
                  {isOpen ? 'Close' : 'Open'}
                </button>
              </div>

              {isOpen ? (
                <div className="row" style={{ background: 'var(--sunk)', display: 'grid', gap: 16 }}>
                  <div style={{ display: 'grid', gap: 6 }}>
                    {order.items.map((item, index) => (
                      <div key={`${item.productSlug}-${index}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: '.9375rem' }}>
                        <span>{[item.name, item.sizeLabel, item.finish].filter(Boolean).join(' · ')} x{item.qty}</span>
                        <span className="money">{money(item.unitMinor * item.qty)}</span>
                      </div>
                    ))}
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: '.9375rem' }} className="muted">
                      <span>
                        {order.fulfilment === 'collection'
                          ? 'Picking up from the studio'
                          : `Delivery to ${[order.address, order.area].filter(Boolean).join(', ') || 'an address not given yet'}`}
                        {order.install ? ' · we hang it' : ''}
                      </span>
                      {order.deliveryMinor > 0 || order.fulfilment === 'delivery' ? <span className="money">{money(order.deliveryMinor)}</span> : null}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, borderTop: '1px solid var(--line-2)', paddingTop: 8 }}>
                      <strong>Total</strong><span className="money">{money(orderTotal(order))}</span>
                    </div>
                    {order.paidMinor > 0 ? (
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }} className="muted">
                        <span>Paid so far</span><span className="money">{money(order.paidMinor)}</span>
                      </div>
                    ) : null}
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
                      <select className="ad-select" value={order.status} onChange={(e) => changeStatus(order, e.target.value as OrderStatus)}>
                        {ORDER_STATUS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                      </select>
                    </label>
                    <label style={{ display: 'grid', gap: 5, fontSize: '.8125rem', color: 'var(--warm)' }}>
                      Promised for
                      {!order.dueDate ? <small>Not set yet</small> : null}
                      <input className="ad-input" type="date" value={order.dueDate}
                        onChange={(e) => { if (e.target.value) update(order.id, { dueDate: e.target.value }); }} />
                    </label>
                  </div>

                  {/* Money in. Replaces a Paid / Unpaid dropdown that changed the
                      order without recording a payment, so Financials never saw it. */}
                  {due > 0 && order.status !== 'cancelled' ? (
                    <div className="od-record">
                      <span className="od-record-title">Customer paid? Record it</span>
                      <div className="od-record-fields">
                        <label>
                          Amount (₦)
                          <input className="ad-input" value={payAmount} inputMode="numeric" placeholder={String(Math.round(due / 100))}
                            onChange={(e) => setPayAmount(e.target.value)} />
                        </label>
                        <label>
                          Paid by
                          <select className="ad-select" value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
                            {METHODS.map((method) => <option key={method.id} value={method.id}>{method.label}</option>)}
                          </select>
                        </label>
                        <div className="od-record-btns">
                          <button type="button" className="ad-btn" disabled={paying} onClick={() => setPayAmount(String(Math.round(due / 100)))}>
                            All of it
                          </button>
                          <button type="button" className="ad-btn ad-btn-primary" disabled={paying || !payAmount.trim()} onClick={() => recordPayment(order)}>
                            {paying ? 'Saving...' : 'Record payment'}
                          </button>
                        </div>
                      </div>
                      <small className="muted">Dated today. For another day, or to remove a payment typed wrongly, use <a href="/admin/financials">Financials</a>.</small>
                    </div>
                  ) : null}
                  {paidNote && isOpen ? <p className="mn-ok" role="status">{paidNote}</p> : null}

                  <label style={{ display: 'grid', gap: 5, fontSize: '.8125rem', color: 'var(--warm)' }}>
                    Note
                    <textarea className="ad-input" rows={3} defaultValue={extractOrderPhoto(order.note).displayNote} placeholder="Anything the workshop or the driver needs to know"
                      onBlur={(e) => {
                        const note = mergeOrderPhoto(e.target.value.trim(), order.note);
                        if (note !== order.note) update(order.id, { note });
                      }} />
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
                            `Hello ${order.customerName}, here is the secure link to pay for order ${order.reference} (${money(due)} left to pay). You can pay the full outstanding balance by card or bank transfer here:\n${shareableOrigin(window.location.origin)}/pay/${order.id}`,
                          )}`}>
                          Send payment link
                        </a>
                      ) : null}
                      <button type="button" className="ad-btn" onClick={() => {
                        void navigator.clipboard?.writeText(`${shareableOrigin(window.location.origin)}/pay/${order.id}`).then(() => {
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

        {pages > 1 ? (
          <nav className="ord-pager" aria-label="Order pages">
            <span className="muted">Showing {first + 1}–{first + shown.length} of {rows.length}</span>
            <div>
              <button type="button" className="ad-btn" disabled={current === 0} onClick={() => goTo(current - 1)}>Previous</button>
              {/* Phones show this instead of the numbers, which would wrap. */}
              <span className="ord-pager-count">Page {current + 1} of {pages}</span>
              {pageList(current, pages).map((n, index) => n === null
                ? <span key={`gap-${index}`} className="ord-pager-gap" aria-hidden="true">…</span>
                : (
                  <button key={n} type="button" className={n === current ? 'ad-btn ad-btn-primary ord-pager-num' : 'ad-btn ord-pager-num'}
                    aria-current={n === current ? 'page' : undefined} aria-label={`Page ${n + 1}`} onClick={() => goTo(n)}>
                    {n + 1}
                  </button>
                ))}
              <button type="button" className="ad-btn" disabled={current === pages - 1} onClick={() => goTo(current + 1)}>Next</button>
            </div>
          </nav>
        ) : null}
      </div>
    </AdminShell>
  );
}

