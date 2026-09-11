'use client';

import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Check, Wallet } from '@/lib/icons';
import { AdminShell } from '@/components/admin-shell';
import { money } from '@/data/catalogue';
import { waNumber } from '@/lib/phone';

/**
 * Money.
 *
 * WHAT IT IS FOR, given the Overview already shows this month's figures. The
 * Overview answers "how are we doing". This answers the two questions that
 * actually move cash:
 *
 *   1. Who owes me, and how long have they owed it?  The chase list, oldest
 *      first, with the WhatsApp message one tap away. A total is not a task.
 *   2. Somebody just paid. Record it.
 *
 * THE HOLE THIS FILLS. Until now there was no way to record a payment at all.
 * The Orders screen had a dropdown that set an order to paid or unpaid, which
 * wrote the whole total or zero, so a part payment could be described and not
 * recorded, and nothing anywhere knew WHEN money arrived. Every figure about a
 * month therefore had no source. The payments table exists now, and this is
 * the screen that writes to it.
 *
 * The payment status on an order is no longer typed in. It is derived from what
 * has actually been paid, so the status and the arithmetic cannot disagree.
 */

type Debt = {
  orderId: string; reference: string; customerName: string; phone: string;
  dueMinor: number; totalMinor: number; dueDate: string; daysOverdue: number;
};

type Payment = {
  id: number; amountMinor: number; method: string; note: string;
  receivedAt: string; reference: string; customerName: string;
};

type Money = {
  period: { from: string; to: string };
  received: { count: number; totalMinor: number };
  sold: { orders: number; totalMinor: number };
  debts: Debt[];
  payments: Payment[];
  methods: Array<{ method: string; count: number; totalMinor: number }>;
  owed: {
    totalMinor: number; orders: number;
    notYetDueMinor: number; upToAWeekMinor: number; upToAMonthMinor: number; overAMonthMinor: number;
  };
  unpaid: Array<{ id: string; reference: string; customerName: string; dueMinor: number; totalMinor: number }>;
  error?: string;
};

const METHODS = [
  { id: 'transfer', label: 'Bank transfer' },
  { id: 'cash', label: 'Cash' },
  { id: 'pos', label: 'POS' },
  { id: 'card', label: 'Card online' },
  { id: 'other', label: 'Something else' },
];

const METHOD_LABEL: Record<string, string> = Object.fromEntries(METHODS.map((m) => [m.id, m.label]));

const today = () => new Date().toISOString().slice(0, 10);

/** The first day of the month, n months back, and its last day. */
function monthRange(back: number) {
  const now = new Date();
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1));
  const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back + 1, 0));
  return {
    from: from.toISOString().slice(0, 10),
    to: to.toISOString().slice(0, 10),
    label: from.toLocaleString('en-NG', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
  };
}

const RANGES = [monthRange(0), monthRange(1), monthRange(2)];

function overdueLabel(days: number) {
  if (days <= 0) return `due ${days === 0 ? 'today' : `in ${Math.abs(days)} days`}`;
  return `${days} day${days === 1 ? '' : 's'} late`;
}

