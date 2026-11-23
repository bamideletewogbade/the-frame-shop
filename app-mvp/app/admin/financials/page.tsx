'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, Download, Trash2 } from '@/lib/icons';
import { AdminShell } from '@/components/admin-shell';
import { AgeBar, HBars, MonthlyInOut, ProfitWaterfall, SERIES, type MonthPoint, type Step } from '@/components/admin-charts';
import { money } from '@/data/catalogue';
import { waNumber } from '@/lib/phone';
import { lagosToday } from '@/data/admin-store';

/**
 * Financials (was Money, renamed 2026-11).
 *
 * LAID OUT TO BE READ, not studied: one headline figure (profit this month),
 * three supporting numbers, the two things she records, then charts that each
 * answer one question. Colour means the same thing in every chart: gold is
 * sales, blue is money in, olive is money out (components/admin-charts.tsx).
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
  months: MonthPoint[];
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

/** The shop's day, so a payment taken just after midnight in Lagos is not "in the future". */
const today = () => lagosToday();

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

export default function AdminFinancials() {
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
  const [activity, setActivity] = useState<'in' | 'out'>('in');
  const [allDebts, setAllDebts] = useState(false);

  const load = useCallback((index: number) => {
    const { from, to } = RANGES[index];
    fetch(`/api/admin/money?from=${from}&to=${to}`)
      .then((response) => response.json() as Promise<Money>)
      .then((body) => {
        if (body.error) { setFailed(body.error); return; }
        setFailed('');
        setData(body);
      })
      .catch(() => setFailed('Financials could not be loaded.'));
  }, []);

  useEffect(() => { load(range); }, [load, range]);

  if (failed && !data) return <AdminShell current="/admin/financials" title="Financials"><p className="ad-fail">{failed}</p></AdminShell>;
  if (!data) return <AdminShell current="/admin/financials" title="Financials">Loading...</AdminShell>;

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
    link.download = `frame-shop-financials-${RANGES[range].from.slice(0, 7)}.csv`;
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

  async function remove(kind: 'expenses' | 'money', id: number, question: string) {
    if (!window.confirm(question)) return;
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

  const monthName = RANGES[range].label.split(' ')[0];
  const steps: Step[] = [
    { key: 'sales', label: 'Sales', minor: pl.sales, kind: 'start' },
    { key: 'cost', label: 'Cost to make', minor: pl.cost, kind: 'less' },
    { key: 'gross', label: 'Gross profit', minor: pl.gross, kind: 'subtotal' },
    { key: 'running', label: 'Running costs', minor: pl.running, kind: 'less' },
    { key: 'net', label: 'Profit', minor: pl.net, kind: 'total' },
  ];
  const debts = allDebts ? data.debts : data.debts.slice(0, 4);
  const uncosted = data.margin.lines.filter((line) => line.marginPct === null);
  const costed = data.margin.lines.filter((line) => line.marginPct !== null);

  return (
    <AdminShell current="/admin/financials" title="Financials" lead="What came in, what went out, and what you kept.">

      <div className="fn-months" role="group" aria-label="Choose a month">
        {RANGES.map((option, index) => (
          <button type="button" key={option.from} aria-pressed={index === range} onClick={() => setRange(index)}>
            {index === 0 ? 'This month' : option.label.split(' ')[0]}
          </button>
        ))}
      </div>

      {/* One headline figure, and the three numbers it is made from. */}
      <section className="fn-hero" aria-label={`${RANGES[range].label} at a glance`}>
        <div className={pl.net < 0 ? 'fn-profit is-loss' : 'fn-profit'}>
          <span>{pl.net < 0 ? 'Loss' : 'Profit'} in {monthName}</span>
          <strong>{money(Math.abs(pl.net))}</strong>
          <small>
            {pl.sales === 0 ? 'No sales yet this month.'
              : `From ${money(pl.sales)} of sales.${data.margin.coveredPct < 100 ? ' Some pieces have no cost price yet.' : ''}`}
          </small>
        </div>
        <div className="fn-figs">
          <div><span><i style={{ background: SERIES.received }} /> Money in</span><strong>{money(data.received.totalMinor)}</strong><small>{data.received.count} payment{data.received.count === 1 ? '' : 's'}</small></div>
          <div><span><i style={{ background: SERIES.spent }} /> Money out</span><strong>{money(data.spent.totalMinor)}</strong><small>{data.spent.count} expense{data.spent.count === 1 ? '' : 's'}</small></div>
          <div className={data.owed.overAMonthMinor > 0 ? 'is-warn' : ''}><span>Owed to you</span><strong>{money(data.owed.totalMinor)}</strong><small>{data.owed.orders} order{data.owed.orders === 1 ? '' : 's'}</small></div>
        </div>
      </section>

      {failed ? <p className="ad-fail" role="alert">{failed}</p> : null}
      {saved ? <p className="mn-ok" role="status"><Check size={14} /> {saved}</p> : null}

      {/* The two things she records, closed until needed. */}
      <div className="mn-forms">
        <details className="ad-panel mn-form">
          <summary><h2>+ Money in</h2><small>A customer paid</small></summary>
          <div className="row no-grid">
            <label className="no-wide">
              Which order
              <select className="ad-select" value={orderId} onChange={(event) => setOrderId(event.target.value)}>
                <option value="">Choose an order</option>
                {data.unpaid.map((entry) => (
                  <option key={entry.id} value={entry.id}>{entry.reference} · {entry.customerName} · {money(entry.dueMinor)} owing</option>
                ))}
              </select>
            </label>
            <label>
              Amount (₦)
              <input className="ad-input" value={amount} inputMode="numeric"
                placeholder={chosen ? String(Math.round(chosen.dueMinor / 100)) : '0'}
                onChange={(event) => setAmount(event.target.value)} />
            </label>
            <label>
              Paid by
              <select className="ad-select" value={method} onChange={(event) => setMethod(event.target.value)}>
                {METHODS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
              </select>
            </label>
            <label>
              Date
              <input className="ad-input" type="date" max={today()} value={receivedAt} onChange={(event) => setReceivedAt(event.target.value)} />
            </label>
          </div>
          <div className="row no-foot">
            <div className="no-total">
              {chosen ? (
                <>
                  <span>Left owing after this</span>
                  <strong className="money">{money(Math.max(0, chosen.dueMinor - amountMinor))}</strong>
                </>
              ) : <span>Choose an order first</span>}
            </div>
            <button type="button" className="ad-btn ad-btn-primary" onClick={record} disabled={saving || !orderId || !amountMinor}>
              {saving ? 'Saving...' : 'Record payment'}
            </button>
          </div>
        </details>

        <details className="ad-panel mn-form">
          <summary><h2>− Money out</h2><small>You paid for something</small></summary>
          <div className="row no-grid">
            <label className="no-wide">
              What for
              <input className="ad-input" value={what} placeholder="Black oak moulding, 40 lengths" onChange={(event) => setWhat(event.target.value)} />
            </label>
            <label>
              Kind
              <select className="ad-select" value={category} onChange={(event) => setCategory(event.target.value)}>
                {CATEGORIES.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
              </select>
            </label>
            <label>
              Amount (₦)
              <input className="ad-input" value={cost} placeholder="0" inputMode="numeric" onChange={(event) => setCost(event.target.value)} />
            </label>
            <label>
              Paid to <span className="muted">(optional)</span>
              <input className="ad-input" value={supplier} onChange={(event) => setSupplier(event.target.value)} />
            </label>
            <label>
              Date
              <input className="ad-input" type="date" max={today()} value={spentAt} onChange={(event) => setSpentAt(event.target.value)} />
            </label>
          </div>
          <div className="row no-foot">
            <div className="no-total"><span>Adding</span><strong className="money">{money(outMinor)}</strong></div>
            <button type="button" className="ad-btn ad-btn-primary" onClick={addExpense} disabled={savingOut || !what.trim() || !outMinor}>
              {savingOut ? 'Saving...' : 'Record expense'}
            </button>
          </div>
        </details>
      </div>

      <div className="fn-grid">
        <section className="ad-panel fn-chart is-wide">
          <header><h2>Money in and out</h2><small>Last six months · tap a month to see what you kept</small></header>
          <div className="fn-chart-body"><MonthlyInOut months={data.months} highlight={RANGES[range].from} /></div>
        </section>

        <section className="ad-panel fn-chart">
          <header>
            <h2>From sales to profit</h2>
            <button type="button" className="ad-btn" onClick={exportCsv}><Download size={14} /> Export</button>
          </header>
          <div className="fn-chart-body">
            <ProfitWaterfall steps={steps} />
            {pl.sales > 0 && data.margin.coveredPct < 100 ? (
              <p className="fn-note">Cost known for {data.margin.coveredPct}% of sales. <a href="/admin/products">Add cost prices</a> for a truer profit.</p>
            ) : null}
          </div>
        </section>

        <section className="ad-panel fn-chart">
          <header><h2>Owed to you</h2><small>All unpaid orders</small></header>
          <div className="fn-chart-body">
            <AgeBar
              totalMinor={data.owed.totalMinor}
              segments={[
                { key: 'due', label: 'Not due yet', minor: data.owed.notYetDueMinor, color: '#C8C0B2' },
                { key: 'week', label: 'Up to a week late', minor: data.owed.upToAWeekMinor, color: '#E9A62B' },
                { key: 'month', label: '1 to 4 weeks late', minor: data.owed.upToAMonthMinor, color: '#E07F52' },
                { key: 'over', label: 'Over a month late', minor: data.owed.overAMonthMinor, color: '#C73B3B' },
              ]}
            />
            {debts.length ? (
              <ul className="fn-debts">
                {debts.map((debt) => (
                  <li key={debt.orderId} className={debt.daysOverdue > 7 ? 'is-late' : ''}>
                    <span><b>{debt.customerName}</b><small>{debt.reference} · {overdueLabel(debt.daysOverdue)}</small></span>
                    <strong>{money(debt.dueMinor)}</strong>
                    {waNumber(debt.phone) ? (
                      <a className="ad-btn" target="_blank" rel="noreferrer"
                        href={`https://wa.me/${waNumber(debt.phone)}?text=${encodeURIComponent(`Hello ${debt.customerName}, a gentle reminder about order ${debt.reference}. There is ${money(debt.dueMinor)} outstanding. Thank you.`)}`}>
                        Remind
                      </a>
                    ) : <span />}
                  </li>
                ))}
              </ul>
            ) : null}
            {data.debts.length > 4 ? (
              <button type="button" className="ov-more" onClick={() => setAllDebts((value) => !value)}>
                {allDebts ? 'Show fewer' : `Show all ${data.debts.length}`}
              </button>
            ) : null}
          </div>
        </section>

        <section className="ad-panel fn-chart">
          <header><h2>Where the money went</h2><small>{monthName}</small></header>
          <div className="fn-chart-body">
            <HBars color={SERIES.spent} empty="Nothing spent this month."
              rows={data.categories.map((entry) => ({
                key: entry.category, label: CATEGORY_LABEL[entry.category] ?? entry.category,
                valueMinor: entry.totalMinor, note: `${entry.count} expense${entry.count === 1 ? '' : 's'}`,
              }))} />
          </div>
        </section>

        <section className="ad-panel fn-chart">
          <header><h2>How customers paid</h2><small>{monthName}</small></header>
          <div className="fn-chart-body">
            <HBars color={SERIES.received} empty="No payments this month."
              rows={data.methods.map((entry) => ({
                key: entry.method, label: METHOD_LABEL[entry.method] ?? entry.method,
                valueMinor: entry.totalMinor, note: `${entry.count} payment${entry.count === 1 ? '' : 's'}`,
              }))} />
          </div>
        </section>

        <section className="ad-panel fn-chart">
          <header><h2>What each piece earned</h2><small>Price minus cost to make</small></header>
          <div className="fn-chart-body">
            <HBars color={SERIES.sold} empty={data.margin.lines.length ? 'No cost prices yet for what sold.' : 'Nothing sold this month.'}
              rows={costed.slice(0, 6).map((line) => ({
                key: line.slug, label: line.name, valueMinor: Math.max(0, line.marginMinor),
                note: `${line.qty} sold · ${line.marginPct}%`,
              }))} />
            {uncosted.length ? (
              <p className="fn-note">No cost price yet: {uncosted.map((line) => line.name).join(', ')}. <a href="/admin/products">Add them</a>.</p>
            ) : null}
          </div>
        </section>
      </div>

      {/* Every payment and expense in the month, one list at a time. */}
      <section className="ad-panel fn-activity">
        <header>
          <h2>{monthName} in detail</h2>
          <div className="ov-chips" role="group" aria-label="Show">
            <button type="button" aria-pressed={activity === 'in'} onClick={() => setActivity('in')}>Money in <b>{data.payments.length}</b></button>
            <button type="button" aria-pressed={activity === 'out'} onClick={() => setActivity('out')}>Money out <b>{data.expenses.length}</b></button>
          </div>
        </header>
        {activity === 'in' ? (
          data.payments.length === 0 ? <div className="row"><span className="muted">No payments recorded this month.</span></div>
            : data.payments.map((payment) => (
              <div className="row mn-entry" key={payment.id}>
                <span>
                  <strong>{payment.customerName}</strong>
                  <small className="muted">{payment.receivedAt} · {METHOD_LABEL[payment.method] ?? payment.method} · {payment.reference}</small>
                </span>
                <span className="money">{money(payment.amountMinor)}</span>
                <button type="button" className="mn-del" aria-label={`Remove this payment of ${money(payment.amountMinor)}`} onClick={() => remove('money', payment.id, `Remove ${money(payment.amountMinor)} from ${payment.customerName} (${payment.reference})? The order will show it as owing again.`)}>
                  <Trash2 size={13} />
                </button>
              </div>
            ))
        ) : (
          data.expenses.length === 0 ? <div className="row"><span className="muted">No expenses recorded this month.</span></div>
            : data.expenses.map((expense) => (
              <div className="row mn-entry" key={expense.id}>
                <span>
                  <strong>{expense.description}</strong>
                  <small className="muted">{expense.spentAt} · {CATEGORY_LABEL[expense.category] ?? expense.category}{expense.supplier ? ` · ${expense.supplier}` : ''}</small>
                </span>
                <span className="money">{money(expense.amountMinor)}</span>
                <button type="button" className="mn-del" aria-label={`Remove ${expense.description}`} onClick={() => remove('expenses', expense.id, `Remove the expense "${expense.description}" (${money(expense.amountMinor)})?`)}>
                  <Trash2 size={13} />
                </button>
              </div>
            ))
        )}
      </section>

      <p className="fn-foot">
        Profit uses each product&apos;s cost price; materials bought are counted there, not twice.
        Money in and out are cash: what actually arrived and left this month.
      </p>
    </AdminShell>
  );
}
