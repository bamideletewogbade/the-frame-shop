'use client';

import { useState } from 'react';
import { emptyWallDesign, type WallDesign } from '@/data/wall-design';
import { WallDesignEditor } from './wall-design-editor';
import { Plus, Trash2, X } from '@/lib/icons';
import { money, type Product } from '@/data/catalogue';
import { quoteTotals, type Order, type Quote } from '@/data/admin-store';
import { saveQuote, type QuoteInput } from '@/lib/admin-client';
import { matchZone, type Zone } from '@/data/settings';

/**
 * Writing a quote, or revising one.
 *
 * A LINE IS A CATALOGUE PIECE, A CUSTOM JOB, OR A SERVICE. Most of what a
 * framing shop quotes is not on its website: somebody's wedding photograph in
 * a 24 by 36 walnut frame, forty frames for a hotel, hanging a gallery wall.
 * A quote that could only hold catalogue pieces would send all of that back to
 * a WhatsApp message with a number in it.
 *
 * THE PRICE BOX IS PRE-FILLED FROM THE CATALOGUE and can be changed, because
 * a person at the shop is deciding. The catalogue price is shown beside any
 * line that differs from it, so a discount is always a visible choice.
 *
 * NAIRA ON SCREEN, KOBO ON THE WIRE, converted once on the way out, the same
 * as the new order form.
 */

/** `cost` is the shop's own cost for a custom line, each. Never shown to the customer. */
type Line = { key: number; slug: string; name: string; sizeLabel: string; finish: string; qty: number; price: string; cost: string };

const CHANNELS: { id: Order['channel']; label: string }[] = [
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'walk_in', label: 'Walked in' },
  { id: 'shop', label: 'The website' },
];

const naira = (minor: number) => String(Math.round(minor / 100));
const kobo = (typed: string) => Math.max(0, Math.round(Number(typed.replace(/[^\d.]/g, '')) || 0) * 100);
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

export type QuoteSeed = Partial<Pick<Quote, 'customerName' | 'phone' | 'area' | 'channel' | 'enquiryId' | 'title' | 'note'>>;

