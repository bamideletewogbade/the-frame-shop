'use client';

import { useEffect, useState } from 'react';
import { ArrowRight, MessageSquare, Package, Sparkles, Wallet } from '@/lib/icons';
import { AdminShell } from '@/components/admin-shell';
import { money } from '@/data/catalogue';

/**
 * The first screen, and the only one that has to answer a question rather than
 * list records.
 *
 * WHAT IT IS FOR. Ope opens this in the morning on her phone. In five seconds
 * she should know whether the business is fine and what to do before anything
 * else. That is three questions, in this order:
 *
 *   1. Is money coming in?   Sold this month against last, and what is owed.
 *   2. Am I about to break a promise?   Late, and due in the next few days.
 *   3. Who is waiting on me?   Oldest first, because the oldest is the one
 *      being lost.
 *
 * WHAT IT REPLACED, and why. The old version showed four counts of records:
 * unanswered, live orders, being made, outstanding. Every one of them was a
 * number with nothing to compare it to, so "4 live orders" could not tell her
 * whether the month was going well. There was no money coming IN anywhere on
 * the screen, which is the first thing any shop owner wants, and no sense of
 * time at all. A business is a direction, not a snapshot.
 *
 * EVERY FIGURE HERE COMES FROM POSTGRES, never from the model. The note is
 * written by a language model from these same numbers, and is rendered as prose
 * and nothing else. See app/api/admin/overview/route.ts.
 */

type Overview = {
  month: { label: string };
  sales: { current: Sales; previous: Sales };
  received: { current: { totalMinor: number } };
  spent: { current: { totalMinor: number } };
  kept: { current: number; previous: number };
  owed: { totalMinor: number; orders: number; oldestDays: number };
  late: Promised[];
  dueSoon: Promised[];
  waiting: Waiting[];
  topProducts: Array<{ slug: string; name: string; qty: number; revenueMinor: number }>;
  channels: Array<{ channel: string; orders: number; revenueMinor: number }>;
  note?: string;
  error?: string;
};

type Sales = { orders: number; totalMinor: number; averageMinor: number };
type Promised = { reference: string; customerName: string; dueDate: string; daysLate: number; totalMinor: number };
type Waiting = { id: string; name: string; channel: string; message: string; hours: number };

const CHANNEL_LABEL: Record<string, string> = {
  whatsapp: 'WhatsApp', instagram: 'Instagram', shop: 'Website', walk_in: 'Walk in', website: 'Website',
};

