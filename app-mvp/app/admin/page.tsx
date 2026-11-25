'use client';

import { useEffect, useState } from 'react';
import { Boxes, Clock, RefreshCw, ShoppingBag, Star, Truck } from '@/lib/icons';
import { AdminShell } from '@/components/admin-shell';
import { money } from '@/data/catalogue';

/**
 * Today, from the Google Stitch design (2026-11, docs/The-Frame-Shop-Admin-Design-Brief.pdf).
 *
 *   1. A full-width greeting header, followed by three separate summary cards:
 *      sold with its trend, money in, and left after spending.
 *   2. Needs you: four stable cards for orders, deliveries, products and reviews.
 *      Order attention is deduplicated, while the status breakdown stays visible.
 *   3. How the month is going: separate cards, one question each. Hover (or
 *      tap, on a phone) any bar to read its figures.
 *
 * Layout follows the space beside the sidebar (container queries on
 * .ad-main), not the window, so it fits whether the sidebar is open or not.
 * Every animation is switched off for people who ask for reduced motion.
 */

type WeekPoint = { start: string; soldMinor: number; receivedMinor: number; orders: number };
type Overview = {
  month: { label: string };
  sales: { current: { orders: number; totalMinor: number }; previous: { totalMinor: number } };
  received: { current: { totalMinor: number } };
  kept: { current: number };
  owed: { totalMinor: number; orders: number; oldestDays: number };
  ageing: { totalMinor: number; notYetDueMinor: number; upToAWeekMinor: number; upToAMonthMinor: number; overAMonthMinor: number };
  weeks: WeekPoint[];
  late: Array<{ id: string }>;
  dueSoon: Array<{ id: string }>;
  waiting: unknown[];
  newOrders?: Array<{ id: string }>;
  handover: { ready: number; out: number };
  reviewsWaiting: number;
  productsNeedingAttention?: number | null;
  topProducts: Array<{ slug: string; name: string; qty: number; revenueMinor: number }>;
  channels: Array<{ channel: string; orders: number; revenueMinor: number }>;
  error?: string;
};

const CHANNEL_LABEL: Record<string, string> = {
  whatsapp: 'WhatsApp', instagram: 'Instagram', shop: 'Website', website: 'Website', walk_in: 'In person',
};

/** ₦88k, ₦1.2m: for the tight spots on a phone. */
function compact(minor: number) {
  const naira = minor / 100;
  if (Math.abs(naira) >= 1_000_000) return `₦${(naira / 1_000_000).toFixed(1).replace(/\.0$/, '')}m`;
  if (Math.abs(naira) >= 1_000) return `₦${Math.round(naira / 1_000)}k`;
  return `₦${Math.round(naira)}`;
}

const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);
const weekLabel = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

function lagosNow() {
  const now = new Date();
  const hour = Number(now.toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Africa/Lagos' }));
  return {
    greeting: hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening',
    date: now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Lagos' }),
  };
}

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Counts a figure up from zero once, so the card settles in rather than snapping. */
function useCountUp(target: number, ms = 800) {
  const [value, setValue] = useState(target);
  useEffect(() => {
    if (prefersReducedMotion() || target === 0) { setValue(target); return; }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / ms);
      setValue(Math.round(target * (1 - (1 - progress) ** 3)));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, ms]);
  return value;
}

/** The little brass trend line beside "Sold this month", drawn in on load. */
function Trend({ values }: { values: number[] }) {
  const w = 112;
  const h = 44;
  if (values.length < 2) return null;
  const max = Math.max(...values, 1);
  const points = values.map((value, index) => [2 + (index / (values.length - 1)) * (w - 4), h - 6 - (value / max) * (h - 12)]);
  const [lx, ly] = points[points.length - 1];
  return (
    <svg className="tw-trend" width={128} height={56} viewBox={`0 0 ${w} ${h}`} fill="none" role="img" aria-label="Sold per week, last twelve weeks">
      <polyline className="tw-trend-line" pathLength={1} points={points.map((p) => p.join(',')).join(' ')} stroke="#C9A961" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      <circle className="tw-trend-dot" cx={lx} cy={ly} r="3" fill="#C9A961" />
    </svg>
  );
}

