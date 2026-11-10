'use client';

import { useEffect, useState } from 'react';
import { ArrowLeft, ChevronRight, Lock, MessageCircle, UserRound } from '@/lib/icons';
import { Artwork } from '@/components/artwork';
import { SavedAddressPicker } from '@/components/saved-address-picker';
import { useAccount } from '@/components/account';
import { useCart } from '@/components/cart';
import { useCatalogue } from '@/components/catalogue';
import { money, soldOut } from '@/data/catalogue';
import { rememberOrder } from '@/lib/device-orders';

const WHATSAPP = '2348168572880';
const GUEST = 'tfs-guest';

/**
 * Checkout, in two short steps.
 *
 *   1. Who is ordering: as a guest (no account, the quick way) or signed in.
 *      Somebody already signed in skips straight to step 2.
 *   2. Contact and delivery, then "Place order and pay", which saves the order
 *      and goes to its payment page (a down payment or the full amount).
 *
 * The order summary sits beside the form on a wide screen, and folds into a
 * "Show order summary" bar above it on a phone.
 */
export function Checkout() {
  const { customer, ready, ask } = useAccount();
  const { lines, clear, loaded, setOpen: openCart } = useCart();
  const { productBySlug } = useCatalogue();

  const [mode, setMode] = useState<'choose' | 'guest'>('choose');
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [area, setArea] = useState('');
  const [note, setNote] = useState('');
  const [trap, setTrap] = useState('');
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState('');

  const rows = lines.flatMap((line) => {
    const product = productBySlug(line.slug);
    return product ? [{ ...line, product }] : [];
  });
  const total = rows.reduce((sum, row) => sum + row.product.priceMinor * row.qty, 0);
  const count = rows.reduce((sum, row) => sum + row.qty, 0);
  const short = rows.some((row) => soldOut(row.product) || (typeof row.product.stock === 'number' && row.qty > row.product.stock));

  // A returning guest's details, kept on this device only, so nothing is typed
  // twice; and if they checked out as a guest before, skip the question.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(GUEST) || '{}') as Record<string, string>;
      if (saved.name) setName(saved.name);
      if (saved.phone) setPhone(saved.phone);
      if (saved.email) setEmail(saved.email);
      if (saved.area) setArea(saved.area);
      if (saved.name && saved.phone) setMode('guest');
    } catch {}
  }, []);
  useEffect(() => { if (customer?.phone) setPhone((current) => current || customer.phone); }, [customer]);

  async function place(event: React.FormEvent) {
    event.preventDefault();
    if (busy || short) return;
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ items: rows.map((row) => ({ slug: row.slug, qty: row.qty })), name, phone, area, note, website: trap }),
      });
      const data = await response.json() as { error?: string; claimToken?: string; order?: { id: string; reference: string } };
      if (!response.ok || !data.order) { setError(data.error || 'The order did not go through. Please try again.'); setBusy(false); return; }

      rememberOrder({ claimToken: data.claimToken, id: data.order.id, reference: data.order.reference, placedAt: new Date().toISOString(), email: email.trim() || customer?.email, totalMinor: total });
      if (!customer) {
        try { localStorage.setItem(GUEST, JSON.stringify({ name, phone, email, area })); } catch {}
      }
      setLeaving(true);
      clear();
      window.location.href = `/pay/${data.order.id}?placed=1`;
    } catch {
      setError('We could not reach the shop. Check your connection and try again.');
      setBusy(false);
    }
  }

  if (leaving) {
    return <div className="ck-wait"><Lock size={18} /> Order placed. Taking you to payment…</div>;
  }

  if (!loaded || !ready) return <div className="ck-wait">Loading your cart…</div>;

  if (!rows.length) {
    return (
      <div className="ck-empty">
        <p>Your cart is empty, so there is nothing to check out yet.</p>
        <a className="btn btn-solid" href="/shop">Browse the shop</a>
      </div>
    );
  }

  const summary = (
    <div className="ck-summary">
      <ul>
        {rows.map((row) => (
          <li key={row.slug}>
            <span className="ck-thumb">
              <Artwork src={row.product.image} alt="" ratio="1 / 1" shape={row.product.dims.shape} />
              <b>{row.qty}</b>
            </span>
            <span className="ck-item">
              <strong>{row.product.name}</strong>
              <small>{row.product.sizeLabel} · {row.product.finish}</small>
              {soldOut(row.product) || (typeof row.product.stock === 'number' && row.qty > row.product.stock)
                ? <small className="stock-note is-out">{soldOut(row.product) ? 'Sold out' : `Only ${row.product.stock} left`}</small> : null}
            </span>
            <span className="price">{money(row.product.priceMinor * row.qty)}</span>
          </li>
        ))}
      </ul>
      <div className="ck-lines">
        <div><span>Delivery</span><span className="muted">Confirmed for your area</span></div>
        <div className="ck-total"><span>Total before delivery</span><b>{money(total)}</b></div>
      </div>
      {/* Opens the cart, where quantities change; /shop could only add. */}
      <div className="ck-edits">
        <button type="button" className="ck-edit" onClick={() => openCart(true)}>Change quantities</button>
        <a className="ck-edit" href="/shop">Add more pieces</a>
      </div>
    </div>
  );

  const signedIn = Boolean(customer);
  const step = !ready ? 'wait' : signedIn || mode === 'guest' ? 'details' : 'choose';

  return (
    <div className="ck">
      {/* On a phone the summary folds into a bar above the form. */}
      <button type="button" className="ck-toggle" aria-expanded={summaryOpen} onClick={() => setSummaryOpen((value) => !value)}>
        <span>{summaryOpen ? 'Hide' : 'Show'} order summary · {count} piece{count === 1 ? '' : 's'}</span>
        <b>{money(total)}</b>
        <ChevronRight size={16} className={summaryOpen ? 'is-open' : ''} />
      </button>
      {summaryOpen ? <div className="ck-summary-phone">{summary}</div> : null}

      <div className="ck-main">
        <ol className="ck-steps" aria-label="Checkout steps">
          <li className={step === 'choose' || step === 'wait' ? 'is-now' : 'is-done'}>You</li>
          <li className={step === 'details' ? 'is-now' : ''}>Delivery</li>
          <li>Payment</li>
        </ol>

        {step === 'wait' ? <p className="muted">One moment…</p> : null}

        {step === 'choose' ? (
          <section className="ck-choose" aria-label="How would you like to check out?">
            <h2>How would you like to check out?</h2>
            <button type="button" className="ck-option is-main" onClick={() => setMode('guest')}>
              <span><b>Continue as a guest</b><small>No account needed. Just your name, phone and delivery area.</small></span>
              <ChevronRight size={18} />
            </button>
            <button type="button" className="ck-option" onClick={() => ask('/checkout')}>
              <UserRound size={18} />
              <span><b>Sign in or create an account</b><small>Your details filled in, and your orders on any device.</small></span>
              <ChevronRight size={18} />
            </button>
          </section>
        ) : null}

        {step === 'details' ? (
          <form className="ck-form" onSubmit={place}>
            {signedIn ? (
              <p className="ck-who">Ordering as <b>{customer!.name}</b> · {customer!.email}</p>
            ) : (
              <p className="ck-who">
                Checking out as a guest.{' '}
                <button type="button" className="co-link" onClick={() => setMode('choose')}>Change</button>
              </p>
            )}

            <fieldset>
              <legend>Contact</legend>
              {!signedIn ? (
                <label>Full name
                  <input className="acc-input" required value={name} autoComplete="name" placeholder="Amaka Obi" onChange={(event) => setName(event.target.value)} />
                </label>
              ) : null}
              <label>Phone number
                <input className="acc-input" required value={phone} inputMode="tel" autoComplete="tel" placeholder="08031234567" onChange={(event) => setPhone(event.target.value)} />
                <small>The shop confirms delivery on this number, usually on WhatsApp.</small>
              </label>
              {!signedIn ? (
                <label><span>Email <span className="co-opt">(optional, for your payment receipt)</span></span>
                  <input className="acc-input" type="email" value={email} inputMode="email" autoComplete="email" placeholder="you@example.com" onChange={(event) => setEmail(event.target.value)} />
                </label>
              ) : null}
            </fieldset>

            <fieldset>
              <legend>Delivery</legend>
              <SavedAddressPicker onChoose={(a) => { setArea(a.area); setPhone(a.phone); setNote(`Deliver to ${a.recipient}: ${a.address}`); }} />
              <label>Area or town
                <input className="acc-input" required value={area} autoComplete="address-level2" placeholder="Lekki Phase 1, Lagos" onChange={(event) => setArea(event.target.value)} />
                <small>Lagos in 2 to 4 days. Elsewhere in Nigeria is quoted before anything is sent.</small>
              </label>
              <label><span>Anything we should know? <span className="co-opt">(optional)</span></span>
                <input className="acc-input" value={note} placeholder="Gate code, best time to deliver, a gift…" onChange={(event) => setNote(event.target.value)} />
              </label>
            </fieldset>

            <input className="co-trap" tabIndex={-1} autoComplete="off" aria-hidden="true" value={trap} onChange={(event) => setTrap(event.target.value)} name="website" />

            {error ? <p className="acc-error" role="alert">{error}</p> : null}
            {short ? <p className="acc-error" role="alert">Something in your cart has sold out or has fewer left. <button type="button" className="co-link" onClick={() => openCart(true)}>Adjust your cart</button> to continue.</p> : null}

            <button type="submit" className="btn btn-solid ck-go"
              disabled={busy || short || !phone.trim() || !area.trim() || (!signedIn && !name.trim())}>
              <Lock size={16} /> {busy ? 'Placing your order…' : `Place order and pay · ${money(total)}`}
            </button>
            <p className="ck-note">Next you choose a down payment or the full amount, by card or transfer. Nothing is charged until then.</p>
          </form>
        ) : null}

        <div className="ck-foot">
          <a href="/shop"><ArrowLeft size={14} /> Back to the shop</a>
          <a href={`https://wa.me/${WHATSAPP}`} target="_blank" rel="noreferrer"><MessageCircle size={14} /> Questions? WhatsApp us</a>
        </div>
      </div>

      <aside className="ck-side" aria-label="Order summary">
        <h2>Order summary</h2>
        {summary}
      </aside>
    </div>
  );
}
