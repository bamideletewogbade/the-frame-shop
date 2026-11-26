'use client';

/**
 * The shop's custom framing price list, as she would write it on paper:
 * one row per size, a price per finish, the canvas print price, and whether
 * a dispatch rider can carry it.
 *
 * Every number stays a string while she types, so "15,000" or a half-typed
 * "1" is never turned into something else under her fingers. The page turns
 * the draft into kobo when it saves.
 */

import { Fragment, useMemo, useState } from 'react';
import { Bike, ClipboardPaste, ListChecks, Plus, Trash2, Truck } from '@/lib/icons';
import { money } from '@/data/catalogue';
import { DEFAULT_DELIVERY_METHODS, parsePriceList, type CustomDeliveryMethod, type CustomFinish, type CustomSize, type SizeCarrier } from '@/data/custom-frame';

export type SizeDraft = {
  id: string;
  w: string;
  h: string;
  /** Naira as typed, per finish id. `all` holds the single price while one price covers every finish. */
  prices: Record<string, string>;
  canvas: string;
  carrier: SizeCarrier;
};

const ALL = 'all';
const nairaText = (minor: number) => (minor > 0 ? (minor / 100).toLocaleString('en-NG', { maximumFractionDigits: 2 }) : '');
/** Tidy a typed price when the field is left: "15000" and "15k" both read back as "15,000". */
const tidy = (typed: string) => (typed.trim() ? nairaText(typedNaira(typed)) || typed : '');
/** "15,000", "15000", "₦15k" all read as fifteen thousand naira. */
export const typedNaira = (typed: string) => {
  const clean = typed.replace(/[₦,\s]/g, '').toLowerCase();
  const thousands = clean.endsWith('k');
  const n = Number(thousands ? clean.slice(0, -1) : clean);
  return Number.isFinite(n) && n > 0 ? Math.round(n * (thousands ? 1000 : 1) * 100) : 0;
};
/** Size groups on the wall, by the longest side in inches. */
const BANDS = [
  { id: 'small', label: 'Small', note: 'Up to 16″', max: 16 },
  { id: 'medium', label: 'Medium', note: 'Up to 24″', max: 24 },
  { id: 'large', label: 'Large', note: 'Up to 36″', max: 36 },
  { id: 'statement', label: 'Statement', note: 'Over 36″', max: Infinity },
] as const;
const bandOf = (row: SizeDraft) => {
  const long = Math.max(Number(row.w) || 0, Number(row.h) || 0);
  return BANDS.find((band) => long <= band.max)!.id;
};
const newId = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

export function draftSizes(sizes: CustomSize[]): { rows: SizeDraft[]; samePrice: boolean } {
  const samePrice = sizes.length > 0 && sizes.every((size) => new Set(Object.values(size.framedMinor)).size <= 1);
  return {
    samePrice: sizes.length === 0 || samePrice,
    rows: sizes.map((size) => {
      const prices = Object.fromEntries(Object.entries(size.framedMinor).map(([id, minor]) => [id, nairaText(minor)]));
      return {
        id: size.id,
        w: String(size.width),
        h: String(size.height),
        prices: { ...prices, [ALL]: nairaText(Math.max(0, ...Object.values(size.framedMinor))) },
        canvas: nairaText(size.canvasMinor),
        carrier: size.carrier,
      };
    }),
  };
}

export function sizesFromDraft(rows: SizeDraft[], finishes: Array<Pick<CustomFinish, 'id'>>, samePrice: boolean): CustomSize[] {
  return rows.map((row) => {
    const a = Number(row.w);
    const b = Number(row.h);
    return {
      id: row.id,
      width: Math.min(a, b),
      height: Math.max(a, b),
      framedMinor: Object.fromEntries(finishes.map((finish) => [finish.id, typedNaira(samePrice ? row.prices[ALL] ?? '' : row.prices[finish.id] ?? '')])),
      canvasMinor: typedNaira(row.canvas),
      carrier: row.carrier,
    };
  });
}

/** What is wrong with the list, in her words, or '' when it can be saved. */
export function sizeProblem(rows: SizeDraft[], finishes: Array<Pick<CustomFinish, 'id'>>, samePrice: boolean) {
  if (!rows.length) return 'Add at least one size to the price list, or price by area instead.';
  const seen = new Set<string>();
  for (const size of sizesFromDraft(rows, finishes, samePrice)) {
    if (!(size.width >= 4 && size.height <= 200)) return 'Every size needs a width and a height in inches.';
    const key = `${size.width}x${size.height}`;
    if (seen.has(key)) return `${size.width} x ${size.height} is on the list twice.`;
    seen.add(key);
    if (!Object.values(size.framedMinor).some((minor) => minor > 0)) return `Give ${size.width} x ${size.height} a price.`;
  }
  return '';
}