function SummaryCards({ data }: { data: Overview }) {
  const now = data.sales.current;
  const before = data.sales.previous;
  const change = before.totalMinor ? Math.round(((now.totalMinor - before.totalMinor) / before.totalMinor) * 100) : null;
  const sold = useCountUp(now.totalMinor);
  const received = useCountUp(data.received.current.totalMinor);
  const kept = useCountUp(data.kept.current);
  return (
    <section className="tw-figures" aria-label="This month at a glance">
      <div className="tw-fig is-main">
        <div>
          <span>Sold this month</span>
          <strong aria-label={money(now.totalMinor)}>{money(sold)}</strong>
          <small>
            {now.orders} order{now.orders === 1 ? '' : 's'}
            {change !== null ? ` · ${change >= 0 ? '▲' : '▼'} ${Math.abs(change)}% on last month` : ''}
          </small>
        </div>
        <Trend values={data.weeks.map((week) => week.soldMinor)} />
      </div>
      <div className="tw-fig is-in">
        <span>Money in</span>
        <strong aria-label={money(data.received.current.totalMinor)}>{money(received)}</strong>
        <small>Paid to you</small>
      </div>
      <div className="tw-fig is-left">
        <span>Left after spending</span>
        <strong className={data.kept.current < 0 ? 'loss' : undefined} aria-label={money(data.kept.current)}>{money(kept)}</strong>
        <small>Money in minus money out</small>
      </div>
    </section>
  );
}

/** Where a tooltip sits along a bar, kept inside the card at both ends. */
const tipSide = (fraction: number) => (fraction < 0.18 ? ' is-start' : fraction > 0.82 ? ' is-end' : '');

/** Week by week: a gold and a blue column per week. Hover, focus or tap a week to read it. */
function WeekChart({ weeks }: { weeks: WeekPoint[] }) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(...weeks.map((week) => Math.max(week.soldMinor, week.receivedMinor)), 1);
  const month = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
  const months = [...new Set(weeks.map((week) => month(week.start)))];
  const shown = active === null ? null : weeks[active];
  // The tooltip sits inside the plot, beside the week rather than over it:
  // to the right of weeks in the first half, to the left of the rest.
  const onRight = active !== null && active < weeks.length / 2;
  const tipLeft = active === null ? 0 : ((onRight ? active + 1 : active) / weeks.length) * 100;
  return (
    <div className="tw-chart" onMouseLeave={() => setActive(null)}>
      <div className="tw-bars">
        {weeks.map((week, index) => (
          <button
            type="button"
            key={week.start}
            className={`tw-week${active === index ? ' is-active' : ''}${active !== null && active !== index ? ' is-dim' : ''}`}
            style={{ ['--i' as string]: index }}
            aria-label={`Week of ${weekLabel(week.start)}: sold ${money(week.soldMinor)}, ${week.orders} order${week.orders === 1 ? '' : 's'}, money in ${money(week.receivedMinor)}`}
            onMouseEnter={() => setActive(index)}
            onFocus={() => setActive(index)}
            onBlur={() => setActive(null)}
            onClick={() => setActive((current) => (current === index ? null : index))}
          >
            <span className="tw-sales" style={{ height: `${(week.soldMinor / max) * 100}%` }} />
            <span className="tw-in" style={{ height: `${(week.receivedMinor / max) * 100}%` }} />
          </button>
        ))}
        {shown ? (
        <div className={`tw-tip is-plot${onRight ? ' is-right' : ' is-left'}`} style={{ left: `${tipLeft}%` }} aria-hidden="true">
          <b>Week of {weekLabel(shown.start)}</b>
          <span><i className="tw-sales" />Sold {money(shown.soldMinor)} · {shown.orders} order{shown.orders === 1 ? '' : 's'}</span>
          <span><i className="tw-in" />Money in {money(shown.receivedMinor)}</span>
        </div>
        ) : null}
      </div>
      <div className="tw-months" aria-hidden="true">{months.map((name) => <span key={name}>{name}</span>)}</div>
    </div>
  );
}

type Age = { key: string; label: string; short: string; minor: number; color: string };

