'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowRight, MessageSquare, Package, Sparkles, Wallet } from '@/lib/icons';
import { AdminShell } from '@/components/admin-shell';
import { AI_ENABLED } from '@/lib/features';
import { AgeBar, HBars, SERIES, Sparkline, WeeklyColumns, type WeekPoint } from '@/components/admin-charts';
import { money } from '@/data/catalogue';

/**
 * Work needing attention, cash position, then trends. All figures come from
 * the metrics API. The optional AI brief is fetched only on request and has
 * its own loading/failure state so it cannot block the operational overview.
 */

type Overview = {
  month: { label: string };
  sales: { current: Sales; previous: Sales };
  received: { current: { totalMinor: number }; previous: { totalMinor: number } };
  spent: { current: { totalMinor: number } };
  kept: { current: number; previous: number };
  owed: { totalMinor: number; orders: number; oldestDays: number };
  ageing: { totalMinor: number; notYetDueMinor: number; upToAWeekMinor: number; upToAMonthMinor: number; overAMonthMinor: number };
  weeks: Array<WeekPoint & { spentMinor: number }>;
  late: Promised[];
  dueSoon: Promised[];
  waiting: Waiting[];
  topProducts: Array<{ slug: string; name: string; qty: number; revenueMinor: number }>;
  channels: Array<{ channel: string; orders: number; revenueMinor: number }>;
  conversion: { enquiries: number; ordered: number };
  error?: string;
};

type Sales = { orders: number; totalMinor: number; averageMinor: number };
type Promised = { reference: string; customerName: string; dueDate: string; daysLate: number; totalMinor: number };
type Waiting = { id: string; name: string; channel: string; message: string; hours: number };
type Filter = 'all' | 'late' | 'waiting' | 'due';

const CHANNEL_LABEL: Record<string, string> = {
  whatsapp: 'WhatsApp', instagram: 'Instagram', shop: 'Website', walk_in: 'Walk in', website: 'Website',
};

