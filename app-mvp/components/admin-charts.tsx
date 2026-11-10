'use client';

import { useEffect, useRef, useState } from 'react';
import { money } from '@/data/catalogue';

/**
 * The back office's charts. Plain SVG, no library.
 *
 * WHY NO LIBRARY. Everything here is four shapes: columns, bars, one stacked
 * bar and a sparkline. A charting package would be the largest thing the admin
 * downloads, on a phone in Lagos, to draw rectangles. The rules below are what
 * a library would otherwise decide for us, written down once:
 *
 * - COLOURS WERE MEASURED, not picked. Sold is the shop's gold stepped up to
 *   #A8761A and Received is #2A6FA8; the pair passes the colour-blind
 *   separation and contrast checks against the admin's paper (#F7F5F1). The
 *   brand's own #9A7433 read as grey next to a second colour and failed.
 * - ONE AXIS, ALWAYS. Two measures of different size get two charts.
 * - STATUS COLOURS MEAN STATUS. Amber, orange and red appear only on money
 *   that is late, and always beside a label that says how late.
 * - EVERY CHART HAS A TABLE. Hover is a convenience, never the only way to read
 *   a value, and the table is what a screen reader gets.
 */

/**
 * One colour per kind of money, the same on every screen: gold is sales, blue
 * is money in, olive is money out. Olive was chosen by measurement: it passes
 * the colour-blind and contrast checks against blue on the admin's paper, and
 * stays clear of the amber, orange and red that mean "late".
 */
export const SERIES = { sold: '#A8761A', received: '#2A6FA8', spent: '#4B6B2A' };
const INK = { primary: '#1C1A17', secondary: '#6E675E', muted: '#928A7E', grid: '#E6E1D8', axis: '#C8C0B2' };

/** ₦527k, ₦1.2m. For axes and tight labels; `money` for anything read as a fact. */
export function compact(minor: number) {
  const naira = minor / 100;
  if (Math.abs(naira) >= 1_000_000) return `₦${(naira / 1_000_000).toFixed(naira >= 10_000_000 ? 0 : 1).replace(/\.0$/, '')}m`;
  if (Math.abs(naira) >= 1_000) return `₦${Math.round(naira / 1_000)}k`;
  return `₦${Math.round(naira)}`;
}

/** Tracks an element's width, so charts draw in real pixels and text never scales. */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Round, readable tick steps: 0, 50k, 100k, 150k rather than 0, 43,917, 87,834. */
function niceMax(value: number) {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 2.5, 5, 10].find((candidate) => candidate * power >= value) ?? 10;
  return step * power;
}

function ticks(max: number, count = 4) {
  return Array.from({ length: count + 1 }, (_, index) => (max / count) * index);
}

/** Rounded top, square base: a column grows from the baseline. */
function columnPath(x: number, y: number, width: number, height: number, radius = 4) {
  if (height <= 0) return '';
  const r = Math.min(radius, width / 2, height);
  return `M${x},${y + height} V${y + r} Q${x},${y} ${x + r},${y} H${x + width - r} Q${x + width},${y} ${x + width},${y + r} V${y + height} Z`;
}

/** Rounded right end, square at the left: a bar grows from the baseline. */
function barPath(x: number, y: number, width: number, height: number, radius = 4) {
  if (width <= 0) return '';
  const r = Math.min(radius, height / 2, width);
  return `M${x},${y} H${x + width - r} Q${x + width},${y} ${x + width},${y + r} V${y + height - r} Q${x + width},${y + height} ${x + width - r},${y + height} H${x} Z`;
}

function TableToggle({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <details className="ch-table">
      <summary>{label}</summary>
      {children}
    </details>
  );
}

/* ---- the sparkline, on a stat tile ------------------------------------- */

export function Sparkline({ values, color = SERIES.sold, label }: { values: number[]; color?: string; label: string }) {
  const width = 96;
  const height = 28;
  const max = Math.max(...values, 1);
  const step = values.length > 1 ? width / (values.length - 1) : width;
  const points = values.map((value, index) => [index * step, height - 3 - (value / max) * (height - 6)] as const);
  const last = points[points.length - 1];
  return (
    <svg className="ch-spark" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
      <polyline points={points.map(([x, y]) => `${x},${y}`).join(' ')} fill="none" stroke={INK.axis} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      {last ? <circle cx={last[0]} cy={last[1]} r={4} fill={color} stroke="#F7F5F1" strokeWidth={2} /> : null}
    </svg>
  );
}