/** Money owed, split by how late. Hover or tap a part of the bar, or a line of the key. */
function OwedCard({ ages, total }: { ages: Age[]; total: number }) {
  const [active, setActive] = useState<string | null>(null);
  const parts = ages.filter((age) => age.minor > 0);
  let before = 0;
  const placed = parts.map((age) => {
    const start = before;
    before += age.minor;
    return { ...age, centre: (start + age.minor / 2) / total };
  });
  const shown = placed.find((age) => age.key === active) ?? null;
  return (
    <div className="tw-owed-body" onMouseLeave={() => setActive(null)}>
      <div className="tw-age-wrap">
        <div className="tw-age-bar">
          {placed.map((age) => (
            <button type="button" key={age.key} style={{ flexGrow: age.minor, background: age.color }}
              className={active && active !== age.key ? 'is-dim' : undefined}
              aria-label={`${age.label}: ${money(age.minor)}, ${percent(age.minor, total)}% of what is owed`}
              onMouseEnter={() => setActive(age.key)} onFocus={() => setActive(age.key)} onBlur={() => setActive(null)}
              onClick={() => setActive((current) => (current === age.key ? null : age.key))} />
          ))}
        </div>
        {shown ? (
          <div className={`tw-tip is-below${tipSide(shown.centre)}`} style={{ left: `${shown.centre * 100}%` }} aria-hidden="true">
            <b>{shown.label}</b>
            <span>{money(shown.minor)} · {percent(shown.minor, total)}% of what is owed</span>
          </div>
        ) : null}
      </div>
      <ul className="tw-age-list">
        {ages.map((age) => (
          <li key={age.key}
            className={`${age.key === 'over' && age.minor > 0 ? 'is-over' : ''}${active === age.key ? ' is-active' : ''}${active && active !== age.key ? ' is-dim' : ''}`}
            onMouseEnter={() => age.minor > 0 && setActive(age.key)}>
            <span>
              <i style={{ background: age.color }} />
              <span className="tw-age-full">{age.label}</span>
              <span className="tw-age-short">{age.short} · {compact(age.minor)}</span>
            </span>
            <b>{money(age.minor)}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

type Tone = 'late' | 'new' | 'due' | 'ready' | 'review';
type Tile = { tone: Tone; icon: typeof Clock; label: string; value: number | string; href: string; action: string; detail: string; quiet: boolean };

export default function AdminToday() {
  const [data, setData] = useState<Overview | null>(null);
  const [failed, setFailed] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [refreshing, setRefreshing] = useState(true);
  const [updated, setUpdated] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    let disposed = false;
    let timedOut = false;
    // Aborts carry a reason, and leaving the page is not reported as a failure.
    const timeout = window.setTimeout(() => { timedOut = true; controller.abort('timeout'); }, 20_000);
    setRefreshing(true);
    setFailed('');
    fetch('/api/admin/overview?note=no', { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => {
        if (response.status === 401) throw new Error('Your session has expired. Sign in again to refresh.');
        const body = await response.json() as Overview;
        if (!response.ok || body.error) throw new Error(body.error || 'Today could not be loaded.');
        return body;
      })
      .then((body) => {
        if (disposed) return;
        setData(body);
        setUpdated(new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Lagos' }));
      })
      .catch((error: unknown) => {
        if (disposed) return;
        setFailed(timedOut ? 'That took too long to load. Please try again.' : error instanceof Error ? error.message : 'Today could not be loaded.');
      })
      .finally(() => { window.clearTimeout(timeout); if (!disposed) setRefreshing(false); });
    return () => { disposed = true; window.clearTimeout(timeout); controller.abort('left the page'); };
  }, [refresh]);

  const again = () => setRefresh((value) => value + 1);
  const { greeting, date } = lagosNow();

  if (failed && !data) {
    return (
      <AdminShell current="/admin" title="Today" hideTitle>
        <div className="tw-page">
          <p className="ad-fail" role="alert">{failed}</p>
          <div><button type="button" className="ad-btn" onClick={again}>Try again</button> <a className="ad-btn" href="/admin/login">Sign in</a></div>
        </div>
      </AdminShell>
    );
  }

  const hero = (
    <section className="tw-hero" aria-labelledby="tw-greeting" aria-busy={!data}>
      <header className="tw-hero-top">
        <div>
          <p className="tw-date">{date}</p>
          <h1 id="tw-greeting">{greeting}.</h1>
        </div>
        <div className="tw-updated">
          <span role="status">{refreshing ? 'Refreshing…' : updated ? `Updated ${updated}` : ''}</span>
          <button type="button" className="tw-refresh" onClick={again} disabled={refreshing} aria-label="Refresh figures">
            <RefreshCw size={20} aria-hidden="true" className={refreshing ? 'spin' : undefined} />
          </button>
        </div>
      </header>
      {!data ? <p className="tw-loading">Loading your day…</p> : null}
    </section>
  );

  if (!data) return <AdminShell current="/admin" title="Today" hideTitle><div className="tw-page">{hero}</div></AdminShell>;

  const fresh = data.newOrders ?? [];
  // A new order can also be late or due soon: count the order only once.
  const orderCount = new Set([...data.late, ...fresh, ...data.dueSoon].map((order) => order.id)).size;
  const orderDetail = [data.late.length ? `${data.late.length} late` : '', fresh.length ? `${fresh.length} new` : '',
    data.dueSoon.length ? `${data.dueSoon.length} due in 3 days` : ''].filter(Boolean).join(' · ');
  const deliveries = data.handover.ready + data.handover.out;
  const products = data.productsNeedingAttention;
  const tiles: Tile[] = [
    { tone: data.late.length ? 'late' : 'new', icon: ShoppingBag, label: 'Orders', value: orderCount,
      href: '/admin/orders', action: 'Open orders', detail: orderDetail || 'No orders need attention', quiet: orderCount === 0 },
    { tone: 'ready', icon: Truck, label: 'Deliveries', value: deliveries,
      href: '/admin/deliveries', action: 'Track deliveries',
      detail: deliveries ? `${data.handover.ready} ready · ${data.handover.out} out for delivery` : 'Nothing ready or on the way', quiet: deliveries === 0 },
    { tone: 'due', icon: Boxes, label: 'Products', value: products ?? '—',
      href: products ? '/admin/products?filter=attention' : '/admin/products', action: products ? 'Check products' : 'View products',
      detail: products == null ? 'Count unavailable · check products' : products ? 'Out of stock or missing a picture' : 'No stock or picture issues', quiet: products === 0 },
    { tone: 'review', icon: Star, label: 'Reviews', value: data.reviewsWaiting,
      href: '/admin/reviews', action: data.reviewsWaiting ? 'Review & approve' : 'View reviews',
      detail: data.reviewsWaiting ? 'Waiting for your approval' : 'No reviews waiting for approval', quiet: data.reviewsWaiting === 0 },
  ];

  // Owed by age, in Stitch's colours: green not due, bronze, amber, red.
  const a = data.ageing;
  const ages: Age[] = [
    { key: 'due', label: 'Not due yet', short: 'Not due yet', minor: a.notYetDueMinor, color: 'var(--ready)' },
    { key: 'week', label: 'Up to a week late', short: 'Up to 1 week', minor: a.upToAWeekMinor, color: 'var(--owed)' },
    { key: 'month', label: '1 to 4 weeks', short: '1–4 weeks', minor: a.upToAMonthMinor, color: 'var(--waiting)' },
    { key: 'over', label: 'Over a month', short: 'Over a month', minor: a.overAMonthMinor, color: 'var(--late)' },
  ];
  const top = data.topProducts.slice(0, 5);
  const topMax = Math.max(...top.map((item) => item.revenueMinor), 1);
  const soldTotal = data.topProducts.reduce((sum, item) => sum + item.revenueMinor, 0);
  const channelTotal = data.channels.reduce((sum, item) => sum + item.revenueMinor, 0);
  const channelMax = Math.max(...data.channels.map((item) => item.revenueMinor), 1);
  const monthName = data.month.label.split(' ')[0] || 'This month';

  return (
    <AdminShell current="/admin" title="Today" hideTitle>
      <div className="tw-page">
        {failed ? <p className="ad-fail" role="alert">{failed} These are the last figures that loaded.</p> : null}
        {hero}
        <SummaryCards data={data} />

        <section className="tw-section" aria-labelledby="tw-needs">
          <div className="tw-section-head"><h2 id="tw-needs">Needs you</h2><small>Across your shop</small></div>
          <div className="tw-tiles">
            {tiles.map((tile, index) => {
              const Icon = tile.icon;
              return (
                <a key={tile.label} href={tile.href} className={`tw-tile is-${tile.tone}${tile.quiet ? ' is-quiet' : ''}`} style={{ ['--i' as string]: index }}>
                  <span className="tw-tile-top"><span>{tile.label}</span><Icon size={18} aria-hidden="true" /></span>
                  <strong className="tw-tile-value">{tile.value}</strong>
                  <span className="tw-tile-detail">{tile.detail}</span>
                  <span className="tw-tile-action">{tile.action}</span>
                </a>
              );
            })}
          </div>
        </section>

        <section className="tw-section" aria-labelledby="tw-going">
          <div className="tw-section-head"><h2 id="tw-going">How {monthName} is going</h2><small>Hover or tap a bar for details</small></div>
          <div className="tw-cards">
            <article className="tw-card is-trend" style={{ ['--i' as string]: 0 }}>
              <div className="tw-card-top">
                <h3>Sold and money in</h3>
                <div className="tw-legend" aria-hidden="true"><span><i className="tw-sales" />Sold</span><span><i className="tw-in" />Money in</span></div>
              </div>
              <p className="tw-card-note">Last 12 weeks</p>
              <WeekChart weeks={data.weeks} />
            </article>

            <article className="tw-card is-owed" style={{ ['--i' as string]: 1 }}>
              <div className="tw-card-top"><h3>Owed to you, by how late</h3><span className="tw-owed-total">{money(a.totalMinor)}</span></div>
              {a.totalMinor > 0 ? <OwedCard ages={ages} total={a.totalMinor} /> : <p className="tw-empty">Nobody owes you anything.</p>}
            </article>

            <article className="tw-card is-sold" style={{ ['--i' as string]: 2 }}>
              <div className="tw-card-top"><h3>What sold</h3><a href="/admin/products">Products</a></div>
              {top.length ? (
                <ul className="tw-sold">
                  {top.map((item, index) => (
                    <li key={item.slug} tabIndex={0} style={{ ['--i' as string]: index }}
                      aria-label={`${item.name}: ${item.qty} sold, ${money(item.revenueMinor)}, ${percent(item.revenueMinor, soldTotal)}% of sales`}>
                      <div className="tw-sold-row">
                        <span>{item.name} ({item.qty})</span>
                        <b><em>{percent(item.revenueMinor, soldTotal)}% of sales</em>{money(item.revenueMinor)}</b>
                      </div>
                      <div className="tw-sold-bar" aria-hidden="true"><span style={{ width: `${Math.max(2, (item.revenueMinor / topMax) * 100)}%` }} /></div>
                    </li>
                  ))}
                </ul>
              ) : <p className="tw-empty">Nothing sold yet this month.</p>}
            </article>

            <article className="tw-card is-where" style={{ ['--i' as string]: 3 }}>
              <div className="tw-card-top"><h3>Where orders came from</h3><a href="/admin/orders">Orders</a></div>
              {data.channels.length ? (
                <ul className="tw-where">
                  {data.channels.map((item, index) => (
                    <li key={item.channel} tabIndex={0} style={{ ['--i' as string]: index }}
                      aria-label={`${CHANNEL_LABEL[item.channel] ?? item.channel}: ${item.orders} order${item.orders === 1 ? '' : 's'}, ${money(item.revenueMinor)}, ${percent(item.revenueMinor, channelTotal)}% of sales`}>
                      <div className="tw-where-row">
                        <span>{CHANNEL_LABEL[item.channel] ?? item.channel}</span>
                        <b>
                          <em>{percent(item.revenueMinor, channelTotal)}%</em>
                          <span className="tw-full">{item.orders} order{item.orders === 1 ? '' : 's'} · {money(item.revenueMinor)}</span>
                          <span className="tw-short">{item.orders} · {money(item.revenueMinor)}</span>
                        </b>
                      </div>
                      <div className="tw-where-bar" aria-hidden="true"><span style={{ width: `${Math.max(2, (item.revenueMinor / channelMax) * 100)}%` }} /></div>
                    </li>
                  ))}
                </ul>
              ) : <p className="tw-empty">No orders yet this month.</p>}
            </article>
          </div>
        </section>
      </div>
    </AdminShell>
  );
}
