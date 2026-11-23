'use client';

import { useEffect, useState } from 'react';
import { AdminShell } from '@/components/admin-shell';
import { money } from '@/data/catalogue';
import { daysUntil, lagosToday, outstanding, type Order, type Store } from '@/data/admin-store';
import { fetchStore, patchOrder, type OrderPatch } from '@/lib/admin-client';
import { waNumber } from '@/lib/phone';

/**
 * Deliveries: what is ready, where it is going, and the money still to collect.
 *
 * GROUPED BY AREA so one trip covers every drop in Lekki instead of three
 * trips on three days. Collections from the shop are their own group.
 *
 * THE BALANCE IS ON EVERY ROW, in the brass colour, because the moment a piece
 * leaves the shop is the last moment the shop has any leverage over a balance.
 *
 * Sending a customer a WhatsApp message opens WhatsApp on this device with the
 * message written. The shop's number is not connected to the WhatsApp API yet,
 * so a person presses send. When it is, the same text goes out on its own.
 */

const wa = (order: Order, text: string) => {
  const number = waNumber(order.phone);
  return number ? `https://wa.me/${number}?text=${encodeURIComponent(text)}` : null;
};

function readyText(order: Order) {
  const due = outstanding(order);
  const balance = due > 0 ? ` The balance is ${money(due)}.` : '';
  return order.fulfilment === 'collection'
    ? `Hello ${order.customerName}, your order ${order.reference} is ready to collect from The Frame Shop.${balance}`
    : `Hello ${order.customerName}, your order ${order.reference} is ready. When would be a good time to deliver it${order.area ? ` to ${order.area}` : ''}?${balance}`;
}

function onTheWayText(order: Order) {
  const due = outstanding(order);
  return `Hello ${order.customerName}, your order ${order.reference} has left The Frame Shop and is on its way to you`
    + `${order.driver ? ` with ${order.driver}` : ''}.`
    + `${order.install ? ' We will hang it for you when we arrive.' : ''}`
    + `${due > 0 ? ` The balance of ${money(due)} is due on delivery.` : ''}`;
}

