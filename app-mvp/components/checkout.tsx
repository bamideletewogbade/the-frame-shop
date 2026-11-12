'use client';

import { useEffect, useState } from 'react';
import { ArrowLeft, ChevronRight, Lock, MessageCircle } from '@/lib/icons';
import { Artwork } from '@/components/artwork';
import { SavedAddressPicker } from '@/components/saved-address-picker';
import { useAccount } from '@/components/account';
import { useCart } from '@/components/cart';
import { useCatalogue } from '@/components/catalogue';
import { money, soldOut } from '@/data/catalogue';
import { DEFAULT_SETTINGS, dayRange, matchZone, type Delivery, type Zone } from '@/data/settings';
import { rememberOrder } from '@/lib/device-orders';

const DEFAULT_WHATSAPP = '2348168572880';
const GUEST = 'tfs-guest';

export function Checkout({
  zones = [],
  delivery = DEFAULT_SETTINGS.delivery,
  shopAddress = '60 Shipeolu Street, Palmgrove, Lagos',
  whatsapp = DEFAULT_WHATSAPP,
}: {
  zones?: Zone[];
  delivery?: Delivery;
  shopAddress?: string;
  whatsapp?: string;
}) {
  const { customer, ready, ask } = useAccount();
  const { lines, clear, loaded, setOpen: openCart } = useCart();
  const { productBySlug } = useCatalogue();

  const [summaryOpen, setSummaryOpen] = useState(false);
  const [fulfilment, setFulfilment] = useState<'delivery' | 'collection'>('delivery');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [area, setArea] = useState('');
  const [address, setAddress] = useState('');
  const [note, setNote] = useState('');
  const [trap, setTrap] = useState('');
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState('');

  const rows = lines.flatMap((line) => {
    const product = productBySlug(line.slug);
    return product ? [{ ...line, product }] : [];
  });
  const subtotal = rows.reduce((sum, row) => sum + row.product.priceMinor * row.qty, 0);
  const matchedZone = fulfilment === 'delivery' ? matchZone(`${area} ${address}`, zones) : null;
  const deliveryMinor = fulfilment === 'collection' ? 0 : matchedZone ? matchedZone.feeMinor : 0;
  const total = subtotal + deliveryMinor;
  const count = rows.reduce((sum, row) => sum + row.qty, 0);
  const short = rows.some((row) => soldOut(row.product) || (!row.product.madeToOrder && typeof row.product.stock === 'number' && row.qty > row.product.stock));

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(GUEST) || '{}') as Record<string, string>;
      if (saved.name) setName(saved.name);
      if (saved.phone) setPhone(saved.phone);
      if (saved.email) setEmail(saved.email);
      if (saved.area) setArea(saved.area);
      if (saved.address) setAddress(saved.address);
    } catch {}
  }, []);

  useEffect(() => {
    if (customer?.phone) setPhone((current) => current || customer.phone);
    if (customer?.email) setEmail((current) => current || customer.email);
    if (customer?.area) setArea((current) => current || customer.area);
  }, [customer]);

  async function place(event: React.FormEvent) {
    event.preventDefault();
    if (busy || short) return;
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          items: rows.map((row) => ({ slug: row.slug, qty: row.qty })),
          name,
          phone,
          email: email.trim() || customer?.email || '',
          fulfilment,
          area: fulfilment === 'collection' ? 'Studio pickup' : area,
          address: fulfilment === 'collection' ? '' : address,
          note,
          website: trap,
        }),
      });
      const data = await response.json() as { error?: string; claimToken?: string; order?: { id: string; reference: string } };
      if (!response.ok || !data.order) { setError(data.error || 'The order did not go through. Please try again.'); setBusy(false); return; }

      const customerEmail = email.trim() || customer?.email || '';
      rememberOrder({
        claimToken: data.claimToken,
        id: data.order.id,
        reference: data.order.reference,
        placedAt: new Date().toISOString(),
        email: customerEmail,
        totalMinor: total,
      });
      try {
        localStorage.setItem(GUEST, JSON.stringify({
          name: name || customer?.name || '',
          phone,
          email: customerEmail,
          area,
          address,
        }));
      } catch {}
      setLeaving(true);
      clear();
      window.location.href = `/pay/${data.order.id}?placed=1`;
    } catch {
      setError('We could not reach the shop. Check your connection and try again.');
      setBusy(false);
    }
  }

  if (leaving) {
    return <div className="ck-wait"><Lock size={18} /> Order placed. Opening secure payment…</div>;
  }

  if (!loaded || !ready) return <div className="ck-wait">Loading your cart…</div>;

  if (!rows.length) {
    return (
      <div className="ck-empty">
        <p>Your cart is empty.</p>
        <a className="btn btn-solid" href="/shop">Browse frames</a>
      </div>
    );
  }

  const deliveryLabel = fulfilment === 'collection'
    ? 'Free (Studio pickup)'
    : matchedZone
      ? `${money(matchedZone.feeMinor)}${matchedZone.days ? ` · ${matchedZone.days}` : ''}`
      : 'Confirmed for your area';

  const summary = (
    <div className="ck-summary">
      <ul>
        {rows.map((row) => {
          const maxStock = !row.product.madeToOrder && typeof row.product.stock === 'number' ? row.product.stock : null;
          return (
            <li key={row.slug}>
              <span className="ck-thumb">
                <Artwork src={row.product.image} alt="" ratio="1 / 1" shape={row.product.dims.shape} />
                <b>{row.qty}</b>
              </span>
              <span className="ck-item">
                <strong>{row.product.name}</strong>
                <small>{row.product.sizeLabel} · {row.product.finish}</small>
                {soldOut(row.product) || (maxStock !== null && row.qty > maxStock)
                  ? <small className="stock-note is-out">{soldOut(row.product) ? 'Sold out' : `Only ${maxStock} left`}</small> : null}
              </span>
              <span className="price">{money(row.product.priceMinor * row.qty)}</span>
            </li>
          );
        })}
      </ul>
      <div className="ck-lines">
        <div><span>Subtotal</span><span>{money(subtotal)}</span></div>
        <div><span>{fulfilment === 'collection' ? 'Pickup' : 'Delivery'}</span><span className="muted">{deliveryLabel}</span></div>
        <div className="ck-total"><span>Total</span><b>{money(total)}</b></div>
      </div>
      <div className="ck-edits">
        <button type="button" className="ck-edit" onClick={() => openCart(true)}>Edit cart</button>
        <a className="ck-edit" href="/shop">Add more pieces</a>
      </div>
    </div>
  );

  const signedIn = Boolean(customer);
  const canSubmit = !busy && !short && phone.trim() && (fulfilment === 'collection' || area.trim()) && (signedIn || name.trim()) && (signedIn || email.trim());

  return (
    <div className="ck">
      <button type="button" className="ck-toggle" aria-expanded={summaryOpen} onClick={() => setSummaryOpen((value) => !value)}>
        <span>Order summary<span className="ck-toggle-count"> · {count} piece{count === 1 ? '' : 's'}</span></span>
        <b>{money(total)}</b>
        <ChevronRight size={16} className={summaryOpen ? 'is-open' : ''} />
      </button>
      {summaryOpen ? <div className="ck-summary-phone">{summary}</div> : null}

      <div className="ck-main">
        <form className="ck-form" onSubmit={place}>
          {signedIn ? (
            <p className="ck-who">Signed in as <b>{customer!.name}</b> ({customer!.email})</p>
          ) : (
            <p className="ck-who">
              Checking out as a guest ·{' '}
              <button type="button" className="co-link" onClick={() => ask('/checkout')}>Sign in</button>
            </p>
          )}

          <fieldset>
            <legend>Contact details</legend>
            {!signedIn ? (
              <label>Full name
                <input className="acc-input" required value={name} autoComplete="name" placeholder="Amaka Obi" onChange={(event) => setName(event.target.value)} />
              </label>
            ) : null}
            <div className="ck-row-2">
              <label>Phone (WhatsApp)
                <input className="acc-input" required value={phone} inputMode="tel" autoComplete="tel" placeholder="0803 123 4567" onChange={(event) => setPhone(event.target.value)} />
              </label>
              {!signedIn ? (
                <label><span>Email <span className="co-opt">(for receipt)</span></span>
                  <input className="acc-input" type="email" required value={email} inputMode="email" autoComplete="email" placeholder="you@example.com" onChange={(event) => setEmail(event.target.value)} />
                </label>
              ) : null}
            </div>
          </fieldset>

          <fieldset>
            <legend>How should we get this to you?</legend>
            <div className="cf-choices is-two" role="radiogroup" aria-label="Delivery or pickup">
              <button type="button" role="radio" aria-checked={fulfilment === 'delivery'} aria-pressed={fulfilment === 'delivery'} onClick={() => setFulfilment('delivery')}>
                <b>Deliver to me</b>
                <small>Lagos in {dayRange(delivery.lagosMin, delivery.lagosMax)} working days, nationwide in {dayRange(delivery.nationwideMin, delivery.nationwideMax)}</small>
              </button>
              <button type="button" role="radio" aria-checked={fulfilment === 'collection'} aria-pressed={fulfilment === 'collection'} onClick={() => setFulfilment('collection')}>
                <b>Pick up at studio</b>
                <small>{shopAddress}</small>
              </button>
            </div>

            {fulfilment === 'delivery' ? (
              <>
                <SavedAddressPicker onChoose={(a) => {
                  setArea(a.area);
                  setAddress(a.address);
                  if (a.phone) setPhone(a.phone);
                }} />
                <label>Area or town
                  <input className="acc-input" required value={area} autoComplete="address-level2" placeholder="e.g. Lekki Phase 1, Ikeja, Yaba" onChange={(event) => setArea(event.target.value)} />
                  {matchedZone ? (
                    <small className="ck-zone-match">Matched {matchedZone.name} delivery: <b>{money(matchedZone.feeMinor)}</b>{matchedZone.days ? ` (${matchedZone.days})` : ''}</small>
                  ) : null}
                </label>
                <label><span>Street address or landmark <span className="co-opt">(optional)</span></span>
                  <input className="acc-input" value={address} autoComplete="street-address" placeholder="House number, street or landmark" onChange={(event) => setAddress(event.target.value)} />
                </label>
              </>
            ) : null}

            <label><span>Order note <span className="co-opt">(optional)</span></span>
              <input className="acc-input" value={note} placeholder="Gate code, delivery time, gift note" onChange={(event) => setNote(event.target.value)} />
            </label>
          </fieldset>

          <input className="co-trap" tabIndex={-1} autoComplete="off" aria-hidden="true" value={trap} onChange={(event) => setTrap(event.target.value)} name="website" />

          {error ? <p className="acc-error" role="alert">{error}</p> : null}
          {short ? <p className="acc-error" role="alert">An item in your cart has fewer left in stock. <button type="button" className="co-link" onClick={() => openCart(true)}>Edit cart</button> to continue.</p> : null}

          <button type="submit" className="btn btn-solid ck-go" disabled={!canSubmit}>
            <Lock size={16} /> {busy ? 'Placing order…' : <><span className="ck-go-long">Continue to payment</span><span className="ck-go-short">Pay</span> · {money(total)}</>}
          </button>
          <p className="ck-note">Pay securely by card or bank transfer on the next screen.</p>
        </form>

        <div className="ck-foot">
          <a href="/shop"><ArrowLeft size={14} /> Back to shop</a>
          <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noreferrer"><MessageCircle size={14} /> Need help? WhatsApp us</a>
        </div>
      </div>

      <aside className="ck-side" aria-label="Order summary">
        <h2>Order summary</h2>
        {summary}
      </aside>
    </div>
  );
}
