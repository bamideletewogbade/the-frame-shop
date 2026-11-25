'use client';

import { useEffect, useState } from 'react';
import { Plus, Trash2, X } from '@/lib/icons';
import { money, type Product } from '@/data/catalogue';
import { createOrder, fetchSettings, type NewOrderItemInput } from '@/lib/admin-client';
import type { Order } from '@/data/admin-store';
import { offeredSizes, priceCustom, sizeName, type CustomPricing } from '@/data/custom-frame';

/**
 * Taking an order by hand: someone at the counter, on the phone or in a chat.
 *
 * Two kinds of line. A piece from the shop sends only its slug and quantity;
 * the server reads the price from the catalogue. A custom frame (print and
 * frame, or print only) is priced here from the Framing studio price list,
 * and the price box stays editable because a counter sale is sometimes agreed
 * at a different figure. Naira on screen, kobo on the way out.
 */

type Line = {
  key: number;
  kind: 'piece' | 'custom';
  slug: string;
  qty: number;
  /** Custom lines: "WxH" from the price list, print only or framed, frame colour, the picture, the agreed price in naira. */
  size: string;
  canvas: boolean;
  finishId: string;
  picture: string;
  price: string;
};

const CHANNELS: { id: Order['channel']; label: string }[] = [
  { id: 'walk_in', label: 'In person' },
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'shop', label: 'The website' },
];

const inDays = (days: number) => new Date(Date.now() + 3_600_000 + days * 86_400_000).toISOString().slice(0, 10);
const naira = (text: string) => Number(text.replace(/[^\d.]/g, '')) || 0;
const blank = (key: number, kind: Line['kind']): Line => ({ key, kind, slug: '', qty: 1, size: '', canvas: false, finishId: '', picture: '', price: '' });

/** The list price for a custom line, in kobo, or 0 when that size or colour is not priced. */
function listPrice(pricing: CustomPricing | null, line: Line) {
  if (!pricing || !line.size) return 0;
  const [width, height] = line.size.split('x').map(Number);
  const result = priceCustom(pricing, { width, height, print: true, canvas: line.canvas, finishId: line.canvas ? undefined : line.finishId || undefined, qty: 1 });
  return result.ok ? result.unitMinor : 0;
}