export default function AdminMoney() {
  const [range, setRange] = useState(0);
  const [data, setData] = useState<Money | null>(null);
  const [failed, setFailed] = useState('');

  const [orderId, setOrderId] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('transfer');
  const [receivedAt, setReceivedAt] = useState(today());
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState('');

  const load = useCallback((index: number) => {
    const { from, to } = RANGES[index];
    fetch(`/api/admin/money?from=${from}&to=${to}`)
      .then((response) => response.json() as Promise<Money>)
      .then((body) => {
        if (body.error) { setFailed(body.error); return; }
        setFailed('');
        setData(body);
      })
      .catch(() => setFailed('The money screen could not be loaded.'));
  }, []);

  useEffect(() => { load(range); }, [load, range]);

  if (failed && !data) return <AdminShell current="/admin/money" title="Money"><p className="ad-fail">{failed}</p></AdminShell>;
  if (!data) return <AdminShell current="/admin/money" title="Money">Loading...</AdminShell>;

  const chosen = data.unpaid.find((entry) => entry.id === orderId);
  // Naira in the box, kobo everywhere else. Tolerant of "30,000" because that
  // is how the amount will be written on the transfer alert she is reading off.
  const amountMinor = Math.round((Number(amount.replace(/[^\d.]/g, '')) || 0) * 100);

  async function record() {
    if (saving || !orderId || !amountMinor) return;
    setSaving(true); setFailed(''); setSaved('');
    try {
      const response = await fetch('/api/admin/money', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ orderId, amountMinor, method, receivedAt }),
      });
      const body = await response.json() as { error?: string };
      if (!response.ok) { setFailed(body.error || 'That payment did not save.'); return; }
      setSaved(`${money(amountMinor)} recorded against ${chosen?.reference ?? 'the order'}.`);
      setOrderId(''); setAmount('');
      load(range);
    } catch {
      setFailed('That payment did not save.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <AdminShell current="/admin/money" title="Money" lead="What came in, and who still owes you.">

      <div className="mn-range" role="group" aria-label="Choose a month">
        {RANGES.map((option, index) => (
          <button
            type="button" key={option.from}
            className={index === range ? 'ad-btn ad-btn-primary' : 'ad-btn'}
            onClick={() => setRange(index)}
          >
            {index === 0 ? 'This month' : option.label}
          </button>
        ))}
      </div>

      <div className="ov-money">
        <div className="ov-big">
          <span className="ov-label"><Wallet size={13} /> Money you received</span>
          <strong>{money(data.received.totalMinor)}</strong>
          <small>{data.received.count} payment{data.received.count === 1 ? '' : 's'} in {RANGES[range].label}</small>
        </div>
        <div className="ov-side">
          <div className="ov-stat">
            <span className="ov-label">Sold in this period</span>
            <strong>{money(data.sold.totalMinor)}</strong>
            <small>{data.sold.orders} order{data.sold.orders === 1 ? '' : 's'}</small>
          </div>
          <div className={data.owed.overAMonthMinor > 0 ? 'ov-stat warn' : 'ov-stat'}>
            <span className="ov-label">Still owed to you</span>
            <strong>{money(data.owed.totalMinor)}</strong>
            <small>across {data.owed.orders} order{data.owed.orders === 1 ? '' : 's'}, all time</small>
          </div>
        </div>
      </div>

      {/* Aged, because the buckets are the decision. Everything in "not due yet"
          is normal trading; everything past a month is a phone call. */}
      <div className="ad-panel">
        <header><h2>How old the debt is</h2><small>All unpaid orders, not just this period</small></header>
        <div className="mn-aged">
          <div><span>Not due yet</span><strong>{money(data.owed.notYetDueMinor)}</strong></div>
          <div><span>Up to a week late</span><strong>{money(data.owed.upToAWeekMinor)}</strong></div>
          <div><span>Up to a month late</span><strong>{money(data.owed.upToAMonthMinor)}</strong></div>
          <div className={data.owed.overAMonthMinor > 0 ? 'bad' : ''}>
            <span>Over a month late</span><strong>{money(data.owed.overAMonthMinor)}</strong>
          </div>
        </div>
      </div>

      <div className="ad-panel">
        <header><h2>Record a payment</h2><small>Money in, against an order</small></header>
        <div className="row no-grid">
          <label className="no-wide">
            Which order
            <select className="ad-select" value={orderId} onChange={(event) => setOrderId(event.target.value)}>
              <option value="">Choose an order</option>
              {data.unpaid.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.reference} · {entry.customerName} · {money(entry.dueMinor)} still owing
                </option>
              ))}
            </select>
          </label>
          <label>
            Amount, in naira
            <input
              className="ad-input" value={amount} inputMode="numeric"
              placeholder={chosen ? String(Math.round(chosen.dueMinor / 100)) : '0'}
              onChange={(event) => setAmount(event.target.value)}
            />
          </label>
          <label>
            How they paid
            <select className="ad-select" value={method} onChange={(event) => setMethod(event.target.value)}>
              {METHODS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
            </select>
          </label>
          <label>
            When it arrived
            <input className="ad-input" type="date" max={today()} value={receivedAt}
              onChange={(event) => setReceivedAt(event.target.value)} />
          </label>
        </div>

        {failed ? <p className="ad-fail" role="alert">{failed}</p> : null}
        {saved ? <p className="mn-ok" role="status"><Check size={14} /> {saved}</p> : null}

        <div className="row no-foot">
          <div className="no-total">
            {chosen ? (
              <>
                <span>After this payment</span>
                <strong className="money">{money(Math.max(0, chosen.dueMinor - amountMinor))} left owing</strong>
                <small>{chosen.reference} · {money(chosen.totalMinor)} total</small>
              </>
            ) : <span>Choose an order to record against</span>}
          </div>
          <button type="button" className="ad-btn ad-btn-primary" onClick={record} disabled={saving || !orderId || !amountMinor}>
            {saving ? 'Saving...' : 'Record the payment'}
          </button>
        </div>
      </div>

      {/* The chase list. Ordered by how late, so the top row is the next call. */}
      <div className="ad-panel">
        <header><h2>Who owes you</h2><small>Oldest first</small></header>
        {data.debts.length === 0 ? (
          <div className="row"><span className="muted">Nobody owes you anything.</span></div>
        ) : data.debts.map((debt) => (
          <div className={debt.daysOverdue > 0 ? 'row ov-row late' : 'row ov-row'} key={debt.orderId}>
            <span className={debt.daysOverdue > 7 ? 'ov-tag' : 'ov-tag soft'}>{overdueLabel(debt.daysOverdue)}</span>
            <div>
              <strong>{debt.reference} · {debt.customerName}</strong>
              <small>{money(debt.dueMinor)} of {money(debt.totalMinor)} still owing</small>
            </div>
            <span className="money">{money(debt.dueMinor)}</span>
            {waNumber(debt.phone) ? (
              <a className="ad-btn" target="_blank" rel="noreferrer"
                href={`https://wa.me/${waNumber(debt.phone)}?text=${encodeURIComponent(
                  `Hello ${debt.customerName}, a gentle reminder about order ${debt.reference}. There is ${money(debt.dueMinor)} outstanding. Thank you.`,
                )}`}>
                Remind
              </a>
            ) : <span />}
          </div>
        ))}
      </div>

      <div className="ov-two">
        <div className="ad-panel">
          <header><h2>Payments in {RANGES[range].label}</h2></header>
          {data.payments.length === 0 ? (
            <div className="row"><span className="muted">No money recorded in this period.</span></div>
          ) : data.payments.map((payment) => (
            <div className="row ov-line" key={payment.id}>
              <span>
                <strong style={{ display: 'block', fontWeight: 600 }}>{payment.customerName}</strong>
                <small className="muted">{payment.reference} · {payment.receivedAt}</small>
              </span>
              <span className="muted">{METHOD_LABEL[payment.method] ?? payment.method}</span>
              <span className="money">{money(payment.amountMinor)}</span>
            </div>
          ))}
        </div>

        {/* Worth knowing before Paystack goes live and starts charging per
            transaction: how much of her money actually arrives by card. */}
        <div className="ad-panel">
          <header><h2>How they paid</h2></header>
          {data.methods.length === 0 ? (
            <div className="row"><span className="muted">Nothing yet in this period.</span></div>
          ) : data.methods.map((entry) => (
            <div className="row ov-line" key={entry.method}>
              <span>{METHOD_LABEL[entry.method] ?? entry.method}</span>
              <span className="muted">{entry.count} payment{entry.count === 1 ? '' : 's'}</span>
              <span className="money">{money(entry.totalMinor)}</span>
            </div>
          ))}
        </div>
      </div>

      <p className="ov-caveat">
        This is money in and money owed. What the shop spends is not recorded anywhere yet, so there
        is no profit figure here and nothing on this page should be read as one.
        <a href="/admin/orders" style={{ marginLeft: 6 }}>Open orders <ArrowRight size={12} style={{ verticalAlign: -1 }} /></a>
      </p>
    </AdminShell>
  );
}