/** "3 days", "5 hours". Plain, and never "72h" or "400 hours". */
function waited(hours: number) {
  if (hours < 1) return 'just now';
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'}`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'}`;
}

const shortDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', timeZone: 'UTC' });

function Delta({ now, before, label }: { now: number; before: number; label: string }) {
  if (!before) return <small>{label} · No previous-month baseline</small>;
  const change = Math.round(((now - before) / before) * 100);
  return (
    <small>
      <b className={change >= 0 ? 'up' : 'down'}>{change >= 0 ? '▲' : '▼'} {Math.abs(change)}%</b> vs full previous month · {label}
    </small>
  );
}

export default function AdminOverview() {
  const [data, setData] = useState<Overview | null>(null);
  const [failed, setFailed] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [expanded, setExpanded] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [refreshing, setRefreshing] = useState(true);
  const [updated, setUpdated] = useState('');
  const [noteLoading, setNoteLoading] = useState(false);
  const noteRequest = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let disposed = false;
    const timeout = window.setTimeout(() => controller.abort(), 20_000);
    setRefreshing(true);
    setFailed('');
    setNote(null);
    setNoteLoading(false);
    // Loading or refreshing the dashboard never needs an AI request.
    fetch('/api/admin/overview?note=no', { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => {
        if (response.status === 401) throw new Error('Your session has expired. Sign in again to refresh the overview.');
        const body = await response.json() as Overview;
        if (!response.ok || body.error) throw new Error(body.error || 'The overview could not be loaded.');
        return body;
      })
      .then((body) => {
        if (disposed) return;
        setData(body);
        setUpdated(new Date().toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Lagos' }));
      })
      .catch((error: unknown) => {
        if (!disposed) setFailed(controller.signal.aborted ? 'The overview took too long to load. Please try again.' : error instanceof Error ? error.message : 'The overview could not be loaded.');
      })
      .finally(() => { window.clearTimeout(timeout); if (!disposed) setRefreshing(false); });
    return () => { disposed = true; window.clearTimeout(timeout); controller.abort(); noteRequest.current?.abort(); noteRequest.current = null; };
  }, [refresh]);

  async function readBrief() {
    const controller = new AbortController();
    noteRequest.current?.abort();
    noteRequest.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 25_000);
    setNoteLoading(true);
    setNote(null);
    try {
      const response = await fetch('/api/admin/overview?note=only', { signal: controller.signal, cache: 'no-store' });
      if (!response.ok) throw new Error('Brief unavailable');
      const result = await response.json() as { note?: string };
      if (noteRequest.current === controller) setNote(result.note || 'The AI brief is unavailable. Your figures and work queue are still ready to use.');
    } catch {
      if (noteRequest.current === controller && !controller.signal.aborted) setNote('The AI brief is unavailable. Please try again later.');
      if (noteRequest.current === controller && controller.signal.aborted) setNote('The AI brief was interrupted. You can try again.');
    } finally {
      window.clearTimeout(timeout);
      if (noteRequest.current === controller) setNoteLoading(false);
    }
  }

  if (failed && !data) return <AdminShell current="/admin" title="Overview"><p className="ad-fail" role="alert">{failed}</p><button className="ad-btn" onClick={() => setRefresh((value) => value + 1)}>Try again</button> <a className="ad-btn" href="/admin/login">Sign in</a></AdminShell>;
  if (!data) {
    return (
      <AdminShell current="/admin" title="Overview">
        <p role="status">Loading your shop overview…</p>
        <div className="ov-tiles is-loading" aria-busy="true" aria-label="Loading overview">{[0, 1, 2, 3].map((i) => <div className="ov-tile" key={i} />)}</div>
      </AdminShell>
    );
  }

  // One list of "somebody is expecting something from you", late first,
  // because a broken promise costs more than a slow reply.
  const tasks = [
    ...data.late.map((order) => ({ kind: 'late' as const, key: order.reference, href: '/admin/orders',
      title: `${order.reference} · ${order.customerName}`,
      detail: `promised ${shortDate(order.dueDate)}, ${order.daysLate} day${order.daysLate === 1 ? '' : 's'} late`,
      amount: order.totalMinor })),
    ...data.waiting.map((enquiry) => ({ kind: 'waiting' as const, key: enquiry.id, href: '/admin/enquiries',
      title: `${enquiry.name}, waiting ${waited(enquiry.hours)}`,
      detail: `${CHANNEL_LABEL[enquiry.channel] ?? enquiry.channel}: ${enquiry.message}`, amount: 0 })),
    ...data.dueSoon.map((order) => ({ kind: 'due' as const, key: order.reference, href: '/admin/orders',
      title: `${order.reference} · ${order.customerName}`,
      detail: `due ${shortDate(order.dueDate)}`, amount: order.totalMinor })),
  ];
  const counts = { late: data.late.length, waiting: data.waiting.length, due: data.dueSoon.length };
  const visible = tasks.filter((task) => filter === 'all' || task.kind === filter);
  const shown = expanded ? visible : visible.slice(0, 3);
  const TAG = { late: 'Late', waiting: 'Waiting', due: 'Due soon' };

  const soldLine = data.weeks.map((week) => week.soldMinor);
  const receivedLine = data.weeks.map((week) => week.receivedMinor);
  const keptLine = data.weeks.map((week) => week.receivedMinor - week.spentMinor);

  return (
    <AdminShell current="/admin" title="Overview" lead="Your shop at a glance. Start with what needs attention.">

      <div className="ov-toolbar">
        <div><strong>{data.month.label}</strong><span role="status">{refreshing ? 'Refreshing…' : `Updated ${updated} · Lagos time`}</span></div>
        <div className="ov-actions">
          <a className="ad-btn" href="/admin/orders"><Package size={16} /> Manage orders</a>
          <a className="ad-btn" href="/admin/enquiries"><MessageSquare size={16} /> Enquiries</a>
          <a className="ad-btn" href="/admin/money"><Wallet size={16} /> Record money</a>
          <button type="button" className="ad-btn" disabled={refreshing} onClick={() => setRefresh((value) => value + 1)}>Refresh</button>
        </div>
      </div>
      {failed ? <p className="ad-fail" role="alert">{failed} Showing the last loaded figures. <a href="/admin/login">Sign in</a></p> : null}

      <section className="ov-workday" aria-label="Work needing attention">
        {([
          { kind: 'late', label: 'Overdue orders', count: counts.late, detail: 'Past the promised date' },
          { kind: 'waiting', label: 'Awaiting a reply', count: counts.waiting, detail: 'New enquiries to follow up' },
          { kind: 'due', label: 'Due soon', count: counts.due, detail: 'Today and the next 3 days' },
        ] as const).map((item) => <a key={item.kind} href="#attention" className={`ov-workday-item is-${item.kind}`}
          onClick={() => { setFilter(item.kind); setExpanded(false); }}>
          <span>{item.label}<small>{item.detail}</small></span><strong>{item.count}</strong><ArrowRight size={16} />
        </a>)}
      </section>

      {/* 1. Is money coming in? */}
      <div className="ov-tiles">
        <div className="ov-tile is-hero">
          <span className="ov-label">Sold this month</span>
          <strong>{money(data.sales.current.totalMinor)}</strong>
          <Delta now={data.sales.current.totalMinor} before={data.sales.previous.totalMinor}
            label={`${data.sales.current.orders} order${data.sales.current.orders === 1 ? '' : 's'}, avg ${money(data.sales.current.averageMinor)}`} />
          <Sparkline values={soldLine} color={SERIES.sold} label="Sold per week, last twelve weeks" />
        </div>

        <a className="ov-tile" href="/admin/money">
          <span className="ov-label">Received</span>
          <strong>{money(data.received.current.totalMinor)}</strong>
          <small>paid to you this month</small>
          <Sparkline values={receivedLine} color={SERIES.received} label="Received per week, last twelve weeks" />
        </a>

        {/* Aged on purpose: ninety thousand owed this week is trading, the
            same amount at sixty days is a collection problem. */}
        <a className={data.owed.oldestDays > 14 ? 'ov-tile is-warn' : 'ov-tile'} href="/admin/money">
          <span className="ov-label">Owed to you</span>
          <strong>{money(data.owed.totalMinor)}</strong>
          <small>
            {data.owed.orders} order{data.owed.orders === 1 ? '' : 's'}
            {data.owed.oldestDays > 0 ? `, oldest ${data.owed.oldestDays} days` : ''}
          </small>
        </a>

        <a className="ov-tile" href="/admin/money">
          <span className="ov-label">Net cash movement</span>
          <strong className={data.kept.current < 0 ? 'loss' : undefined}>{money(data.kept.current)}</strong>
          <small>{money(data.received.current.totalMinor)} in, {money(data.spent.current.totalMinor)} out</small>
          <Sparkline values={keptLine} color={SERIES.sold} label="Money in minus money out per week, last twelve weeks" />
        </a>
      </div>

      {/* 2. Who needs me today? */}
      <div className="ad-panel ov-needs" id="attention">
        <header>
          <h2>{tasks.length === 0 ? 'Your work queue is clear' : 'Needs attention'}</h2>
          {tasks.length ? (
            <div className="ov-chips" role="group" aria-label="Show">
              <button type="button" aria-pressed={filter === 'all'} onClick={() => { setFilter('all'); setExpanded(false); }}>All <b>{tasks.length}</b></button>
              {(['late', 'waiting', 'due'] as const).map((kind) => (
                <button type="button" key={kind} className={`is-${kind}`} aria-pressed={filter === kind}
                  onClick={() => { setFilter(kind); setExpanded(false); }}>
                  {TAG[kind]} <b>{counts[kind]}</b>
                </button>
              ))}
            </div>
          ) : null}
        </header>

        {shown.map((task) => (
          <a className={`row ov-row is-${task.kind}`} key={`${task.kind}-${task.key}`} href={task.href}>
            <span className="ov-tag">{TAG[task.kind]}</span>
            <div>
              <strong>{task.title}</strong>
              <small>{task.detail}</small>
            </div>
            <span className="money">{task.amount ? money(task.amount) : ''}</span>
            <ArrowRight size={15} />
          </a>
        ))}

        {visible.length > 3 ? (
          <button type="button" className="ov-more" onClick={() => setExpanded((value) => !value)}>
            {expanded ? 'Show fewer' : `Show ${visible.length - 3} more`}
          </button>
        ) : null}

        {visible.length === 0 ? (
          <div className="row"><span className="muted">{filter === 'all' ? 'No overdue orders, new enquiries or orders due in the next three days in your records.' : `No ${TAG[filter].toLowerCase()} items in your records.`}</span></div>
        ) : null}
      </div>

      {AI_ENABLED ? <section className="ov-brief" aria-label="AI daily brief">
        <div><Sparkles size={18} /><div><strong>Daily brief <span>AI</span></strong><p>A short reading of your latest shop records. Check it against the figures before acting.</p></div></div>
        <button type="button" className="ad-btn" disabled={noteLoading || refreshing || !!failed} onClick={readBrief}>{noteLoading ? 'Preparing brief…' : note ? 'Regenerate brief' : 'Generate brief'}</button>
        <div className="ov-brief-result" role="status">{noteLoading ? 'Reading your latest figures…' : note}</div>
      </section> : null}

      {/* 3. Which way is it going? */}
      <div className="ov-charts">
        <section className="ad-panel ov-chart is-wide">
          <header><h2>Sold and received, week by week</h2><small>Last 12 weeks</small></header>
          <WeeklyColumns weeks={data.weeks} />
        </section>

        <section className="ad-panel ov-chart">
          <header>
            <h2>Balances by promised order date</h2>
            <a className="ad-btn" href="/admin/money">View balances</a>
          </header>
          <AgeBar
            totalMinor={data.ageing.totalMinor}
            segments={[
              { key: 'due', label: 'Not due yet', minor: data.ageing.notYetDueMinor, color: '#C8C0B2' },
              { key: 'week', label: 'Up to a week late', minor: data.ageing.upToAWeekMinor, color: '#E9A62B' },
              { key: 'month', label: '1 to 4 weeks late', minor: data.ageing.upToAMonthMinor, color: '#E07F52' },
              { key: 'over', label: 'Over a month late', minor: data.ageing.overAMonthMinor, color: '#C73B3B' },
            ]}
          />
        </section>

        {/* She runs three Instagram accounts, a WhatsApp line and a website and
            has never been able to see which of them actually produces orders. */}
        <section className="ad-panel ov-chart">
          <header><h2>Where this month's orders came from</h2></header>
          <HBars
            empty="No orders yet this month."
            rows={data.channels.map((item) => ({
              key: item.channel,
              label: CHANNEL_LABEL[item.channel] ?? item.channel,
              valueMinor: item.revenueMinor,
              note: `${item.orders} order${item.orders === 1 ? '' : 's'}`,
            }))}
          />
        </section>

        <section className="ad-panel ov-chart">
          <header>
            <h2>What sold this month</h2>
            <a className="ad-btn" href="/admin/products">Products</a>
          </header>
          <HBars
            empty="Nothing sold yet this month."
            rows={data.topProducts.map((item) => ({
              key: item.slug, label: item.name, valueMinor: item.revenueMinor, note: `${item.qty} sold`,
            }))}
          />
        </section>
      </div>

      {/* Said plainly rather than quietly left out. A screen about money that
          silently omits profit invites her to read "sold" as "earned". */}
      <p className="ov-caveat">
        Sold counts orders placed, paid or not. Net cash movement is recorded receipts minus recorded expenses,
        not profit or your bank balance. Balance ageing uses the promised order date; separate payment terms are not recorded yet.
      </p>
    </AdminShell>
  );
}