export default function AdminDeliveries() {
  const [store, setStore] = useState<Store | null>(null);
  const [error, setError] = useState('');
  const [printing, setPrinting] = useState<string | null>(null);

  useEffect(() => {
    fetchStore().then((result) => {
      setStore(result.store);
      if (!result.ok) setError(result.error);
    });
  }, []);

  useEffect(() => {
    if (printing === null) return;
    const done = () => setPrinting(null);
    window.addEventListener('afterprint', done, { once: true });
    const timer = window.setTimeout(() => window.print(), 50);
    return () => { window.clearTimeout(timer); window.removeEventListener('afterprint', done); };
  }, [printing]);

  if (!store) return <AdminShell current="/admin/deliveries" title="Deliveries">Loading...</AdminShell>;

  function update(order: Order, patch: OrderPatch) {
    setError('');
    setStore((current) => current && ({ ...current, orders: current.orders.map((entry) => entry.id === order.id ? { ...entry, ...patch } : entry) }));
    patchOrder(order.id, patch)
      .then((saved) => setStore((current) => current && ({ ...current, orders: current.orders.map((entry) => entry.id === order.id ? saved : entry) })))
      .catch((failure: unknown) => {
        setStore((current) => current && ({ ...current, orders: current.orders.map((entry) => entry.id === order.id ? order : entry) }));
        setError(failure instanceof Error ? failure.message : 'That change did not save.');
      });
  }

  function sendOut(order: Order) {
    const link = wa(order, onTheWayText(order));
    if (link) window.open(link, '_blank', 'noopener');
    update(order, { status: 'out_for_delivery', deliveryOn: order.deliveryOn || lagosToday() });
  }

  const ready = store.orders.filter((order) => order.status === 'ready');
  const out = store.orders.filter((order) => order.status === 'out_for_delivery');
  const recent = store.orders.filter((order) => order.status === 'delivered' && order.deliveredAt && daysUntil(order.deliveredAt.slice(0, 10)) >= -7);
  const toCollect = [...ready, ...out].reduce((sum, order) => sum + outstanding(order), 0);

  const groups = new Map<string, Order[]>();
  for (const order of ready) {
    const key = order.fulfilment === 'collection' ? 'Picking up from the studio' : (order.area.trim() || 'No area given');
    groups.set(key, [...(groups.get(key) ?? []), order]);
  }
  const areas = [...groups.entries()].sort((a, b) => b[1].length - a[1].length);
  const sheet = printing === null ? [] : printing === '__out' ? out : groups.get(printing) ?? [];

  const row = (order: Order, stage: 'ready' | 'out') => {
    const due = outstanding(order);
    const readyLink = wa(order, readyText(order));
    return (
      <div className="row dl-row" key={order.id}>
        <div className="dl-who">
          <strong>{order.reference} · {order.customerName}</strong>
          <small className="muted">{order.phone || 'No number'} · {order.items.map((item) => `${item.name} x${item.qty}`).join(', ')}</small>
          {due > 0 ? <span className="pill pill-part_paid">{money(due)} still to pay</span> : <span className="pill pill-paid">Paid</span>}
          {order.install ? <span className="pill pill-soft">Install</span> : null}
        </div>

        <div className="dl-fields">
          {order.fulfilment === 'delivery' ? (
            <input className="ad-input" defaultValue={order.address} placeholder="Address or landmark" aria-label={`Address for ${order.reference}`}
              onBlur={(e) => { if (e.target.value.trim() !== order.address) update(order, { address: e.target.value.trim() }); }} />
          ) : null}
          <input className="ad-input" type="date" value={order.deliveryOn} aria-label={`Day for ${order.reference}`}
            onChange={(e) => update(order, { deliveryOn: e.target.value })} />
          {order.fulfilment === 'delivery' ? (
            <input className="ad-input" defaultValue={order.driver} placeholder="Driver" aria-label={`Driver for ${order.reference}`}
              onBlur={(e) => { if (e.target.value.trim() !== order.driver) update(order, { driver: e.target.value.trim() }); }} />
          ) : null}
          <label className="dl-check">
            <input type="checkbox" checked={order.fulfilment === 'collection'}
              onChange={(e) => update(order, { fulfilment: e.target.checked ? 'collection' : 'delivery' })} /> They pick it up
          </label>
          {order.fulfilment === 'delivery' ? (
            <label className="dl-check">
              <input type="checkbox" checked={order.install} onChange={(e) => update(order, { install: e.target.checked })} /> We hang it
            </label>
          ) : null}
        </div>

        <div className="dl-actions">
          {stage === 'ready' && readyLink ? <a className="ad-btn" href={readyLink} target="_blank" rel="noreferrer">Tell them it is ready</a> : null}
          {stage === 'ready' && order.fulfilment === 'delivery' ? (
            <button type="button" className="ad-btn ad-btn-primary" onClick={() => sendOut(order)}>Send out</button>
          ) : null}
          {stage === 'out' || order.fulfilment === 'collection' ? (
            <button type="button" className="ad-btn ad-btn-primary" onClick={() => {
              if (due > 0 && !window.confirm(`${money(due)} is still owed on ${order.reference}. Mark it ${order.fulfilment === 'collection' ? 'picked up' : 'delivered'} anyway?`)) return;
              update(order, { status: 'delivered' });
            }}>
              {order.fulfilment === 'collection' ? 'Picked up' : 'Delivered'}
            </button>
          ) : null}
        </div>
      </div>
    );
  };

  return (
    <AdminShell current="/admin/deliveries" title="Deliveries" lead="What is ready, where it is going, and what is still to be paid.">
      {error ? <p className="ad-fail" role="alert">{error}</p> : null}

      <div className="ad-tiles">
        <div className="tile"><span>Ready to go</span><strong>{ready.length}</strong><small>{areas.length} area{areas.length === 1 ? '' : 's'}</small></div>
        <div className="tile"><span>Out now</span><strong>{out.length}</strong><small>With a driver</small></div>
        <div className={toCollect ? 'tile alert' : 'tile'}><span>Balance to collect</span><strong>{money(toCollect)}</strong><small>On what is ready or out</small></div>
        <div className="tile"><span>Delivered</span><strong>{recent.length}</strong><small>Last seven days</small></div>
      </div>

      {areas.length === 0 && out.length === 0 ? (
        <div className="ad-panel"><p className="row muted">Nothing is ready yet. Orders arrive here when the workshop finishes them, or when you mark one Ready.</p></div>
      ) : null}

      {areas.map(([area, orders]) => (
        <div className="ad-panel" key={area}>
          <header>
            <h2>{area}</h2>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <small>{orders.length} order{orders.length === 1 ? '' : 's'}</small>
              <button type="button" className="ad-btn" onClick={() => setPrinting(area)}>Driver&apos;s sheet</button>
              <a className="ad-btn" href={`/admin/reviews/cards?ids=${orders.map((order) => order.id).join(',')}`}>Thank-you cards</a>
            </div>
          </header>
          {orders.map((order) => row(order, 'ready'))}
        </div>
      ))}

      {out.length ? (
        <div className="ad-panel">
          <header>
            <h2>Out for delivery</h2>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <button type="button" className="ad-btn" onClick={() => setPrinting('__out')}>Driver&apos;s sheet</button>
              <a className="ad-btn" href={`/admin/reviews/cards?ids=${out.map((order) => order.id).join(',')}`}>Thank-you cards</a>
            </div>
          </header>
          {out.map((order) => row(order, 'out'))}
        </div>
      ) : null}

      {/* Only this prints. See the print rules in admin.css. */}
      {sheet.length ? (
        <div className="dl-print" aria-hidden="true">
          <h1>The Frame Shop · {printing === '__out' ? 'Out for delivery' : printing} · {lagosToday()}</h1>
          <table>
            <thead><tr><th>Order</th><th>Customer</th><th>Where</th><th>Pieces</th><th>Collect</th><th>Signed</th></tr></thead>
            <tbody>
              {sheet.map((order) => (
                <tr key={order.id}>
                  <td>{order.reference}{order.install ? ' (install)' : ''}</td>
                  <td>{order.customerName}<br />{order.phone}</td>
                  <td>{order.fulfilment === 'collection' ? 'Picking up' : [order.address, order.area].filter(Boolean).join(', ')}</td>
                  <td>{order.items.map((item) => `${item.name} x${item.qty}`).join(', ')}</td>
                  <td>{outstanding(order) > 0 ? money(outstanding(order)) : 'Paid'}</td>
                  <td />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </AdminShell>
  );
}
