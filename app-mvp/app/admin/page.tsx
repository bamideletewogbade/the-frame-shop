'use client';

import { useEffect, useRef, useState } from 'react';
import { RefreshCw, Sparkles } from '@/lib/icons';
import { AdminShell } from '@/components/admin-shell';
import { AI_ENABLED } from '@/lib/features';
import { AgeBar, HBars, WeeklyColumns, type WeekPoint } from '@/components/admin-charts';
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
/** Two short lines rather than one crowded one: the change, then the detail. */
function Delta({ now, before, label }: { now: number; before: number; label: string }) {
  const change = before ? Math.round(((now - before) / before) * 100) : null;
  return (
    <>
      {change !== null ? (
        <small><b className={change >= 0 ? 'up' : 'down'}>{change >= 0 ? '▲' : '▼'} {Math.abs(change)}%</b> vs last month</small>
      ) : null}
      <small>{label}</small>
    </>
  );
}

export default function AdminOverview() {
  const [data, setData] = useState<Overview | null>(null);
  const [failed, setFailed] = useState('');
  const [reviewCount, setReviewCount] = useState<number | null>(null);
  const [reviewsLoading, setReviewsLoading] = useState(true);
  const [note, setNote] = useState<string | null>(null);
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

  useEffect(() => {
    const controller = new AbortController();
    let disposed = false;
    const timeout = window.setTimeout(() => controller.abort(), 20_000);
    setReviewsLoading(true);
    setReviewCount(null);
    fetch('/api/admin/reviews', { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error('Reviews unavailable');
        const body = await response.json() as { reviews: Array<{ status: string }> };
        if (!Array.isArray(body.reviews)) throw new Error('Reviews unavailable');
        if (!disposed) setReviewCount(body.reviews.filter((review) => review.status === 'pending').length);
      })
      .catch(() => { if (!disposed) setReviewCount(null); })
      .finally(() => { window.clearTimeout(timeout); if (!disposed) setReviewsLoading(false); });
    return () => { disposed = true; window.clearTimeout(timeout); controller.abort(); };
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
      if (noteRequest.current === controller) setNote(result.note || 'The AI brief is unavailable. Your shop figures are still ready to use.');
    } catch {
      if (noteRequest.current === controller && !controller.signal.aborted) setNote('The AI brief is unavailable. Please try again later.');
      if (noteRequest.current === controller && controller.signal.aborted) setNote('The AI brief was interrupted. You can try again.');
    } finally {
      window.clearTimeout(timeout);
      if (noteRequest.current === controller) setNoteLoading(false);
    }
  }

  if (failed && !data) return <AdminShell current="/admin" title="Today"><p className="ad-fail" role="alert">{failed}</p><button className="ad-btn" onClick={() => setRefresh((value) => value + 1)}>Try again</button> <a className="ad-btn" href="/admin/login">Sign in</a></AdminShell>;
  if (!data) {
    return (
      <AdminShell current="/admin" title="Today" lead="What needs you, and how the month is going.">
        <p role="status">Loading your shop overview…</p>
        <div className="ov-tiles is-loading" aria-busy="true" aria-label="Loading overview">{[0, 1, 2, 3].map((i) => <div className="ov-tile" key={i} />)}</div>
      </AdminShell>
    );
  }

  const counts = { late: data.late.length, waiting: data.waiting.length, due: data.dueSoon.length };
  return (
    <AdminShell current="/admin" title="Today" lead="What needs you, and how the month is going.">

      <div className="ov-toolbar">
        <div><strong>{data.month.label}</strong><span role="status">{refreshing ? 'Refreshing…' : `Updated ${updated} · Lagos time`}</span></div>
        <div className="ov-actions">
          <button type="button" className="ad-btn" disabled={refreshing} onClick={() => setRefresh((value) => value + 1)}><RefreshCw size={14} aria-hidden="true" className={refreshing ? 'spin' : undefined} />Refresh</button>
        </div>
      </div>
      {failed ? <p className="ad-fail" role="alert">{failed} Showing the last loaded figures. <a href="/admin/login">Sign in</a></p> : null}

      <div className="ov-command-center">
      <section className="ov-action-panel" aria-labelledby="daily-actions">
      <div className="ov-section-heading">
        <div><h2 id="daily-actions">Your next moves</h2><p>A quick check before you get into the day.</p></div>
      </div>
      <section className="ov-workday" aria-label="Your next actions">
        <a href="/admin/orders" className={`ov-workday-item ${counts.late ? 'is-late' : ''}`}>
          <span>Orders due<small>{counts.late} overdue · {counts.due} due in the next 3 days</small><em>Open orders</em></span>
          <strong>{counts.late + counts.due}</strong>
        </a>
        <a href="/admin/enquiries" className="ov-workday-item">
          <span>Customer enquiries<small>{counts.waiting ? 'New enquiries waiting for a reply' : 'No new enquiries waiting'}</small><em>Open enquiries</em></span>
          <strong>{counts.waiting}</strong>
        </a>
        <a href="/admin/reviews" className="ov-workday-item is-reviews">
          <span>Reviews to approve<small>{reviewsLoading ? 'Checking new reviews…' : reviewCount === null ? 'Count unavailable · open Reviews to check' : reviewCount ? 'Read before publishing on the website' : 'All caught up · ask customers for a review'} </small><em>Open reviews</em></span>
          <strong aria-label={reviewsLoading ? 'Loading' : reviewCount === null ? 'Unavailable' : undefined}>{reviewsLoading ? '…' : reviewCount ?? '—'}</strong>
        </a>
      </section>

      </section>
      <section className="ov-money-panel" aria-labelledby="month-summary">
      <div className="ov-section-heading ov-month-heading">
        <div><h2 id="month-summary">The money picture</h2><p>{data.month.label}</p></div>
        <a href="/admin/financials" className="ad-btn">View financials</a>
      </div>
      {/* 1. Is money coming in? */}
      <div className="ov-tiles ov-money-grid">
        <a className="ov-tile" href="/admin/financials">
          <span className="ov-label">Sold this month</span>
          <strong>{money(data.sales.current.totalMinor)}</strong>
          <Delta now={data.sales.current.totalMinor} before={data.sales.previous.totalMinor}
            label={`${data.sales.current.orders} order${data.sales.current.orders === 1 ? '' : 's'} · avg ${money(data.sales.current.averageMinor)}`} />
        </a>

        <a className="ov-tile" href="/admin/financials">
          <span className="ov-label">Received</span>
          <strong>{money(data.received.current.totalMinor)}</strong>
          <small>Paid to you this month</small>
        </a>

        {/* Aged on purpose: ninety thousand owed this week is trading, the
            same amount at sixty days is a collection problem. */}
        <a className={data.owed.oldestDays > 14 ? 'ov-tile is-warn' : 'ov-tile'} href="/admin/financials">
          <span className="ov-label">Owed to you</span>
          <strong>{money(data.owed.totalMinor)}</strong>
          <small>
            {data.owed.orders} order{data.owed.orders === 1 ? '' : 's'}
            {data.owed.oldestDays > 0 ? `, oldest ${data.owed.oldestDays} days` : ''}
          </small>
        </a>

        <a className="ov-tile" href="/admin/financials">
          <span className="ov-label">Cash left this month</span>
          <strong className={data.kept.current < 0 ? 'loss' : undefined}>{money(data.kept.current)}</strong>
          <small>Money in minus money out</small>
        </a>
      </div>

      </section>
      </div>

      {AI_ENABLED ? <section className="ov-brief" aria-label="AI daily brief">
        <div><Sparkles size={18} /><div><strong>Daily brief <span>AI</span></strong><p>A short reading of your latest shop records. Check it against the figures before acting.</p></div></div>
        <button type="button" className="ad-btn" disabled={noteLoading || refreshing || !!failed} onClick={readBrief}>{noteLoading ? 'Preparing brief…' : note ? 'Regenerate brief' : 'Generate brief'}</button>
        <div className="ov-brief-result" role="status">{noteLoading ? 'Reading your latest figures…' : note}</div>
      </section> : null}

      {/* 3. Which way is it going? */}
      <div className="ov-trends">
        <section className="ad-panel ov-chart is-wide">
          <header><div><h2>How the shop is doing</h2><p className="ov-chart-caption">Orders placed and payments received, week by week.</p></div><small>Last 12 weeks</small></header>
          <WeeklyColumns weeks={data.weeks} />
        </section>

        <details className="ov-breakdowns">
          <summary><span>Look a little closer<small>Outstanding payments &amp; this month’s best sellers</small></span><span className="ov-detail-toggle" aria-hidden="true">+</span></summary>
          <div className="ov-breakdown-grid">
        <section className="ad-panel ov-chart">
          <header>
            <h2>Owed to you, by how late</h2>
            <a className="ad-btn" href="/admin/financials">Financials</a>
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
        </details>
      </div>

      {/* Said plainly rather than quietly left out. A screen about money that
          silently omits profit invites her to read "sold" as "earned". */}
      <p className="ov-caveat">
        Sold counts every order placed, paid or not. Cash left is money received minus spending, not profit: <a href="/admin/financials">see Financials for profit</a>.
      </p>
    </AdminShell>
  );
}
