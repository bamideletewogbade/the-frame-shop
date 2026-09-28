'use client';

import { useState } from 'react';
import { Plus, Trash2, X } from '@/lib/icons';
import { money, type Product } from '@/data/catalogue';
import { createOrder } from '@/lib/admin-client';
import type { Order } from '@/data/admin-store';

/**
 * Taking an order by hand.
 *
 * WHY THIS EXISTS. Until now the only way an order could be created was to
 * paste a WhatsApp conversation into the assistant on the Enquiries screen.
 * That put the shop's most important action behind an AI call: a customer
 * standing at the counter could not be served, a phone order had nowhere to go,
 * a misread chat could not be corrected, and on a day when the model was
 * unreachable or the daily budget was spent, the shop could not take an order
 * at all. The assistant is a shortcut for the common case. This is the floor
 * underneath it, and it depends on nothing but the catalogue.
 *
 * MONEY. Everything in the catalogue is kobo. This form talks naira to the
 * person using it and converts once, on the way out, because a shopkeeper
 * typing 800000 for eight thousand naira of delivery is a mistake waiting to
 * happen and the field should simply say naira.
 *
 * PRICES ARE NOT SENT. The lines carry a slug and a quantity. The server reads
 * the price, name, size and finish from the catalogue, so this form cannot
 * decide what anything costs even if someone edits the request on the way past.
 */

type Line = { key: number; slug: string; qty: number };

const CHANNELS: { id: Order['channel']; label: string }[] = [
  { id: 'walk_in', label: 'Walked in' },
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'shop', label: 'The website' },
];

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

export function NewOrder({ products, onCreated }: { products: Product[]; onCreated: (order: Order) => void }) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [area, setArea] = useState('');
  const [channel, setChannel] = useState<Order['channel']>('walk_in');
  const [delivery, setDelivery] = useState('');
  const [dueDate, setDueDate] = useState(inDays(5));
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<Line[]>([{ key: 1, slug: products[0]?.slug ?? '', qty: 1 }]);

  function reset() {
    setCustomerName(''); setPhone(''); setArea(''); setChannel('walk_in');
    setDelivery(''); setDueDate(inDays(5)); setNote('');
    setLines([{ key: 1, slug: products[0]?.slug ?? '', qty: 1 }]);
    setError('');
  }

  const priced = lines.map((line) => ({
    line,
    product: products.find((product) => product.slug === line.slug),
  }));

  const itemsTotal = priced.reduce(
    (sum, entry) => sum + (entry.product ? entry.product.priceMinor * entry.line.qty : 0), 0,
  );
  // Naira in the box, kobo in the total. The parse is deliberately forgiving of
  // "12,000" because that is how people write it down.
  const deliveryMinor = Math.max(0, Math.round(Number(delivery.replace(/[^\d.]/g, '')) || 0) * 100);
  const total = itemsTotal + deliveryMinor;

  async function save() {
    if (saving) return;
    const items = priced
      .filter((entry) => entry.product)
      .map((entry) => ({ productSlug: entry.line.slug, qty: entry.line.qty }));

    if (!items.length) { setError('Add at least one piece.'); return; }

    setSaving(true); setError('');
    try {
      const order = await createOrder({
        customerName, phone, area, channel, items, note,
        deliveryMinor, dueDate,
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
      <button type="button" className="ad-btn ad-btn-primary" onClick={() => setOpen(true)}>
        <Plus size={14} style={{ verticalAlign: -2 }} /> New order
      </button>
    );
  }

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
          Area
          <input className="ad-input" value={area} placeholder="Lekki Phase 1"
            onChange={(event) => setArea(event.target.value)} />
        </label>
        <label>
          How they reached you
          <select className="ad-select" value={channel}
            onChange={(event) => setChannel(event.target.value as Order['channel'])}>
            {CHANNELS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select>
        </label>
      </div>

      <div className="row no-lines">
        <h3>Pieces</h3>
        {priced.map(({ line, product }) => (
          <div className="no-line" key={line.key}>
            <select
              className="ad-select"
              value={line.slug}
              aria-label="Piece"
              onChange={(event) => setLines((current) => current.map((entry) =>
                entry.key === line.key ? { ...entry, slug: event.target.value } : entry))}
            >
              {products.map((option) => (
                <option key={option.slug} value={option.slug}>
                  {option.name} · {option.sizeLabel}{option.status && option.status !== 'live' ? ` (${option.status}, not on the website)` : ''}
                </option>
              ))}
            </select>
            <input
              className="ad-input" type="number" min={1} max={99} value={line.qty} aria-label="Quantity"
              onChange={(event) => setLines((current) => current.map((entry) =>
                entry.key === line.key ? { ...entry, qty: Math.max(1, Number(event.target.value) || 1) } : entry))}
            />
            <span className="money">{product ? money(product.priceMinor * line.qty) : '—'}</span>
            {lines.length > 1 ? (
              <button type="button" className="ad-btn" aria-label="Remove this piece"
                onClick={() => setLines((current) => current.filter((entry) => entry.key !== line.key))}>
                <Trash2 size={14} />
              </button>
            ) : <span />}
          </div>
        ))}
        <button
          type="button" className="ad-btn"
          onClick={() => setLines((current) => [
            ...current,
            { key: Math.max(0, ...current.map((entry) => entry.key)) + 1, slug: products[0]?.slug ?? '', qty: 1 },
          ])}
        >
          <Plus size={14} style={{ verticalAlign: -2 }} /> Add another piece
        </button>
      </div>

      <div className="row no-grid">
        <label>
          Delivery, in naira
          <input className="ad-input" value={delivery} placeholder="0" inputMode="numeric"
            onChange={(event) => setDelivery(event.target.value)} />
        </label>
        <label>
          Promised for
          <input className="ad-input" type="date" value={dueDate}
            onChange={(event) => setDueDate(event.target.value)} />
        </label>
        <label className="no-wide">
          Note
          <input className="ad-input" value={note} placeholder="Anything the workshop or the driver needs to know"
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
