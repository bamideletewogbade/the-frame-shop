'use client';

import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Check, Download, Trash2, Wallet } from '@/lib/icons';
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

type Expense = {
  id: number; description: string; category: string;
  amountMinor: number; supplier: string; spentAt: string;
};

type Money = {
  period: { from: string; to: string };
  received: { count: number; totalMinor: number };
  sold: { orders: number; totalMinor: number };
  spent: { count: number; totalMinor: number };
  kept: number;
  debts: Debt[];
  payments: Payment[];
  expenses: Expense[];
  categories: Array<{ category: string; count: number; totalMinor: number }>;
  methods: Array<{ method: string; count: number; totalMinor: number }>;
  owed: {
    totalMinor: number; orders: number;
    notYetDueMinor: number; upToAWeekMinor: number; upToAMonthMinor: number; overAMonthMinor: number;
  };
  unpaid: Array<{ id: string; reference: string; customerName: string; dueMinor: number; totalMinor: number }>;
  margin: {
    lines: Array<{ slug: string; name: string; qty: number; costedQty: number; revenueMinor: number; costedRevenueMinor: number; costMinor: number; marginMinor: number; marginPct: number | null }>;
    revenueMinor: number; costedRevenueMinor: number; costMinor: number; marginMinor: number; marginPct: number | null; coveredPct: number;
  };
  error?: string;
};

const CATEGORIES = [
  { id: 'materials', label: 'Frames, glass and materials' },
  { id: 'workshop', label: 'Workshop and labour' },
  { id: 'delivery', label: 'Delivery and transport' },
  { id: 'rent', label: 'Rent' },
  { id: 'power', label: 'Power and diesel' },
  { id: 'data', label: 'Phone and internet' },
  { id: 'ads', label: 'Adverts and promotion' },
  { id: 'fees', label: 'Bank and payment fees' },
  { id: 'other', label: 'Something else' },
];

