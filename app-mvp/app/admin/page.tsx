'use client';

import { useEffect, useState } from 'react';
import { Hammer, MessageSquare, Package, Wallet } from '@/lib/icons';
import { AdminShell } from '@/components/admin-shell';
import { money } from '@/data/catalogue';
import { orderTotal, outstanding, ORDER_STATUS, type Store } from '@/data/admin-store';
import { fetchStore } from '@/lib/admin-client';

const label = (id: string) => ORDER_STATUS.find((s) => s.id === id)?.label ?? id;
const today = () => new Date().toISOString().slice(0, 10);

export default function AdminToday() {
  const [store, setStore] = useState<Store | null>(null);
  const [failed, setFailed] = useState('');

  useEffect(() => {
    fetchStore().then((result) => {
      setStore(result.store);
      if (!result.ok) setFailed(result.error);
    });
  }, []);

  if (!store) return <AdminShell current="/admin" title="Today">Loading...</AdminShell>;
  if (failed) return <AdminShell current="/admin" title="Today"><p className="ad-fail">{failed}</p></AdminShell>;

  const live = store.orders.filter((o) => o.status !== 'delivered' && o.status !== 'cancelled');
  const making = live.filter((o) => o.status === 'in_production');
  const owed = store.orders.reduce((sum, o) => sum + outstanding(o), 0);
  const newEnquiries = store.enquiries.filter((e) => e.stage === 'new');
  const late = live.filter((o) => o.dueDate < today());

  return (
    <AdminShell current="/admin" title="Today" lead="What needs you before anything else.">
      {/* Every tile is a count of something that lives on another screen, so
          every tile is the way to get there. They used to be dead text, which
          made the dashboard a thing you read and then navigated away from by
          hand. */}
      <div className="ad-tiles">
        <a className={newEnquiries.length ? 'tile alert' : 'tile'} href="/admin/enquiries">
          <span><MessageSquare size={14} /> Unanswered</span>
          <strong>{newEnquiries.length}</strong>
          <small>enquiries waiting on a reply</small>
        </a>
        <a className="tile" href="/admin/orders">
          <span><Package size={14} /> Live orders</span>
          <strong>{live.length}</strong>
          <small>not yet delivered</small>
        </a>
        <a className="tile" href="/admin/orders">
          <span><Hammer size={14} /> Being made</span>
          <strong>{making.length}</strong>
          <small>in production now</small>
        </a>
        <a className={owed > 0 ? 'tile alert' : 'tile'} href="/admin/orders">
          <span><Wallet size={14} /> Outstanding</span>
          <strong>{money(owed)}</strong>
          <small>across all orders</small>
        </a>
      </div>

      {late.length > 0 ? (
        <div className="ad-panel">
          <header><h2>Past the promised date</h2><small>{late.length} order{late.length === 1 ? '' : 's'}</small></header>
          {late.map((order) => (
            <div className="row row-orders" key={order.id}>
              <div><strong>{order.reference} · {order.customerName}</strong><small>due {order.dueDate}</small></div>
              <div className="muted">{order.items.map((i) => i.name).join(', ')}</div>
              <span className={`pill pill-${order.status}`}>{label(order.status)}</span>
              <span className="money">{money(orderTotal(order))}</span>
            </div>
          ))}
        </div>
      ) : null}

      <div className="ad-panel">
        <header><h2>Waiting on a reply</h2><a className="ad-btn" href="/admin/enquiries">Open enquiries</a></header>
        {newEnquiries.length === 0 ? (
          <div className="row"><span className="muted">Everyone has been answered.</span></div>
        ) : newEnquiries.map((enquiry) => (
          <div className="row row-enq" key={enquiry.id}>
            <div>
              <strong>{enquiry.name} · {enquiry.channel}</strong>
              <small>{enquiry.message}</small>
            </div>
            <a className="ad-btn" href="/admin/enquiries">Answer</a>
          </div>
        ))}
      </div>

      <div className="ad-panel">
        <header><h2>Orders in flight</h2><a className="ad-btn" href="/admin/orders">All orders</a></header>
        {live.map((order) => (
          <div className="row row-orders" key={order.id}>
            <div><strong>{order.reference} · {order.customerName}</strong><small>{order.area} · due {order.dueDate}</small></div>
            <div className="muted">{order.items.map((i) => `${i.name} x${i.qty}`).join(', ')}</div>
            <span className={`pill pill-${order.status}`}>{label(order.status)}</span>
            <span className="money">{money(orderTotal(order))}</span>
          </div>
        ))}
      </div>
    </AdminShell>
  );
}

