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

import { useMemo, useState } from 'react';
import { ClipboardPaste, ListChecks, Plus, Trash2 } from '@/lib/icons';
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
  methods?: CustomDeliveryMethod[];
  onLoadShopList: () => void;
  rows: SizeDraft[];
  finishes: Array<Pick<CustomFinish, 'id' | 'name'>>;
  samePrice: boolean;
  onRows: (rows: SizeDraft[]) => void;
  onSamePrice: (same: boolean) => void;
}) {
  const [pasting, setPasting] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [pasted, setPasted] = useState('');
  const found = useMemo(() => parsePriceList(pasted), [pasted]);

  const columns = samePrice ? [{ id: ALL, name: 'Print & frame' }] : finishes.map((finish) => ({ id: finish.id, name: finish.name || 'Colour' }));
  const set = (id: string, patch: Partial<SizeDraft>) => onRows(rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  const setPrice = (id: string, finishId: string, value: string) =>
    onRows(rows.map((row) => (row.id === id ? { ...row, prices: { ...row.prices, [finishId]: value.replace(/[^\d.,k₦]/gi, '') } } : row)));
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
        carrier: prior?.carrier ?? methods.find(method => method.id === (Math.max(line.width, line.height) >= 40 ? 'van' : 'bike'))?.id ?? methods[0]?.id ?? '',
      });
    }
    onRows(sorted([...byKey.values()]));
    if (replace || !rows.length) onSamePrice(true);
    setPasted(''); setPasting(false);
  }

  return (
    <>
      <details className="sz-options">
      <summary>Import a price list &amp; price options</summary>
      <div className="row sz-tools">
        <button type="button" className="ad-btn" aria-expanded={pasting} onClick={() => setPasting((open) => !open)}>
          <ClipboardPaste size={14} aria-hidden="true" /> Paste a price list
        </button>
        <button type="button" className="ad-btn" onClick={onLoadShopList}>
          <ListChecks size={14} aria-hidden="true" /> Load the shop price list
        </button>
        <label className="sz-same">
          <input type="checkbox" checked={samePrice} onChange={(e) => onSamePrice(e.target.checked)} />
          One price for every finish
        </label>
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

      </details>
      <p className="sz-list-help">Set the price and delivery method here. Open More for dimensions or canvas pricing.</p>
      <div className="sz-size-list">
        {rows.filter((row, index) => showAll || index < 6 || row.id === editing).map((row) => {
          const label = `${row.w || '?'} by ${row.h || '?'}`;
          return (
            <div className="sz-size-card" key={row.id}>
              <div className="sz-quick-row">
                <div className="sz-quick-title"><b>{row.w && row.h ? `${row.w} × ${row.h} inches` : 'New size'}</b>
                  <button type="button" className="ad-btn sz-size-summary" aria-expanded={editing === row.id} aria-controls={`size-editor-${row.id}`}
                    onClick={() => setEditing(editing === row.id ? null : row.id)}>{editing === row.id ? 'Close' : 'More'}</button>
                </div>
                <div className="sz-quick-prices">
                  {columns.map(column => <label key={column.id}><span>{samePrice ? 'Print & frame (₦)' : `${column.name} (₦)`}</span>
                    <input className="ad-input" inputMode="decimal" aria-label={`${column.name}, ${label}`} value={row.prices[column.id] ?? ''}
                      placeholder={samePrice ? '15,000' : 'Not made'} onChange={event => setPrice(row.id, column.id, event.target.value)}
                      onBlur={event => setPrice(row.id, column.id, tidy(event.target.value))} />
                  </label>)}
                </div>
                <label className="sz-quick-delivery"><span>Delivery</span>
                  <select className="ad-input" aria-label={`Delivery method, ${label}`} value={row.carrier} onChange={event => set(row.id, { carrier: event.target.value })}>
                    {methods.map(method => <option key={method.id} value={method.id}>{method.name || 'Unnamed method'}</option>)}
                  </select>
                </label>
              </div>
              {editing === row.id ? <div className="sz-size-editor" id={`size-editor-${row.id}`}>
              <span className="sz-dimension-label">Size in inches</span>
              <span className="sz-size">
                <input className="ad-input" inputMode="decimal" aria-label="Width in inches" value={row.w} placeholder="12"
                  onChange={(e) => set(row.id, { w: e.target.value.replace(/[^\d.]/g, '') })} />
                <i aria-hidden="true">×</i>
                <input className="ad-input" inputMode="decimal" aria-label="Height in inches" value={row.h} placeholder="16"
                  onChange={(e) => set(row.id, { h: e.target.value.replace(/[^\d.]/g, '') })} />
              </span>
              <label className="sz-cell">
                <small>Canvas print only</small>
                <input className="ad-input" inputMode="decimal" aria-label={`Canvas print only, ${label}`} value={row.canvas} placeholder="Not sold"
                  onChange={(e) => set(row.id, { canvas: e.target.value.replace(/[^\d.,k₦]/gi, '') })}
                  onBlur={(e) => set(row.id, { canvas: tidy(e.target.value) })} />
              </label>
              <span className="sz-remove">
                <button type="button" className="ad-btn" aria-label={`Remove ${label}`} onClick={() => { onRows(rows.filter((entry) => entry.id !== row.id)); setEditing(null); }}>
                  <Trash2 size={14} /> Remove size
                </button>
              </span>
              </div> : null}
            </div>
          );
        })}
        {!rows.length ? <p className="row muted sz-empty">No sizes yet. Paste the price list, start from the current rates, or add sizes one by one.</p> : null}
      </div>

      <div className="row sz-tools">
        {rows.length > 6 ? <button type="button" className="ad-btn" aria-expanded={showAll} onClick={() => { setShowAll(!showAll); setEditing(null); }}>{showAll ? 'Show fewer sizes' : `Show all ${rows.length} sizes`}</button> : null}
        <button type="button" className="ad-btn" onClick={() => { const id = newId(); onRows([...rows, { id, w: '', h: '', prices: {}, canvas: '', carrier: methods.find(method => method.id === 'bike')?.id ?? methods[0]?.id ?? '' }]); setEditing(id); }}>
          <Plus size={14} style={{ verticalAlign: -2 }} /> Add a size
        </button>
      </div>
    </>
  );
}