export function QuoteEditor({ products, zones = [], editing, seed, onSaved, onClose }: {
  products: Product[];
  /** The shop's delivery zones from Settings. Picking one fills in the fee. */
  zones?: Zone[];
  editing?: Quote | null;
  seed?: QuoteSeed | null;
  onSaved: (quote: Quote) => void;
  onClose: () => void;
}) {
  const start = editing ?? null;
  const [customerName, setCustomerName] = useState(start?.customerName ?? seed?.customerName ?? '');
  const [phone, setPhone] = useState(start?.phone ?? seed?.phone ?? '');
  const [area, setArea] = useState(start?.area ?? seed?.area ?? '');
  const [channel, setChannel] = useState<Order['channel']>(start?.channel ?? seed?.channel ?? 'whatsapp');
  const [title, setTitle] = useState(start?.title ?? seed?.title ?? '');
  const [rooms, setRooms] = useState(start?.rooms ?? 1);
  const [delivery, setDelivery] = useState(start ? naira(start.deliveryMinor) : '');
  const [depositPct, setDepositPct] = useState(start?.depositPct ?? 50);
  const [leadDays, setLeadDays] = useState(start?.leadDays ?? 7);
  const [validUntil, setValidUntil] = useState(start?.validUntil ?? inDays(7));
  const [note, setNote] = useState(start?.note ?? seed?.note ?? '');
  const [lines, setLines] = useState<Line[]>(() => start?.items.length
    ? start.items.map((item, index) => ({
        key: index + 1, slug: item.productSlug, name: item.name, sizeLabel: item.sizeLabel, finish: item.finish,
        qty: item.qty, price: naira(item.unitMinor),
        cost: item.costMinor === null || item.costMinor === undefined ? '' : naira(item.costMinor),
      }))
    : [blank(1, products[0])]);
  const [design, setDesign] = useState<WallDesign | null>(start?.design ?? null);
  const [active, setActive] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  function blank(key: number, product?: Product): Line {
    return product
      ? { key, slug: product.slug, name: product.name, sizeLabel: product.sizeLabel, finish: product.finish, qty: 1, price: naira(product.priceMinor), cost: '' }
      : { key, slug: 'custom', name: '', sizeLabel: '', finish: '', qty: 1, price: '', cost: '' };
  }

  function change(key: number, patch: Partial<Line>) {
    setLines((current) => current.map((line) => line.key === key ? { ...line, ...patch } : line));
  }

  /** Picking a different piece resets the price to that piece's, so a stale price never rides along. */
  function pick(key: number, slug: string) {
    const product = products.find((candidate) => candidate.slug === slug);
    if (product) change(key, { slug, name: product.name, sizeLabel: product.sizeLabel, finish: product.finish, price: naira(product.priceMinor) });
    else change(key, { slug, name: '', sizeLabel: '', finish: '', price: '' });
  }

  const nextKey = () => Math.max(0, ...lines.map((line) => line.key)) + 1;

  const items = lines.map((line) => ({
    productSlug: line.slug, name: line.name.trim(), sizeLabel: line.sizeLabel.trim(), finish: line.finish.trim(),
    qty: line.qty, unitMinor: kobo(line.price),
    // Catalogue pieces carry no cost from here: the order takes the catalogue's.
    costMinor: (line.slug === 'custom' || line.slug === 'service') && line.cost.trim() ? kobo(line.cost) : null,
  }));
  const totals = quoteTotals({ items, rooms, deliveryMinor: kobo(delivery), depositPct });
  // The zone the typed area falls in, offered rather than applied: the person
  // writing the quote may have agreed something different on the phone.
  const suggested = matchZone(area, zones);

  function withCurrent(): WallDesign | null {
    return design ? { ...design, options: design.options.map((option, i) => i === active ? { ...option, items } : option) } : null;
  }
  function useOption(index: number, next = withCurrent()) {
    if (!next) return;
    setDesign(next); setActive(index);
    setLines(next.options[index].items.map((item, i) => ({ key: i + 1, slug: item.productSlug, name: item.name,
      sizeLabel: item.sizeLabel, finish: item.finish, qty: item.qty, price: naira(item.unitMinor),
      cost: item.costMinor == null ? '' : naira(item.costMinor) })));
  }
  function addOption() {
    const next = withCurrent() ?? emptyWallDesign();
    next.options = [...next.options, { id: crypto.randomUUID(), label: `Option ${next.options.length + 1}`, imageId: '', specification: '', items }];
    useOption(next.options.length - 1, next);
  }
  function removeOption() {
    const next = withCurrent();
    if (!next || next.options.length < 2) return;
    next.options = next.options.filter((_, i) => i !== active); useOption(0, next);
  }

  async function save() {
    if (saving || uploading) return;
    if (!customerName.trim()) { setError('Who is the quote for?'); return; }
    const missing = lines.find((line) => (line.slug === 'custom' || line.slug === 'service') && (!line.name.trim() || !line.price.trim()));
    if (missing) { setError('Every custom line needs a description and a price.'); return; }

    setSaving(true); setError('');
    const input: QuoteInput = {
      id: editing?.id,
      revision: editing?.revision ?? 1,
      design: withCurrent(),
      enquiryId: editing?.enquiryId ?? seed?.enquiryId ?? null,
      customerName, phone, area, channel, title, rooms, items,
      deliveryMinor: kobo(delivery), depositPct, leadDays, validUntil, note,
    };
    try {
      onSaved(await saveQuote(input));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The quote did not save.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="ad-panel no-form">
      <header>
        <h2>{editing ? `Edit ${editing.reference}` : 'New quote'}</h2>
        <button type="button" className="ad-btn" onClick={onClose} aria-label="Close">
          <X size={14} style={{ verticalAlign: -2 }} /> Close
        </button>
      </header>

      <div className="row no-grid">
        <label>Customer
          <input className="ad-input" value={customerName} placeholder="Their name, or the company" onChange={(e) => setCustomerName(e.target.value)} />
        </label>
        <label>Phone
          <input className="ad-input" value={phone} placeholder="08031234567" inputMode="tel" onChange={(e) => setPhone(e.target.value)} />
        </label>
        <label>Area
          <input className="ad-input" value={area} placeholder="Victoria Island" onChange={(e) => setArea(e.target.value)} />
        </label>
        <label>How they reached you
          <select className="ad-select" value={channel} onChange={(e) => setChannel(e.target.value as Order['channel'])}>
            {CHANNELS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select>
        </label>
        <label className="no-wide">What it is for
          <input className="ad-input" value={title} placeholder="Living room gallery wall, or Hotel Vela, standard room" onChange={(e) => setTitle(e.target.value)} />
        </label>
      </div>

      {design ? <WallDesignEditor design={design} active={active} onChange={setDesign} onSelect={useOption}
        onAdd={addOption} onRemove={removeOption} onBusy={setUploading} /> : (
        <div className="row"><button type="button" className="ad-btn" onClick={addOption}>Add a wall photo and design options</button><p className="muted">For clients choosing how their space will look. Simple catalogue quotes can continue below.</p></div>
      )}
      <div className="row no-lines">
        <h3>{design ? `${design.options[active].label}: pieces and price` : rooms > 1 ? 'One room' : 'Lines'}</h3>
        {lines.map((line) => {
          const product = products.find((candidate) => candidate.slug === line.slug);
          const custom = !product;
          const listed = product && kobo(line.price) !== product.priceMinor;
          return (
            <div className="qe-line" key={line.key}>
              <select className="ad-select" value={line.slug} aria-label="What this line is"
                onChange={(e) => pick(line.key, e.target.value)}>
                <option value="custom">Custom framing or piece</option>
                <option value="service">Service: installation, hanging, delivery work</option>
                <optgroup label="From the catalogue">
                  {products.map((option) => (
                    <option key={option.slug} value={option.slug}>{option.name} · {option.sizeLabel}</option>
                  ))}
                </optgroup>
              </select>
              {custom ? (
                <>
                  <input className="ad-input" value={line.name} aria-label="Description"
                    placeholder={line.slug === 'service' ? 'Installation, 6 frames' : 'Wedding photo, walnut frame, white mount'}
                    onChange={(e) => change(line.key, { name: e.target.value })} />
                  <input className="ad-input" value={line.sizeLabel} aria-label="Size" placeholder="Size, e.g. 24 x 36 in"
                    onChange={(e) => change(line.key, { sizeLabel: e.target.value })} />
                  <label className="qe-cost">
                    <input className="ad-input" value={line.cost} inputMode="numeric" aria-label="Your cost each, in naira" placeholder="Your cost each"
                      onChange={(e) => change(line.key, { cost: e.target.value })} />
                    {line.cost.trim() && line.price.trim()
                      ? <small>you keep {money(kobo(line.price) - kobo(line.cost))} each</small>
                      : <small>only you see this</small>}
                  </label>
                </>
              ) : null}
              <input className="ad-input" value={line.finish} aria-label="Finish" placeholder="Finish, e.g. walnut" onChange={(e) => change(line.key, { finish: e.target.value })} />
              <input className="ad-input qe-qty" type="number" min={1} max={999} value={line.qty} aria-label="Quantity"
                onChange={(e) => change(line.key, { qty: Math.max(1, Number(e.target.value) || 1) })} />
              <label className="qe-price">
                <input className="ad-input" value={line.price} inputMode="numeric" aria-label="Price each, in naira" placeholder="Price each"
                  onChange={(e) => change(line.key, { price: e.target.value })} />
                {listed ? <small>list {money(product.priceMinor)}</small> : null}
              </label>
              <span className="money">{money(kobo(line.price) * line.qty)}</span>
              {lines.length > 1 ? (
                <button type="button" className="ad-btn" aria-label="Remove this line"
                  onClick={() => setLines((current) => current.filter((entry) => entry.key !== line.key))}>
                  <Trash2 size={14} />
                </button>
              ) : <span />}
            </div>
          );
        })}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="ad-btn" onClick={() => setLines((current) => [...current, blank(nextKey(), products[0])])}>
            <Plus size={14} style={{ verticalAlign: -2 }} /> A piece
          </button>
          <button type="button" className="ad-btn" onClick={() => setLines((current) => [...current, blank(nextKey())])}>
            <Plus size={14} style={{ verticalAlign: -2 }} /> Custom framing
          </button>
          <button type="button" className="ad-btn" onClick={() => setLines((current) => [...current, { ...blank(nextKey()), slug: 'service', name: 'Installation' }])}>
            <Plus size={14} style={{ verticalAlign: -2 }} /> Installation
          </button>
        </div>
      </div>

      <div className="row no-grid">
        <label>Rooms or units
          <input className="ad-input" type="number" min={1} max={999} value={rooms}
            onChange={(e) => setRooms(Math.max(1, Number(e.target.value) || 1))} />
          <small className="muted">For a hotel or short-let: the lines above are one room.</small>
        </label>
        <label>Delivery, in naira
          <input className="ad-input" value={delivery} placeholder="0" inputMode="numeric" onChange={(e) => setDelivery(e.target.value)} />
          {zones.length ? (
            <select className="ad-select" aria-label="Delivery zone" value=""
              onChange={(e) => {
                const zone = zones.find((entry) => entry.id === e.target.value);
                if (!zone) return;
                setDelivery(naira(zone.feeMinor));
                if (!area.trim()) setArea(zone.name);
              }}>
              <option value="">{suggested ? `Suggested: ${suggested.name}, ${money(suggested.feeMinor)}` : 'Or pick a delivery zone'}</option>
              {zones.map((zone) => <option key={zone.id} value={zone.id}>{zone.name}, {money(zone.feeMinor)}</option>)}
            </select>
          ) : null}
        </label>
        <label>Deposit before work starts
          <select className="ad-select" value={depositPct} onChange={(e) => setDepositPct(Number(e.target.value))}>
            {[0, 30, 50, 60, 70, 100].map((pct) => <option key={pct} value={pct}>{pct === 0 ? 'None' : `${pct}%`}</option>)}
          </select>
        </label>
        <label>Ready in, days after {depositPct > 0 ? 'confirmed deposit' : 'acceptance'}
          <input className="ad-input" type="number" min={0} max={365} value={leadDays}
            onChange={(e) => setLeadDays(Math.max(0, Number(e.target.value) || 0))} />
        </label>
        <label>Price good until
          <input className="ad-input" type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
        </label>
        <label className="no-wide">A note to the customer
          <textarea className="ad-area" style={{ minHeight: 70 }} value={note} placeholder="Anything they should know: what is included, how the pieces will be hung, what we need from them"
            onChange={(e) => setNote(e.target.value)} />
        </label>
      </div>

      {error ? <p className="ad-fail" role="alert" style={{ margin: '0 18px 14px' }}>{error}</p> : null}

      <div className="row no-foot">
        <div className="no-total">
          <span>Total</span>
          <strong className="money">{money(totals.total)}</strong>
          <small>
            {rooms > 1 ? `${money(totals.perRoom)} a room x ${rooms}` : `${money(totals.pieces)} for the pieces`}
            {totals.total - totals.pieces > 0 ? `, plus ${money(totals.total - totals.pieces)} delivery` : ''}
            {depositPct > 0 ? `. Deposit ${money(totals.deposit)}` : ''}
          </small>
        </div>
        <button type="button" className="ad-btn ad-btn-primary" onClick={save} disabled={saving || uploading}>
          {saving ? 'Saving...' : editing ? 'Save changes' : 'Save the quote'}
        </button>
      </div>
    </div>
  );
}