export function NewOrder({ products, onCreated }: { products: Product[]; onCreated: (order: Order) => void }) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [pricing, setPricing] = useState<CustomPricing | null>(null);

  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [area, setArea] = useState('');
  const [address, setAddress] = useState('');
  // How the order reaches them. One choice, not two checkboxes: "taking it now"
  // (handed over today, saved as picked up) and "collecting later" (the order
  // stays open until they come) read alike as checkboxes but are different.
  const [reach, setReach] = useState<'now' | 'collect' | 'deliver'>('deliver');
  const [channel, setChannel] = useState<Order['channel']>('walk_in');
  // Only an in-person sale can be handed over on the spot.
  const handedOver = channel === 'walk_in' && reach === 'now';
  const pickup = reach === 'collect';
  const [delivery, setDelivery] = useState('');
  const [dueDate, setDueDate] = useState(inDays(5));
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<Line[]>([blank(1, 'piece')]);

  // The framing price list, fetched once the form is opened.
  useEffect(() => {
    if (!open || pricing) return;
    fetchSettings(false).then(({ settings }) => setPricing(settings.custom)).catch(() => {});
  }, [open, pricing]);

  function reset() {
    setCustomerName(''); setPhone(''); setArea(''); setAddress(''); setReach('deliver'); setChannel('walk_in');
    setDelivery(''); setDueDate(inDays(5)); setNote('');
    setLines([blank(1, 'piece')]);
    setError('');
  }

  const setLine = (key: number, patch: Partial<Line>) =>
    setLines((current) => current.map((entry) => entry.key === key ? { ...entry, ...patch } : entry));
  const nextKey = () => Math.max(0, ...lines.map((entry) => entry.key)) + 1;

  /** Each line's unit price in kobo, or 0 when it is not chosen or not priced yet. */
  const unit = (line: Line) => {
    if (line.kind === 'piece') return products.find((product) => product.slug === line.slug)?.priceMinor ?? 0;
    return Math.round(naira(line.price) * 100);
  };

  const itemsTotal = lines.reduce((sum, line) => sum + unit(line) * line.qty, 0);
  const deliveryMinor = pickup || handedOver ? 0 : Math.max(0, Math.round(naira(delivery) * 100));
  const total = itemsTotal + deliveryMinor;

  async function save() {
    if (saving) return;
    const unpriced = lines.find((line) => line.kind === 'custom' && (!line.size || unit(line) <= 0));
    if (unpriced) { setError('Choose a size and a price for each custom frame.'); return; }

    const items: NewOrderItemInput[] = [];
    for (const line of lines) {
      if (line.kind === 'piece') {
        if (line.slug) items.push({ productSlug: line.slug, qty: line.qty });
        continue;
      }
      const [width, height] = line.size.split('x').map(Number);
      const finish = pricing?.finishes.find((entry) => entry.id === line.finishId)?.name;
      items.push({
        productSlug: 'custom-frame',
        name: `${line.canvas ? 'Print only (no frame)' : 'Print & frame'}${line.picture.trim() ? `: ${line.picture.trim()}` : ''}`,
        sizeLabel: `${sizeName({ width, height })} in`,
        finish: line.canvas ? 'Canvas print' : finish || 'Colour to confirm',
        qty: line.qty,
        unitMinor: unit(line),
      });
    }
    if (!items.length) { setError('Add at least one piece or custom frame.'); return; }

    setSaving(true); setError('');
    try {
      const order = await createOrder({
        customerName, phone, area, channel, items, note,
        deliveryMinor, dueDate: handedOver ? inDays(0) : dueDate,
        fulfilment: pickup || handedOver ? 'collection' : 'delivery',
        address: pickup || handedOver ? '' : address,
        handedOver,
      });
      onCreated(order);
      reset();
      setOpen(false);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The order did not save.');
    } finally {
      setSaving(false);
    }
  }

  if (!open) {
    return (
      <button type="button" className="ad-btn ad-btn-primary ord-new" onClick={() => setOpen(true)}>
        <Plus size={14} style={{ verticalAlign: -2 }} /> New order
      </button>
    );
  }

  const canFrame = Boolean(pricing?.enabled);

  return (
    <div className="ad-panel no-form">
      <header>
        <h2>New order</h2>
        <button type="button" className="ad-btn" onClick={() => { reset(); setOpen(false); }} aria-label="Close">
          <X size={14} style={{ verticalAlign: -2 }} /> Close
        </button>
      </header>

      <div className="row no-grid">
        <label>
          Customer
          <input className="ad-input" value={customerName} placeholder="Their name"
            onChange={(event) => setCustomerName(event.target.value)} />
        </label>
        <label>
          Phone
          <input className="ad-input" value={phone} placeholder="08031234567" inputMode="tel"
            onChange={(event) => setPhone(event.target.value)} />
        </label>
        <label>
          How they reached you
          <select className="ad-select" value={channel}
            onChange={(event) => {
              const next = event.target.value as Order['channel'];
              setChannel(next);
              // "Taking it now" only exists for walk-ins.
              if (next !== 'walk_in' && reach === 'now') setReach('collect');
            }}>
            {CHANNELS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select>
        </label>
      </div>

      <div className="row no-lines">
        <h3>What they are buying</h3>
        {lines.map((line) => {
          const sizes = pricing ? offeredSizes(pricing, line.canvas) : [];
          const list = listPrice(pricing, line);
          return (
            <div className={line.kind === 'custom' ? 'no-line no-line-custom' : 'no-line'} key={line.key}>
              {line.kind === 'piece' ? (
                <select className="ad-select" value={line.slug} aria-label="Piece"
                  onChange={(event) => setLine(line.key, { slug: event.target.value })}>
                  <option value="">Choose a piece</option>
                  {products.map((option) => (
                    <option key={option.slug} value={option.slug}>
                      {option.name} · {option.sizeLabel}{option.status && option.status !== 'live' ? ' (off the website)' : ''}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="no-custom">
                  <div className="no-custom-kind" role="group" aria-label="What we make">
                    <button type="button" aria-pressed={!line.canvas} onClick={() => setLine(line.key, { canvas: false, size: '', price: '' })}>Print &amp; frame</button>
                    <button type="button" aria-pressed={line.canvas} onClick={() => setLine(line.key, { canvas: true, size: '', price: '', finishId: '' })}>Print only</button>
                  </div>
                  <select className="ad-select" value={line.size} aria-label="Size"
                    onChange={(event) => {
                      const next = { ...line, size: event.target.value };
                      const price = listPrice(pricing, next);
                      setLine(line.key, { size: next.size, price: price ? String(price / 100) : '' });
                    }}>
                    <option value="">{pricing ? 'Choose a size' : 'Loading sizes...'}</option>
                    {sizes.map(([width, height]) => (
                      <option key={`${width}x${height}`} value={`${width}x${height}`}>{sizeName({ width, height })} in</option>
                    ))}
                  </select>
                  {!line.canvas ? (
                    <select className="ad-select" value={line.finishId} aria-label="Frame colour"
                      onChange={(event) => {
                        const next = { ...line, finishId: event.target.value };
                        const price = listPrice(pricing, next);
                        setLine(line.key, { finishId: next.finishId, price: price ? String(price / 100) : line.price });
                      }}>
                      <option value="">Colour to confirm</option>
                      {pricing?.finishes.map((finish) => <option key={finish.id} value={finish.id}>{finish.name}</option>)}
                    </select>
                  ) : null}
                  <input className="ad-input" value={line.picture} placeholder="Which picture (optional)" aria-label="Which picture"
                    onChange={(event) => setLine(line.key, { picture: event.target.value })} />
                  <label className="no-custom-price">
                    Price each (₦){list && Math.round(naira(line.price) * 100) !== list ? <small> list {money(list)}</small> : null}
                    <input className="ad-input" value={line.price} inputMode="numeric" placeholder="0"
                      onChange={(event) => setLine(line.key, { price: event.target.value })} />
                  </label>
                </div>
              )}
              <input className="ad-input" type="number" min={1} max={99} value={line.qty} aria-label="How many"
                onChange={(event) => setLine(line.key, { qty: Math.min(99, Math.max(1, Number(event.target.value) || 1)) })} />
              <span className="money">{unit(line) ? money(unit(line) * line.qty) : '—'}</span>
              {lines.length > 1 ? (
                <button type="button" className="ad-btn" aria-label="Remove this line"
                  onClick={() => setLines((current) => current.filter((entry) => entry.key !== line.key))}>
                  <Trash2 size={14} />
                </button>
              ) : <span />}
            </div>
          );
        })}
        <div className="no-add">
          <button type="button" className="ad-btn" onClick={() => setLines((current) => [...current, blank(nextKey(), 'piece')])}>
            <Plus size={14} style={{ verticalAlign: -2 }} /> A piece from the shop
          </button>
          {canFrame ? (
            <button type="button" className="ad-btn" onClick={() => setLines((current) => [...current, blank(nextKey(), 'custom')])}>
              <Plus size={14} style={{ verticalAlign: -2 }} /> A custom frame
            </button>
          ) : null}
        </div>
      </div>

      <div className="row no-grid">
        <div className="no-wide no-reach">
          <span id="no-reach-label">How it reaches them</span>
          <div className="no-custom-kind" role="group" aria-labelledby="no-reach-label">
            {channel === 'walk_in' ? (
              <button type="button" aria-pressed={reach === 'now'} onClick={() => setReach('now')}>Taking it now</button>
            ) : null}
            <button type="button" aria-pressed={reach === 'collect'} onClick={() => setReach('collect')}>Collecting later</button>
            <button type="button" aria-pressed={reach === 'deliver'} onClick={() => setReach('deliver')}>Delivery</button>
          </div>
          <small className="muted">
            {handedOver
              ? 'Saved as picked up today, so you can ask them for a review straight away.'
              : pickup
                ? 'They will come to the studio for it. The order stays open until they do.'
                : 'We take it to them.'}
          </small>
        </div>
        {!pickup && !handedOver ? (
          <>
            <label>
              Area
              <input className="ad-input" value={area} placeholder="Lekki Phase 1"
                onChange={(event) => setArea(event.target.value)} />
            </label>
            <label>
              Delivery fee (₦)
              <input className="ad-input" value={delivery} placeholder="0" inputMode="numeric"
                onChange={(event) => setDelivery(event.target.value)} />
            </label>
            <label className="no-wide">
              Address <span className="muted">(optional)</span>
              <input className="ad-input" value={address} placeholder="Street, estate or landmark"
                onChange={(event) => setAddress(event.target.value)} />
            </label>
          </>
        ) : null}
        {!handedOver ? (
          <label>
            Promised for
            <input className="ad-input" type="date" value={dueDate}
              onChange={(event) => setDueDate(event.target.value)} />
          </label>
        ) : null}
        <label className="no-wide">
          Note
          <input className="ad-input" value={note} placeholder="For the workshop or driver"
            onChange={(event) => setNote(event.target.value)} />
        </label>
      </div>

      {error ? <p className="ad-fail" role="alert">{error}</p> : null}

      <div className="row no-foot">
        <div className="no-total">
          <span>Total</span>
          <strong className="money">{money(total)}</strong>
          {deliveryMinor > 0 ? <small>{money(itemsTotal)} plus {money(deliveryMinor)} delivery</small> : null}
        </div>
        <button type="button" className="ad-btn ad-btn-primary" onClick={save} disabled={saving}>
          {saving ? 'Saving...' : 'Save the order'}
        </button>
      </div>
    </div>
  );
}