/** "3 days", "5 hours". Plain, and never "72h" or "3d". */
function waited(hours: number) {
  if (hours < 1) return 'just now';
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'}`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'}`;
}

export default function AdminOverview() {
  const [data, setData] = useState<Overview | null>(null);
  const [failed, setFailed] = useState('');

  useEffect(() => {
    // `Response.json()` is typed `unknown` under the Workers types this project
    // compiles against, so the shape is asserted here rather than assumed.
    fetch('/api/admin/overview')
      .then((response) => response.json() as Promise<Overview>)
      .then((body) => {
        if (body.error) { setFailed(body.error); return; }
        setData(body);
      })
      .catch(() => setFailed('The overview could not be loaded.'));
  }, []);

  if (failed) return <AdminShell current="/admin" title="Overview"><p className="ad-fail">{failed}</p></AdminShell>;
  if (!data) return <AdminShell current="/admin" title="Overview">Loading...</AdminShell>;

  const sold = data.sales.current.totalMinor;
  const soldBefore = data.sales.previous.totalMinor;
  const change = soldBefore ? Math.round(((sold - soldBefore) / soldBefore) * 100) : null;
  const needsYou = data.late.length + data.waiting.length;

  return (
    <AdminShell current="/admin" title="Overview" lead={`${data.month.label}. Everything on this page is from your own records.`}>

      {/* The money, first, because it is the question she actually has. */}
      <div className="ov-money">
        <div className="ov-big">
          <span className="ov-label">Sold this month</span>
          <strong>{money(sold)}</strong>
          <small>
            {data.sales.current.orders} order{data.sales.current.orders === 1 ? '' : 's'}
            {change === null ? null : (
              <> · <b className={change >= 0 ? 'up' : 'down'}>{change >= 0 ? '+' : ''}{change}%</b> on last month ({money(soldBefore)})</>
            )}
          </small>
        </div>

        <div className="ov-side">
          <div className="ov-stat">
            <span className="ov-label"><Wallet size={13} /> Money you received</span>
            <strong>{money(data.received.current.totalMinor)}</strong>
            <small>paid to you this month</small>
          </div>

          {/* Owed is aged on purpose. A total alone is not actionable: ninety
              thousand owed on orders from this week is normal trading, the same
              amount at sixty days is a collection problem. */}
          <a className={data.owed.oldestDays > 14 ? 'ov-stat warn' : 'ov-stat'} href="/admin/orders">
            <span className="ov-label">Money owed to you</span>
            <strong>{money(data.owed.totalMinor)}</strong>
            <small>
              {data.owed.orders} order{data.owed.orders === 1 ? '' : 's'}
              {data.owed.oldestDays > 0 ? `, oldest ${data.owed.oldestDays} days` : ''}
            </small>
          </a>

          <a className="ov-stat" href="/admin/money">
            <span className="ov-label">What you kept</span>
            <strong className={data.kept.current < 0 ? 'loss' : undefined}>{money(data.kept.current)}</strong>
            <small>{money(data.received.current.totalMinor)} in, {money(data.spent.current.totalMinor)} out</small>
          </a>
        </div>
      </div>

      {data.note ? (
        <p className="ov-note">
          <Sparkles size={14} />
          <span>{data.note}</span>
        </p>
      ) : null}

      {/* Promises and people. One panel, because both are "somebody is expecting
          something from you today" and splitting them buried the smaller list. */}
      <div className="ad-panel">
        <header>
          <h2>{needsYou === 0 ? 'Nothing needs you right now' : `${needsYou} thing${needsYou === 1 ? '' : 's'} need you`}</h2>
          {data.dueSoon.length ? <small>{data.dueSoon.length} more due in the next 3 days</small> : null}
        </header>

        {data.late.map((order) => (
          <a className="row ov-row late" key={order.reference} href="/admin/orders">
            <span className="ov-tag">Late</span>
            <div>
              <strong>{order.reference} · {order.customerName}</strong>
              <small>promised {order.dueDate}, {order.daysLate} day{order.daysLate === 1 ? '' : 's'} ago</small>
            </div>
            <span className="money">{money(order.totalMinor)}</span>
            <ArrowRight size={15} />
          </a>
        ))}

        {data.waiting.map((enquiry) => (
          <a className="row ov-row" key={enquiry.id} href="/admin/enquiries">
            <span className="ov-tag soft">{CHANNEL_LABEL[enquiry.channel] ?? enquiry.channel}</span>
            <div>
              <strong>{enquiry.name} has been waiting {waited(enquiry.hours)}</strong>
              <small>{enquiry.message}</small>
            </div>
            <span />
            <ArrowRight size={15} />
          </a>
        ))}

        {data.dueSoon.map((order) => (
          <a className="row ov-row" key={order.reference} href="/admin/orders">
            <span className="ov-tag soft">Due</span>
            <div>
              <strong>{order.reference} · {order.customerName}</strong>
              <small>promised for {order.dueDate}</small>
            </div>
            <span className="money">{money(order.totalMinor)}</span>
            <ArrowRight size={15} />
          </a>
        ))}

        {needsYou === 0 && data.dueSoon.length === 0 ? (
          <div className="row"><span className="muted">Everyone has been answered and nothing is late.</span></div>
        ) : null}
      </div>

      <div className="ov-two">
        <div className="ad-panel">
          <header>
            <h2><Package size={15} /> What sold this month</h2>
            <a className="ad-btn" href="/admin/products">Products</a>
          </header>
          {data.topProducts.length === 0 ? (
            <div className="row"><span className="muted">Nothing sold yet this month.</span></div>
          ) : data.topProducts.map((item) => (
            <div className="row ov-line" key={item.slug}>
              <span>{item.name}</span>
              <span className="muted">{item.qty} sold</span>
              <span className="money">{money(item.revenueMinor)}</span>
            </div>
          ))}
        </div>

        {/* She runs three Instagram accounts, a WhatsApp line and a website and
            has never been able to see which of them actually produces orders.
            This is the number that answers it. */}
        <div className="ad-panel">
          <header>
            <h2><MessageSquare size={15} /> Where the orders came from</h2>
          </header>
          {data.channels.length === 0 ? (
            <div className="row"><span className="muted">No orders yet this month.</span></div>
          ) : data.channels.map((item) => (
            <div className="row ov-line" key={item.channel}>
              <span>{CHANNEL_LABEL[item.channel] ?? item.channel}</span>
              <span className="muted">{item.orders} order{item.orders === 1 ? '' : 's'}</span>
              <span className="money">{money(item.revenueMinor)}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Said plainly rather than quietly left out. A screen about money that
          silently omits profit invites her to read "sold" as "earned". */}
      <p className="ov-caveat">
        "Sold" is what was ordered this month, whether or not it has been paid for. "What you kept"
        is money that actually arrived minus money that left. Neither is margin per piece, which
        needs the cost of making each one.
      </p>
    </AdminShell>
  );
}