const CATEGORY_LABEL: Record<string, string> = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.label]));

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

  const [what, setWhat] = useState('');
  const [category, setCategory] = useState('materials');
  const [cost, setCost] = useState('');
  const [supplier, setSupplier] = useState('');
  const [spentAt, setSpentAt] = useState(today());
  const [savingOut, setSavingOut] = useState(false);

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

  const outMinor = Math.round((Number(cost.replace(/[^\d.]/g, '')) || 0) * 100);

  const running = data.categories.filter((entry) => entry.category !== 'materials').reduce((sum, entry) => sum + entry.totalMinor, 0);
  const pl = {
    sales: data.sold.totalMinor,
    cost: data.margin.costMinor,
    gross: data.sold.totalMinor - data.margin.costMinor,
    running,
    net: data.sold.totalMinor - data.margin.costMinor - running,
  };

  /**
   * One CSV with every payment and expense in the period, plus the profit and
   * loss lines, in naira. Built in the browser from what is already on screen,
   * so it always matches the page. Opens in Excel, Google Sheets or Numbers.
   */
  const exportCsv = () => {
    const cell = (value: string | number) => {
      const text = String(value);
      return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    };
    const naira = (minor: number) => (minor / 100).toFixed(2);
    const rows: Array<Array<string | number>> = [
      ['The Frame Shop', `${RANGES[range].from} to ${RANGES[range].to}`],
      [],
      ['PROFIT AND LOSS', '', '', '', 'Naira'],
      ['Sales', '', '', '', naira(pl.sales)],
      ['Cost to make what sold', '', '', '', naira(-pl.cost)],
      ['Gross profit', '', '', '', naira(pl.gross)],
      ['Running costs (excluding materials)', '', '', '', naira(-pl.running)],
      ['Profit', '', '', '', naira(pl.net)],
      [],
      ['MONEY IN', 'Date', 'Order', 'Customer', 'Naira', 'Method'],
      ...data.payments.map((payment) => ['Payment', payment.receivedAt, payment.reference, payment.customerName, naira(payment.amountMinor), METHOD_LABEL[payment.method] ?? payment.method]),
      ['Total in', '', '', '', naira(data.received.totalMinor)],
      [],
      ['MONEY OUT', 'Date', 'Kind', 'What', 'Naira', 'Paid to'],
      ...data.expenses.map((expense) => ['Expense', expense.spentAt, CATEGORY_LABEL[expense.category] ?? expense.category, expense.description, naira(expense.amountMinor), expense.supplier]),
      ['Total out', '', '', '', naira(data.spent.totalMinor)],
    ];
    const csv = rows.map((row) => row.map(cell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `frame-shop-money-${RANGES[range].from.slice(0, 7)}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  async function addExpense() {
    if (savingOut || !what.trim() || !outMinor) return;
    setSavingOut(true); setFailed(''); setSaved('');
    try {
      const response = await fetch('/api/admin/expenses', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ description: what, category, amountMinor: outMinor, supplier, spentAt }),
      });
      const body = await response.json() as { error?: string };
      if (!response.ok) { setFailed(body.error || 'That expense did not save.'); return; }
      setSaved(`${money(outMinor)} recorded.`);
      setWhat(''); setCost(''); setSupplier('');
      load(range);
    } catch {
      setFailed('That expense did not save.');
    } finally {
      setSavingOut(false);
    }
  }

  async function remove(kind: 'expenses' | 'money', id: number) {
    setFailed(''); setSaved('');
    try {
      const response = await fetch(`/api/admin/${kind}?id=${id}`, { method: 'DELETE' });
      if (!response.ok) {
        const body = await response.json() as { error?: string };
        setFailed(body.error || 'That could not be removed.');
        return;
      }
      load(range);
    } catch {
      setFailed('That could not be removed.');
    }
  }

  return (
    <AdminShell current="/admin/money" title="Money" lead="What came in, what went out, and who still owes you.">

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

      {/* In, out, what is left. The three numbers that answer "did I make money
          this month", which is the question she actually asks. */}
      <div className="mn-three">
        <div className="ov-stat">
          <span className="ov-label"><Wallet size={13} /> Money in</span>
          <strong>{money(data.received.totalMinor)}</strong>
          <small>{data.received.count} payment{data.received.count === 1 ? '' : 's'}</small>
        </div>
        <div className="ov-stat">
          <span className="ov-label">Money out</span>
          <strong>{money(data.spent.totalMinor)}</strong>
          <small>{data.spent.count} expense{data.spent.count === 1 ? '' : 's'}</small>
        </div>
        <div className={data.kept >= 0 ? 'ov-big' : 'ov-big bad'}>
          <span className="ov-label">What you kept</span>
          <strong>{money(data.kept)}</strong>
          <small>in {RANGES[range].label}</small>
        </div>
      </div>

      {failed ? <p className="ad-fail" role="alert">{failed}</p> : null}
      {saved ? <p className="mn-ok" role="status"><Check size={14} /> {saved}</p> : null}

      {/* Tap to open. On a phone the two things she does most here sit at the
          top, closed, rather than two long forms she has to scroll past. */}
      <div className="mn-forms">
      <details className="ad-panel mn-form">
        <summary><h2>+ Money in</h2><small>Record a payment against an order</small></summary>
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
      </details>

      <details className="ad-panel mn-form">
        <summary><h2>− Money out</h2><small>Record an expense</small></summary>
        <div className="row no-grid">
          <label className="no-wide">
            What was it for
            <input className="ad-input" value={what} placeholder="Black oak moulding, 40 lengths"
              onChange={(event) => setWhat(event.target.value)} />
          </label>
          <label>
            Kind of spend
            <select className="ad-select" value={category} onChange={(event) => setCategory(event.target.value)}>
              {CATEGORIES.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
            </select>
          </label>
          <label>
            Amount, in naira
            <input className="ad-input" value={cost} placeholder="0" inputMode="numeric"
              onChange={(event) => setCost(event.target.value)} />
          </label>
          <label>
            Who you paid
            <input className="ad-input" value={supplier} placeholder="Optional"
              onChange={(event) => setSupplier(event.target.value)} />
          </label>
          <label>
            When
            <input className="ad-input" type="date" max={today()} value={spentAt}
              onChange={(event) => setSpentAt(event.target.value)} />
          </label>
        </div>
        <div className="row no-foot">
          <div className="no-total">
            <span>Adding</span>
            <strong className="money">{money(outMinor)}</strong>
            <small>{CATEGORY_LABEL[category]}</small>
          </div>
          <button type="button" className="ad-btn ad-btn-primary" onClick={addExpense} disabled={savingOut || !what.trim() || !outMinor}>
            {savingOut ? 'Saving...' : 'Record the expense'}
          </button>
        </div>
      </details>

      </div>

      {/* Profit and loss, in the order an accountant reads it. Materials are
          left out of running costs because what a piece costs to make is
          already counted in "cost to make"; counting the moulding bill as well
          would charge the same wood twice. */}
      <div className="ad-panel mn-pl">
        <header>
          <h2>Profit and loss · {RANGES[range].label}</h2>
          <button type="button" className="ad-btn" onClick={exportCsv}><Download size={14} /> Export for your accountant</button>
        </header>
        <div className="mn-pl-lines">
          <div><span>Sales</span><small>{data.sold.orders} order{data.sold.orders === 1 ? '' : 's'} placed, paid or not</small><b>{money(pl.sales)}</b></div>
          <div><span>Cost to make what sold</span><small>{data.margin.coveredPct === 100 || pl.sales === 0 ? 'From the cost on each product' : `Known for ${data.margin.coveredPct}% of sales`}</small><b>−{money(pl.cost)}</b></div>
          <div className="is-sub"><span>Gross profit</span><small /><b>{money(pl.gross)}</b></div>
          <div><span>Running costs</span><small>Rent, power, staff, delivery, adverts and the rest</small><b>−{money(pl.running)}</b></div>
          <div className={pl.net < 0 ? 'is-total bad' : 'is-total'}><span>Profit</span><small>{pl.net < 0 ? 'A loss this month' : 'Before tax'}</small><b>{money(pl.net)}</b></div>
        </div>
        {pl.sales > 0 && data.margin.coveredPct < 100 ? (
          <p className="row muted st-note">
            {100 - data.margin.coveredPct}% of sales have no cost price yet, so profit reads higher than it is.{' '}
            <a href="/admin/products">Add cost prices in Products</a>.
          </p>
        ) : null}
      </div>

      <div className="ov-money">
        <div className="ov-stat">
          <span className="ov-label">Sold in this period</span>
          <strong>{money(data.sold.totalMinor)}</strong>
          <small>{data.sold.orders} order{data.sold.orders === 1 ? '' : 's'}, not all paid yet</small>
        </div>
        <div className="ov-side">
          <div className={data.owed.overAMonthMinor > 0 ? 'ov-stat warn' : 'ov-stat'}>
            <span className="ov-label">Still owed to you</span>
            <strong>{money(data.owed.totalMinor)}</strong>
            <small>across {data.owed.orders} order{data.owed.orders === 1 ? '' : 's'}, all time</small>
          </div>
        </div>
      </div>

      {/* Earned, not taken in. Only lines with a cost count, and the header says
          how much of the period's sales that covers, so a margin worked out
          from two costed pieces out of forty never passes for the whole shop. */}
      <div className="ad-panel">
        <header>
          <h2>What each piece earns</h2>
          <small>
            {data.margin.revenueMinor === 0
              ? 'Nothing sold in this period'
              : data.margin.coveredPct === 100
                ? 'Price minus cost to make, on everything sold'
                : `Covers ${data.margin.coveredPct}% of sales. Add costs in Products & stock for the rest.`}
          </small>
        </header>
        {data.margin.costedRevenueMinor > 0 ? (
          <div className="mn-aged">
            <div><span>Sold, with a cost</span><strong>{money(data.margin.costedRevenueMinor)}</strong></div>
            <div><span>Cost to make</span><strong>{money(data.margin.costMinor)}</strong></div>
            <div className={data.margin.marginMinor < 0 ? 'bad' : ''}>
              <span>Earned</span><strong>{money(data.margin.marginMinor)}{data.margin.marginPct !== null ? ` · ${data.margin.marginPct}%` : ''}</strong>
            </div>
          </div>
        ) : null}
        {data.margin.lines.map((line) => (
          <div className="row mn-margin" key={line.slug}>
            <div>
              <strong>{line.name}</strong>
              <small className="muted">
                {line.qty} sold · {money(line.revenueMinor)}
                {line.marginPct !== null && line.costedQty < line.qty ? ` · earned figure is on ${line.costedQty} of ${line.qty}` : ''}
              </small>
            </div>
            {line.marginPct === null ? (
              <a className="pill pill-soft" href="/admin/products">No cost yet</a>
            ) : (
              <>
                <span className="money">{money(line.marginMinor)}</span>
                <span className={`pill ${line.marginPct < 20 ? 'pill-warn' : line.marginPct < 40 ? 'pill-part_paid' : 'pill-paid'}`}>{line.marginPct}%</span>
              </>
            )}
          </div>
        ))}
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
            <div className="row mn-entry" key={payment.id}>
              <span>
                <strong style={{ display: 'block', fontWeight: 600 }}>{payment.customerName}</strong>
                <small className="muted">{payment.reference} · {payment.receivedAt} · {METHOD_LABEL[payment.method] ?? payment.method}</small>
              </span>
              <span className="money">{money(payment.amountMinor)}</span>
              <button type="button" className="mn-del" aria-label={`Remove this payment of ${money(payment.amountMinor)}`}
                onClick={() => remove('money', payment.id)}>
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>

        <div className="ad-panel">
          <header><h2>What you spent it on</h2></header>
          {data.expenses.length === 0 ? (
            <div className="row"><span className="muted">Nothing recorded in this period.</span></div>
          ) : data.expenses.map((expense) => (
            <div className="row mn-entry" key={expense.id}>
              <span>
                <strong style={{ display: 'block', fontWeight: 600 }}>{expense.description}</strong>
                <small className="muted">
                  {CATEGORY_LABEL[expense.category] ?? expense.category} · {expense.spentAt}
                  {expense.supplier ? ` · ${expense.supplier}` : ''}
                </small>
              </span>
              <span className="money">{money(expense.amountMinor)}</span>
              <button type="button" className="mn-del" aria-label={`Remove ${expense.description}`}
                onClick={() => remove('expenses', expense.id)}>
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="ov-two">
        {/* Where the money went, biggest first. The answer to "why was this
            month tight" is almost always one line in this list. */}
        <div className="ad-panel">
          <header><h2>Where the money went</h2></header>
          {data.categories.length === 0 ? (
            <div className="row"><span className="muted">Nothing spent in this period.</span></div>
          ) : data.categories.map((entry) => (
            <div className="row ov-line" key={entry.category}>
              <span>{CATEGORY_LABEL[entry.category] ?? entry.category}</span>
              <span className="muted">{entry.count}</span>
              <span className="money">{money(entry.totalMinor)}</span>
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

      {/* Said plainly, because the difference between cash and profit is where
          a shop owner gets caught out. */}
      <p className="ov-caveat">
        "What you kept" is money that arrived minus money that left, in this period. It is not the
        same as profit: buying ₦200,000 of moulding in one month that sells across the next three
        makes this month look bad and the next two look better than they were. The profit and loss
        above is the truer figure, and gets more accurate as cost prices are added to products.
        <a href="/admin/orders" style={{ marginLeft: 6 }}>Open orders <ArrowRight size={12} style={{ verticalAlign: -1 }} /></a>
      </p>
    </AdminShell>
  );
}