/* ---- sold and received, week by week ---------------------------------- */

export type WeekPoint = { start: string; soldMinor: number; receivedMinor: number; orders: number };

const weekLabel = (start: string) =>
  new Date(`${start}T00:00:00Z`).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export function WeeklyColumns({ weeks }: { weeks: WeekPoint[] }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);

  const withData = weeks.filter((week) => week.soldMinor || week.receivedMinor).length;
  const height = 220;
  const pad = { top: 12, right: 8, bottom: 26, left: 44 };
  const plotW = Math.max(0, width - pad.left - pad.right);
  const plotH = height - pad.top - pad.bottom;
  const max = niceMax(Math.max(...weeks.map((week) => Math.max(week.soldMinor, week.receivedMinor)), 0));
  const band = weeks.length ? plotW / weeks.length : 0;
  const bar = Math.min(12, Math.max(3, (band - 8) / 2));
  const y = (value: number) => pad.top + plotH - (value / max) * plotH;
  const labelEvery = band < 34 ? 3 : band < 52 ? 2 : 1;

  return (
    <div className="ch">
      <div className="ch-legend" aria-hidden="true">
        <span><i style={{ background: SERIES.sold }} /> Sold</span>
        <span><i style={{ background: SERIES.received }} /> Received</span>
      </div>

      <div className="ch-plot" ref={ref} onMouseLeave={() => setActive(null)}>
        {width > 0 ? (
          <svg width={width} height={height} role="img" aria-label="Sold and received per week, last twelve weeks. The table below has every value.">
            {ticks(max).map((tick) => (
              <g key={tick}>
                <line x1={pad.left} x2={width - pad.right} y1={y(tick)} y2={y(tick)} stroke={tick === 0 ? INK.axis : INK.grid} strokeWidth={1} />
                <text x={pad.left - 8} y={y(tick)} dy="0.32em" textAnchor="end" className="ch-tick">{compact(tick)}</text>
              </g>
            ))}
            {weeks.map((week, index) => {
              const left = pad.left + index * band + (band - bar * 2 - 2) / 2;
              const soldH = y(0) - y(week.soldMinor);
              const receivedH = y(0) - y(week.receivedMinor);
              return (
                <g
                  key={week.start}
                  tabIndex={0}
                  onMouseEnter={() => setActive(index)}
                  onFocus={() => setActive(index)}
                  onBlur={() => setActive(null)}
                  className="ch-hit"
                >
                  <rect x={pad.left + index * band} y={pad.top} width={band} height={plotH} fill={active === index ? 'rgba(28,26,23,.05)' : 'transparent'} />
                  <path d={columnPath(left, y(week.soldMinor), bar, soldH)} fill={SERIES.sold} />
                  <path d={columnPath(left + bar + 2, y(week.receivedMinor), bar, receivedH)} fill={SERIES.received} />
                  {index % labelEvery === 0 || index === weeks.length - 1 ? (
                    <text x={pad.left + index * band + band / 2} y={height - 8} textAnchor="middle" className="ch-tick">
                      {index === weeks.length - 1 ? 'This wk' : weekLabel(week.start)}
                    </text>
                  ) : null}
                </g>
              );
            })}
          </svg>
        ) : null}

        {active !== null && weeks[active] ? (
          <div
            className="ch-tip"
            style={{ left: Math.min(Math.max(pad.left + active * band + band / 2, 90), width - 90) }}
            role="status"
          >
            <b>Week of {weekLabel(weeks[active].start)}</b>
            <span><i style={{ background: SERIES.sold }} /> Sold {money(weeks[active].soldMinor)} · {weeks[active].orders} order{weeks[active].orders === 1 ? '' : 's'}</span>
            <span><i style={{ background: SERIES.received }} /> Received {money(weeks[active].receivedMinor)}</span>
          </div>
        ) : null}
      </div>

      {withData < 2 ? (
        <p className="ch-empty">
          {withData === 0 ? 'No sales in the last twelve weeks yet.' : 'Only one week of sales so far.'} The trend fills in as orders arrive.
        </p>
      ) : null}

      <TableToggle label="Show as a table">
        <table>
          <thead><tr><th>Week of</th><th>Sold</th><th>Orders</th><th>Received</th></tr></thead>
          <tbody>
            {weeks.map((week) => (
              <tr key={week.start}>
                <td>{weekLabel(week.start)}</td><td>{money(week.soldMinor)}</td><td>{week.orders}</td><td>{money(week.receivedMinor)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableToggle>
    </div>
  );
}

/* ---- one series, compared: horizontal bars ----------------------------- */

export type BarRow = { key: string; label: string; valueMinor: number; note?: string };

export function HBars({ rows, empty, color = SERIES.sold }: { rows: BarRow[]; empty: string; color?: string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  if (!rows.length) return <p className="ch-empty">{empty}</p>;

  const labelW = Math.min(118, Math.max(84, width * 0.3));
  const valueW = 64;
  const plotW = Math.max(0, width - labelW - valueW);
  const max = Math.max(...rows.map((row) => row.valueMinor), 1);
  const rowH = 38;
  const barH = 14;

  return (
    <div className="ch">
      <div className="ch-plot" ref={ref}>
        {width > 0 ? (
          <svg width={width} height={rows.length * rowH} role="img" aria-label="The table below has every value.">
            {rows.map((row, index) => {
              const top = index * rowH;
              const length = (row.valueMinor / max) * plotW;
              return (
                <g key={row.key}>
                  <title>{`${row.label}: ${money(row.valueMinor)}${row.note ? `, ${row.note}` : ''}`}</title>
                  <text x={0} y={top + rowH / 2 - 6} dy="0.32em" className="ch-label">{row.label}</text>
                  {row.note ? <text x={0} y={top + rowH / 2 + 8} dy="0.32em" className="ch-tick">{row.note}</text> : null}
                  <rect x={labelW} y={top + (rowH - barH) / 2} width={plotW} height={barH} rx={4} fill="#EFEBE3" />
                  <path d={barPath(labelW, top + (rowH - barH) / 2, Math.max(length, 2), barH)} fill={color} />
                  <text x={width} y={top + rowH / 2} dy="0.32em" textAnchor="end" className="ch-value">{compact(row.valueMinor)}</text>
                </g>
              );
            })}
          </svg>
        ) : null}
      </div>
      <TableToggle label="Show as a table">
        <table>
          <tbody>
            {rows.map((row) => <tr key={row.key}><td>{row.label}</td><td>{row.note}</td><td>{money(row.valueMinor)}</td></tr>)}
          </tbody>
        </table>
      </TableToggle>
    </div>
  );
}

/* ---- money owed, by how late ------------------------------------------- */

export type AgeSegment = { key: string; label: string; minor: number; color: string };

/**
 * One stacked bar, because the question is part to whole: of what is owed,
 * how much is a phone call. The segments are ordered, so their colours are
 * too: calm grey for not yet due, then amber, orange, red as it ages.
 */
export function AgeBar({ segments, totalMinor }: { segments: AgeSegment[]; totalMinor: number }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  if (totalMinor <= 0) return <p className="ch-empty">Nobody owes you anything. Every order is paid.</p>;

  const shown = segments.filter((segment) => segment.minor > 0);
  const gap = 2;
  const usable = Math.max(0, width - gap * (shown.length - 1));
  let cursor = 0;

  return (
    <div className="ch">
      <div className="ch-plot" ref={ref}>
        {width > 0 ? (
          <svg width={width} height={22} role="img" aria-label="Money owed by how late it is. The list below has every value.">
            {shown.map((segment, index) => {
              const w = Math.max(3, (segment.minor / totalMinor) * usable);
              const x = cursor;
              cursor += w + gap;
              const first = index === 0;
              const last = index === shown.length - 1;
              const r = 4;
              const d = `M${x + (first ? r : 0)},0 H${x + w - (last ? r : 0)} ${last ? `Q${x + w},0 ${x + w},${r} V${22 - r} Q${x + w},22 ${x + w - r},22` : `V22`} H${x + (first ? r : 0)} ${first ? `Q${x},22 ${x},${22 - r} V${r} Q${x},0 ${x + r},0` : `V0`} Z`;
              return (
                <path key={segment.key} d={d} fill={segment.color}>
                  <title>{`${segment.label}: ${money(segment.minor)}`}</title>
                </path>
              );
            })}
          </svg>
        ) : null}
      </div>
      <ul className="ch-keys">
        {segments.map((segment) => (
          <li key={segment.key} className={segment.minor > 0 ? '' : 'is-zero'}>
            <i style={{ background: segment.color }} />
            <span>{segment.label}</span>
            <b>{money(segment.minor)}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---- money in and out, month by month ---------------------------------- */

export type MonthPoint = { start: string; receivedMinor: number; spentMinor: number; soldMinor: number };

const monthLabel = (start: string, long = false) =>
  new Date(`${start}T00:00:00Z`).toLocaleDateString('en-NG', { month: long ? 'long' : 'short', year: long ? 'numeric' : undefined, timeZone: 'UTC' });

/**
 * Paired columns, in and out, one pair per month. What she kept is the gap
 * between them, so it lives in the tooltip and the table rather than as a
 * third mark: a third series on the same axis would make the chart read as
 * three things competing when it is really one comparison.
 */
export function MonthlyInOut({ months, highlight }: { months: MonthPoint[]; highlight?: string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);

  const height = 220;
  const pad = { top: 14, right: 8, bottom: 26, left: 44 };
  const plotW = Math.max(0, width - pad.left - pad.right);
  const plotH = height - pad.top - pad.bottom;
  const max = niceMax(Math.max(...months.map((m) => Math.max(m.receivedMinor, m.spentMinor)), 0));
  const band = months.length ? plotW / months.length : 0;
  const bar = Math.min(24, Math.max(6, (band - 14) / 2));
  const y = (value: number) => pad.top + plotH - (value / max) * plotH;
  const empty = months.every((m) => !m.receivedMinor && !m.spentMinor);

  return (
    <div className="ch">
      <div className="ch-legend" aria-hidden="true">
        <span><i style={{ background: SERIES.received }} /> Money in</span>
        <span><i style={{ background: SERIES.spent }} /> Money out</span>
      </div>
      <div className="ch-plot" ref={ref} onMouseLeave={() => setActive(null)}>
        {width > 0 ? (
          <svg width={width} height={height} role="img" aria-label="Money in and money out per month, last six months. The table below has every value.">
            {ticks(max).map((tick) => (
              <g key={tick}>
                <line x1={pad.left} x2={width - pad.right} y1={y(tick)} y2={y(tick)} stroke={tick === 0 ? INK.axis : INK.grid} strokeWidth={1} />
                <text x={pad.left - 8} y={y(tick)} dy="0.32em" textAnchor="end" className="ch-tick">{compact(tick)}</text>
              </g>
            ))}
            {months.map((month, index) => {
              const left = pad.left + index * band + (band - bar * 2 - 2) / 2;
              const isHighlight = month.start === highlight;
              return (
                <g key={month.start} tabIndex={0} className="ch-hit"
                  onMouseEnter={() => setActive(index)} onFocus={() => setActive(index)} onBlur={() => setActive(null)}>
                  <rect x={pad.left + index * band} y={pad.top} width={band} height={plotH}
                    fill={active === index ? 'rgba(28,26,23,.05)' : isHighlight ? 'rgba(168,118,26,.07)' : 'transparent'} />
                  <path d={columnPath(left, y(month.receivedMinor), bar, y(0) - y(month.receivedMinor))} fill={SERIES.received} />
                  <path d={columnPath(left + bar + 2, y(month.spentMinor), bar, y(0) - y(month.spentMinor))} fill={SERIES.spent} />
                  <text x={pad.left + index * band + band / 2} y={height - 8} textAnchor="middle"
                    className={isHighlight ? 'ch-tick is-strong' : 'ch-tick'}>{monthLabel(month.start)}</text>
                </g>
              );
            })}
          </svg>
        ) : null}
        {active !== null && months[active] ? (() => {
          const month = months[active];
          const kept = month.receivedMinor - month.spentMinor;
          return (
            <div className="ch-tip" style={{ left: Math.min(Math.max(pad.left + active * band + band / 2, 90), width - 90) }} role="status">
              <b>{monthLabel(month.start, true)}</b>
              <span><i style={{ background: SERIES.received }} /> In {money(month.receivedMinor)}</span>
              <span><i style={{ background: SERIES.spent }} /> Out {money(month.spentMinor)}</span>
              <span>{kept < 0 ? 'Short by' : 'Kept'} {money(Math.abs(kept))}</span>
            </div>
          );
        })() : null}
      </div>
      {empty ? <p className="ch-empty">Nothing recorded yet. The months fill in as payments and expenses are recorded.</p> : null}
      <TableToggle label="Show as a table">
        <table>
          <thead><tr><th>Month</th><th>In</th><th>Out</th><th>Kept</th></tr></thead>
          <tbody>
            {months.map((month) => (
              <tr key={month.start}>
                <td>{monthLabel(month.start, true)}</td><td>{money(month.receivedMinor)}</td>
                <td>{money(month.spentMinor)}</td><td>{money(month.receivedMinor - month.spentMinor)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableToggle>
    </div>
  );
}

/* ---- from sales to profit: a waterfall --------------------------------- */

export type Step = { key: string; label: string; minor: number; kind: 'start' | 'less' | 'subtotal' | 'total' };

/**
 * How sales become profit, one step at a time. The first bar is sales (gold),
 * each cost hangs down from where the last step ended (olive, money out), and
 * the subtotal and the result stand on the baseline in ink. Five bars, so
 * every one carries its value: the labels are the point of this chart.
 */
export function ProfitWaterfall({ steps }: { steps: Step[] }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  if (!steps.length || steps[0].minor === 0) return <p className="ch-empty">No sales in this period yet, so there is nothing to break down.</p>;

  const height = 236;
  const pad = { top: 24, right: 6, bottom: 42, left: 6 };
  const plotW = Math.max(0, width - pad.left - pad.right);
  const plotH = height - pad.top - pad.bottom;

  // Running level after each step, so a cost hangs from where the last ended.
  let level = 0;
  const bars = steps.map((step) => {
    if (step.kind === 'less') {
      const from = level;
      level -= step.minor;
      return { ...step, top: Math.max(from, level), bottom: Math.min(from, level), end: level };
    }
    level = step.minor;
    return { ...step, top: Math.max(step.minor, 0), bottom: Math.min(step.minor, 0), end: step.minor };
  });
  const maxV = Math.max(...bars.map((b) => b.top), 1);
  const minV = Math.min(...bars.map((b) => b.bottom), 0);
  const range = maxV - minV || 1;
  const y = (value: number) => pad.top + ((maxV - value) / range) * plotH;
  const band = plotW / steps.length;
  const barW = Math.min(56, band * 0.6);
  const fill = (kind: Step['kind']) => (kind === 'start' ? SERIES.sold : kind === 'less' ? SERIES.spent : INK.primary);

  return (
    <div className="ch">
      <div className="ch-plot" ref={ref}>
        {width > 0 ? (
          <svg width={width} height={height} role="img" aria-label="How sales become profit. The table below has every value.">
            <line x1={pad.left} x2={width - pad.right} y1={y(0)} y2={y(0)} stroke={INK.axis} strokeWidth={1} />
            {bars.map((bar, index) => {
              const x = pad.left + index * band + (band - barW) / 2;
              const top = y(bar.top);
              const h = Math.max(2, y(bar.bottom) - y(bar.top));
              const words = bar.label.split(' ');
              const half = Math.ceil(words.length / 2);
              return (
                <g key={bar.key}>
                  <title>{`${bar.label}: ${bar.kind === 'less' ? '−' : ''}${money(bar.minor)}`}</title>
                  <rect x={x} y={top} width={barW} height={h} rx={4} fill={fill(bar.kind)} />
                  {index < bars.length - 1 ? (
                    <line x1={x + barW} x2={x + band} y1={y(bar.end)} y2={y(bar.end)} stroke={INK.axis} strokeWidth={1} />
                  ) : null}
                  <text x={x + barW / 2} y={top - 7} textAnchor="middle" className="ch-value">
                    {bar.kind === 'less' ? '−' : ''}{compact(bar.minor)}
                  </text>
                  <text x={pad.left + index * band + band / 2} y={height - 24} textAnchor="middle" className="ch-tick">{words.slice(0, half).join(' ')}</text>
                  <text x={pad.left + index * band + band / 2} y={height - 10} textAnchor="middle" className="ch-tick">{words.slice(half).join(' ')}</text>
                </g>
              );
            })}
          </svg>
        ) : null}
      </div>
      <TableToggle label="Show as a table">
        <table>
          <tbody>
            {steps.map((step) => <tr key={step.key}><td>{step.label}</td><td>{step.kind === 'less' ? '−' : ''}{money(step.minor)}</td></tr>)}
          </tbody>
        </table>
      </TableToggle>
    </div>
  );
}
