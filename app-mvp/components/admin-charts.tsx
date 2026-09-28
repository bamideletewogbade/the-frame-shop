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

export const SERIES = { sold: '#A8761A', received: '#2A6FA8' };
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

export function HBars({ rows, empty }: { rows: BarRow[]; empty: string }) {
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
                  <path d={barPath(labelW, top + (rowH - barH) / 2, Math.max(length, 2), barH)} fill={SERIES.sold} />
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