export function SizeTable({
  rows, finishes, samePrice, methods = DEFAULT_DELIVERY_METHODS, onRows, onSamePrice, onLoadShopList,
}: {
  /** The shop's delivery methods; each size goes out by one of them. */
  methods?: CustomDeliveryMethod[];
  onLoadShopList: () => void;
  rows: SizeDraft[];
  finishes: Array<Pick<CustomFinish, 'id' | 'name'>>;
  samePrice: boolean;
  onRows: (rows: SizeDraft[]) => void;
  onSamePrice: (same: boolean) => void;
}) {
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const found = useMemo(() => parsePriceList(pasted), [pasted]);
  // The price on the card: the one price, or the cheapest colour when they differ.
  const priceOf = (row: SizeDraft) => {
    if (samePrice) return typedNaira(row.prices[ALL] ?? '');
    const priced = finishes.map((finish) => typedNaira(row.prices[finish.id] ?? '')).filter((p) => p > 0);
    return priced.length ? Math.min(...priced) : 0;
  };

  const columns = samePrice ? [{ id: ALL, name: 'Print & frame' }] : finishes.map((finish) => ({ id: finish.id, name: finish.name || 'Colour' }));
  const set = (id: string, patch: Partial<SizeDraft>) => onRows(rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  const setPrice = (id: string, finishId: string, value: string) =>
    onRows(rows.map((row) => (row.id === id ? { ...row, prices: { ...row.prices, [finishId]: value.replace(/[^\d.,k₦]/gi, '') } } : row)));
  // Bike for a size a rider can carry, van for a large one, else the first method she has.
  const defaultCarrier = (large: boolean) => methods.find((method) => method.id === (large ? 'van' : 'bike'))?.id ?? methods[0]?.id ?? '';
  const methodOf = (row: SizeDraft) => methods.find((method) => method.id === row.carrier);
  const sorted = (list: SizeDraft[]) => [...list].sort((a, b) => Number(a.w) * Number(a.h) - Number(b.w) * Number(b.h));

  function applyPaste(replace: boolean) {
    const keyOf = (w: number | string, h: number | string) => `${Math.min(Number(w), Number(h))}x${Math.max(Number(w), Number(h))}`;
    const kept = replace ? [] : rows;
    const byKey = new Map(kept.map((row) => [keyOf(row.w, row.h), row]));
    for (const line of found) {
      const key = keyOf(line.width, line.height);
      const framed = nairaText(line.prices[0] * 100);
      const prior = byKey.get(key);
      byKey.set(key, {
        id: prior?.id ?? newId(),
        w: String(line.width),
        h: String(line.height),
        // One price on the line covers every finish; she can split them afterwards.
        prices: { ...Object.fromEntries(finishes.map((finish) => [finish.id, framed])), [ALL]: framed },
        canvas: line.prices[1] ? nairaText(line.prices[1] * 100) : prior?.canvas ?? '',
        carrier: prior?.carrier ?? defaultCarrier(Math.max(line.width, line.height) >= 40),
      });
    }
    onRows(sorted([...byKey.values()]));
    if (replace || !rows.length) onSamePrice(true);
    setPasted(''); setPasting(false);
  }

  return (
    <>
      <div className="row sz-tools">
        <button type="button" className="ad-btn" aria-expanded={pasting} onClick={() => setPasting((open) => !open)}>
          <ClipboardPaste size={14} aria-hidden="true" /> Paste a price list
        </button>
        <button type="button" className="ad-btn" onClick={onLoadShopList}>
          <ListChecks size={14} aria-hidden="true" /> Load the shop price list
        </button>
      </div>

      {pasting ? (
        <div className="row sz-paste">
          <label>
            Paste the list from WhatsApp or a document, one size per line
            <textarea className="ad-input" value={pasted} autoFocus
              placeholder={'12x16 - 15,000\n16 x 20 = 25k, canvas 12k\n24 by 36  45000'}
              onChange={(e) => setPasted(e.target.value)} />
          </label>
          <small>A second price on a line is read as the canvas print price. Lines without a size are skipped.</small>
          {found.length ? (
            <ul className="sz-found" aria-live="polite">
              {found.map((line) => (
                <li key={line.line}>
                  <b>{line.width} × {line.height}"</b>
                  <span>{money(line.prices[0] * 100)}</span>
                  <span className="muted">{line.prices[1] ? `Canvas ${money(line.prices[1] * 100)}` : 'No canvas price'}</span>
                </li>
              ))}
            </ul>
          ) : pasted.trim() ? <p className="ad-fail">No sizes found yet. Each line needs a size like 12x16 and a price.</p> : null}
          <div className="sz-paste-go">
            <button type="button" className="ad-btn ad-btn-primary" disabled={!found.length} onClick={() => applyPaste(true)}>
              Use these {found.length || ''} sizes
            </button>
            {rows.length ? <button type="button" className="ad-btn" disabled={!found.length} onClick={() => applyPaste(false)}>Add to the current list</button> : null}
            <button type="button" className="ad-btn" onClick={() => { setPasted(''); setPasting(false); }}>Cancel</button>
          </div>
        </div>
      ) : null}

      {/*
        The price list as cards: size, price and how it ships, grouped by the
        longest side. Tap one to edit it in place.
      */}
      {!rows.length ? <p className="row muted sz-empty">No sizes yet. Paste the price list, load the shop price list, or add sizes one by one.</p> : null}
      {BANDS.map((band) => {
        const inBand = rows
          .filter((row) => bandOf(row) === band.id)
          .sort((a, b) => Number(a.w) * Number(a.h) - Number(b.w) * Number(b.h));
        if (!inBand.length) return null;
        const prices = inBand.map(priceOf).filter((p) => p > 0);
        return (
          <section className="row sz-band" key={band.id} aria-labelledby={`sz-band-${band.id}`}>
            <header>
              <h3 id={`sz-band-${band.id}`}>{band.label}</h3>
              <small>{band.note} · {inBand.length} size{inBand.length === 1 ? '' : 's'}
                {prices.length ? ` · ${money(Math.min(...prices))}${prices.length > 1 && Math.max(...prices) !== Math.min(...prices) ? ` to ${money(Math.max(...prices))}` : ''}` : ''}</small>
            </header>
            <div className="sz-wall">
              {inBand.map((row) => {
                const open = editing === row.id;
                const label = `${row.w || '?'} × ${row.h || '?'}`;
                const price = priceOf(row);
                const canvas = typedNaira(row.canvas);
                const method = methodOf(row);
                const methodName = method?.name || 'no delivery method';
                const byVan = Boolean(method?.useVanRates) || row.carrier === 'van';
                return (
                  <Fragment key={row.id}>
                    <button type="button" className={open ? 'sz-piece is-open' : 'sz-piece'} aria-expanded={open}
                      aria-label={`${label} inches, ${price ? money(price) : 'no price'}${canvas ? `, canvas ${money(canvas)}` : ''}, goes out by ${methodName}. Edit`}
                      onClick={() => setEditing(open ? null : row.id)}>
                      <b>{label}″</b>
                      <strong className={price ? undefined : 'is-missing'}>{price ? `${samePrice ? '' : 'from '}${money(price)}` : 'No price'}</strong>
                      <span className="sz-piece-meta">
                        {canvas ? <span>Canvas {money(canvas)}</span> : <span className="muted">No canvas</span>}
                        <span className={byVan ? 'sz-ship is-van' : 'sz-ship'} title={`Goes out by ${methodName}`}>
                          {row.carrier === 'bike' ? <Bike size={13} aria-hidden="true" /> : <Truck size={13} aria-hidden="true" />}
                        </span>
                      </span>
                    </button>
                    {open ? (
                      <div className="sz-edit" role="group" aria-label={`Edit ${label}`}>
                        <span className="sz-size">
                          <label>Width″<input className="ad-input" inputMode="decimal" value={row.w} placeholder="12" autoFocus={!row.w}
                            onChange={(e) => set(row.id, { w: e.target.value.replace(/[^\d.]/g, '') })} /></label>
                          <i aria-hidden="true">×</i>
                          <label>Height″<input className="ad-input" inputMode="decimal" value={row.h} placeholder="16"
                            onChange={(e) => set(row.id, { h: e.target.value.replace(/[^\d.]/g, '') })} /></label>
                        </span>
                        {columns.map((column) => (
                          <label key={column.id}>{column.name} ₦
                            <input className="ad-input" inputMode="decimal" value={row.prices[column.id] ?? ''}
                              placeholder={column.id === ALL ? '15,000' : 'Not made'} onChange={(e) => setPrice(row.id, column.id, e.target.value)}
                              onBlur={(e) => setPrice(row.id, column.id, tidy(e.target.value))} />
                          </label>
                        ))}
                        <label>Canvas print only ₦
                          <input className="ad-input" inputMode="decimal" value={row.canvas} placeholder="Not sold"
                            onChange={(e) => set(row.id, { canvas: e.target.value.replace(/[^\d.,k₦]/gi, '') })}
                            onBlur={(e) => set(row.id, { canvas: tidy(e.target.value) })} />
                        </label>
                        <label className="sz-carrier-pick">Goes out by
                          <select className="ad-input" value={method ? row.carrier : ''} onChange={(e) => set(row.id, { carrier: e.target.value })}>
                            {method ? null : <option value="" disabled>Choose a method</option>}
                            {methods.map((entry) => <option key={entry.id} value={entry.id}>{entry.name || 'Unnamed method'}</option>)}
                          </select>
                        </label>
                        <span className="sz-edit-foot">
                          <button type="button" className="ad-btn" onClick={() => { onRows(rows.filter((entry) => entry.id !== row.id)); setEditing(null); }}>
                            <Trash2 size={14} aria-hidden="true" /> Remove size
                          </button>
                          <button type="button" className="ad-btn ad-btn-primary" onClick={() => setEditing(null)}>Done</button>
                        </span>
                      </div>
                    ) : null}
                  </Fragment>
                );
              })}
            </div>
          </section>
        );
      })}

      <div className="row">
        <button type="button" className="ad-btn" onClick={() => {
          const id = newId();
          onRows([...rows, { id, w: '', h: '', prices: {}, canvas: '', carrier: defaultCarrier(false) }]);
          setEditing(id);
        }}>
          <Plus size={14} style={{ verticalAlign: -2 }} /> Add a size
        </button>
      </div>
    </>
  );
}
