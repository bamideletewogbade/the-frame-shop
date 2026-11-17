'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, MessageCircle, Minus, Plus } from '@/lib/icons';
import { SavedAddressPicker } from '@/components/saved-address-picker';
import { useAccount } from '@/components/account';
import { PayNow } from '@/components/pay-now';
import { rememberOrder } from '@/lib/device-orders';
import { money } from '@/data/catalogue';
import { DEFAULT_SETTINGS, dayRange, matchZone, type Delivery, type Zone } from '@/data/settings';
import { customLabel, offeredSizes, priceCustom, sellsCanvas, sizeName, usesTable, type CustomPricing } from '@/data/custom-frame';
import { galleryPreviewUrl, isLandscape, printsSharp, sharpLimit, type GalleryImage } from '@/data/gallery';

const WHATSAPP = '2348168572880';
/** Size buttons shown before "All sizes" is opened. */
const FIRST_SIZES = 7;

type Placed = { id: string; reference: string; whatsapp: string };

export function CustomFrame({
  pricing,
  zones = [],
  delivery = DEFAULT_SETTINGS.delivery,
  shopAddress = '60 Shipeolu Street, Palmgrove, Lagos',
  whatsapp = WHATSAPP,
  gallery = [],
  initialImage = '',
}: {
  pricing: CustomPricing;
  zones?: Zone[];
  delivery?: Delivery;
  shopAddress?: string;
  whatsapp?: string;
  /** The shop's image collection (or the samples); customers pick the picture to print from it. */
  gallery?: GalleryImage[];
  /** A collection picture chosen before arriving, from /custom?image=… */
  initialImage?: string;
}) {
  const { customer, ready, ask } = useAccount();

  // print: we print and frame. canvas: print only, on canvas, not framed.
  const [kind, setKind] = useState<'print' | 'canvas'>('print');
  const canvas = kind === 'canvas';
  const canvasOnline = sellsCanvas(pricing);
  const sizeList = useMemo(() => offeredSizes(pricing, canvas), [pricing, canvas]);
  const [preset, setPreset] = useState<number | 'own'>(Math.min(1, sizeList.length - 1));
  const firstPick = gallery.find((image) => image.id === initialImage);
  const [landscape, setLandscape] = useState(firstPick ? isLandscape(firstPick) : false);
  const [ownW, setOwnW] = useState('12');
  const [ownH, setOwnH] = useState('16');
  const [qty, setQty] = useState(1);
  // A long price list starts with the sizes most people order; the rest open on request.
  const [allSizes, setAllSizes] = useState(false);

  // The picture is one from the shop's collection, framed or print only.
  // Customers uploading their own photo is switched off for now.
  const [pickedId, setPickedId] = useState(firstPick?.id ?? '');
  const [shelf, setShelf] = useState('all');
  const picked = gallery.find((image) => image.id === pickedId);
  const shelves = useMemo(() => [...new Set(gallery.map((image) => image.category).filter(Boolean))], [gallery]);

  const [ordering, setOrdering] = useState(false);
  const [fulfilment, setFulfilment] = useState<'delivery' | 'collection'>('delivery');
  const [area, setArea] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [placed, setPlaced] = useState<Placed | null>(null);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [trap, setTrap] = useState('');

  useEffect(() => {
    if (customer?.phone) setPhone((current) => current || customer.phone);
    if (customer?.email) setEmail((current) => current || customer.email);
    if (customer?.area) setArea((current) => current || customer.area);
  }, [customer]);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('tfs-guest') || '{}') as Record<string, string>;
      if (saved.name) setName(saved.name);
      if (saved.phone) setPhone((current) => current || saved.phone);
      if (saved.email) setEmail(saved.email);
      if (saved.area) setArea(saved.area);
      if (saved.address) setAddress(saved.address);
    } catch {}
  }, []);

  // The floating WhatsApp/chat button lifts only while the price bar is
  // actually low on the screen (pinned there on a phone), and by exactly the
  // bar's height. A fixed lift left it hanging mid-screen everywhere else.
  const totalRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const bar = totalRef.current;
    if (!bar) return;
    const body = document.body;
    let frame = 0;
    const update = () => {
      frame = 0;
      const rect = bar.getBoundingClientRect();
      const vh = window.innerHeight;
      const overlaps = rect.height > 0 && rect.top < vh && rect.bottom > vh - 76;
      if (overlaps) {
        body.style.setProperty('--float-lift', `${Math.round(vh - rect.top + 12)}px`);
        body.classList.add('float-lift');
      } else {
        body.classList.remove('float-lift');
      }
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    const resize = new ResizeObserver(schedule);
    resize.observe(bar);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      resize.disconnect();
      body.classList.remove('float-lift');
      body.style.removeProperty('--float-lift');
    };
  }, []);

  const [baseW, baseH] = preset === 'own'
    ? [Number(ownW) || 0, Number(ownH) || 0]
    : sizeList[preset] ?? sizeList[0] ?? [0, 0];
  const width = preset !== 'own' && landscape ? baseH : baseW;
  const height = preset !== 'own' && landscape ? baseW : baseH;
  // A collection picture only prints sharply up to its pixel size; bigger sizes are switched off.
  const tooBig = (w: number, h: number) => Boolean(picked && !printsSharp(picked, w, h));
  const blurry = tooBig(width, height);
  const limit = picked ? sharpLimit(picked) : null;

  const price = useMemo(
    () => priceCustom(pricing, { width, height, print: true, canvas, qty }),
    [pricing, width, height, canvas, qty],
  );
  const listed = usesTable(pricing);
  // The price on each size button, for the option already chosen,
  // so the customer can see what a step up costs before tapping it.
  const sizePrices = useMemo(() => sizeList.map(([w, h]) => {
    const result = priceCustom(pricing, { width: w, height: h, print: true, canvas, qty: 1 });
    return result.ok ? result.unitMinor : 0;
  }), [pricing, sizeList, canvas]);
  const matchedZone = fulfilment === 'delivery' ? matchZone(`${area} ${address}`, zones) : null;
  const deliveryMinor = fulfilment === 'collection' ? 0 : matchedZone ? matchedZone.feeMinor : 0;
  const grandTotal = price.ok ? price.totalMinor + deliveryMinor : 0;

  function chooseKind(next: 'print' | 'canvas') {
    if (next === kind) return;
    if (preset !== 'own') {
      const nextList = offeredSizes(pricing, next === 'canvas');
      const [w, h] = sizeList[preset] ?? [0, 0];
      const same = nextList.findIndex(([a, b]) => a === w && b === h);
      setPreset(same >= 0 ? same : Math.min(1, Math.max(0, nextList.length - 1)));
    }
    setKind(next);
  }

  function pickImage(image: GalleryImage) {
    setPickedId(image.id);
    if (preset === 'own') return;
    setLandscape(isLandscape(image));
    // Keep the size if it prints sharply; otherwise step down to the biggest one that does.
    const [w, h] = sizeList[preset] ?? [0, 0];
    if (!printsSharp(image, w, h)) {
      const fits = sizeList.map(([a, b], index) => ({ index, area: a * b, ok: printsSharp(image, a, b) })).filter((entry) => entry.ok);
      if (fits.length) setPreset(fits.sort((x, y) => y.area - x.area)[0].index);
    }
  }

  async function place() {
    if (!price.ok || busy || blurry || !picked) return;
    setBusy(true); setError('');
    try {
      const customerEmail = email.trim() || customer?.email || '';
      const response = await fetch('/api/custom', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          width,
          height,
          print: true,
          canvas,
          qty,
          galleryId: picked.id,
          fulfilment,
          area: fulfilment === 'collection' ? 'Studio pickup' : area,
          address: fulfilment === 'collection' ? '' : address,
          phone,
          email: customerEmail,
          note,
          name,
          website: trap,
        }),
      });
      const body = await response.json() as { error?: string; claimToken?: string; order?: { id: string; reference: string }; whatsapp?: string };
      if (!response.ok || !body.order) { setError(body.error || 'The order did not go through. Try again, or order on WhatsApp.'); return; }
      setPlaced({ id: body.order.id, reference: body.order.reference, whatsapp: body.whatsapp ?? '' });
      rememberOrder({
        claimToken: body.claimToken,
        id: body.order.id,
        reference: body.order.reference,
        placedAt: new Date().toISOString(),
        email: customerEmail,
        totalMinor: grandTotal,
      });
      try {
        localStorage.setItem('tfs-guest', JSON.stringify({
          name: name || customer?.name || '',
          phone,
          email: customerEmail,
          area,
          address,
        }));
      } catch {}
      window.location.href = `/pay/${body.order.id}?placed=1`;
    } catch {
      setError('The order did not go through. Try again, or order on WhatsApp.');
    } finally {
      setBusy(false);
    }
  }

  const pictureNote = picked ? `, picture "${picked.title}" from your collection` : '';
  const summary = canvas
    ? `${qty} × print only (no frame), ${customLabel({ width, height, print: true, canvas })}${pictureNote}`
    : `${qty} × print & frame, ${customLabel({ width, height, print: true })}${pictureNote}`;
  const confirmLink = `https://wa.me/${whatsapp}?text=${encodeURIComponent([
    canvas ? 'Hello! I would like to confirm a print-only order (no frame).' : 'Hello! I would like to confirm a print and frame order.',
    summary,
    price.ok ? `${canvas ? 'Print' : 'Frame'} total: ${money(price.totalMinor)} (delivery to be confirmed).` : 'Please confirm the price for this size.',
    picked ? `Picture: "${picked.title}" from your collection.` : 'I have not chosen a picture yet.',
    'Please confirm the details, final price and turnaround before we proceed.',
  ].join('\n'))}`;

  if (!pricing.enabled) {
    return (
      <div className="shop-empty">
        <p><b>Custom framing is taken on WhatsApp at the moment.</b> Send your photo and desired size and we will price it right away.</p>
        <a className="btn btn-solid" href={`https://wa.me/${whatsapp}`} target="_blank" rel="noreferrer"><MessageCircle size={16} /> Message on WhatsApp</a>
      </div>
    );
  }

  if (placed) {
    return (
      <div className="cf-done" role="status">
        <span className="cf-done-tick"><Check size={22} /></span>
        <h2>Order {placed.reference} saved</h2>
        <p>Continue to secure checkout to pay in full.</p>
        <PayNow orderId={placed.id} label="Pay now" />
        <a className="btn btn-line" href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(placed.whatsapp)}`} target="_blank" rel="noreferrer">
          <MessageCircle size={16} /> Message on WhatsApp
        </a>
        <a className="btn btn-line" href="/account">View your orders</a>
      </div>
    );
  }

  return (
    <div className="cf is-single">
      <div className="cf-form">
        <fieldset className="cf-step">
          <legend><span>1</span> What are we making?</legend>
          <div className="cf-choices is-two is-compact">
            <button type="button" aria-pressed={kind === 'print'} onClick={() => chooseKind('print')}>
              <b>Print &amp; frame</b><small>We print the picture and frame it</small>
            </button>
            {canvasOnline ? (
              <button type="button" aria-pressed={canvas} onClick={() => chooseKind('canvas')}>
                <b>Print only</b><small>Printed on canvas, no frame</small>
              </button>
            ) : (
              // Until print-only prices are entered in the Framing studio, it is priced by chat.
              <a className="cf-choice-link" href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(`Hello! I would like a print only, without a frame${preset === 'own' || !width ? '' : `, ${width} x ${height} inches`}. How much is it?`)}`} target="_blank" rel="noreferrer">
                <b>Print only</b><small>No frame · Get the price on WhatsApp</small>
              </a>
            )}
          </div>

        </fieldset>

        <fieldset className="cf-step">
          <legend><span>2</span> Choose a picture</legend>
          {gallery.length ? (
            <div className="cf-shelf">
              {shelves.length > 1 ? (
                <div className="cf-shelf-tabs" role="group" aria-label="Collection category">
                  {['all', ...shelves].map((name) => (
                    <button type="button" key={name} aria-pressed={shelf === name} onClick={() => setShelf(name)}>{name === 'all' ? 'All' : name}</button>
                  ))}
                </div>
              ) : null}
              <ul className="cf-shelf-grid">
                {gallery.filter((image) => shelf === 'all' || image.category === shelf).map((image) => (
                  <li key={image.id}>
                    <button type="button" aria-pressed={pickedId === image.id} onClick={() => pickImage(image)} aria-label={image.title}>
                      <img src={galleryPreviewUrl(image.id)} alt="" loading="lazy" />
                      {pickedId === image.id ? <span className="cf-shelf-tick" aria-hidden="true"><Check size={14} /></span> : null}
                    </button>
                  </li>
                ))}
              </ul>
              <p className="cf-shelf-note" aria-live="polite">
                {picked && limit
                  ? <><b>{picked.title}</b> · prints sharp up to {limit.width} × {limit.height}"</>
                  : 'Tap a picture to choose it.'}
              </p>
            </div>
          ) : (
            <p className="cf-shelf-note">Our pictures are being added. <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noreferrer">Message us on WhatsApp</a> to order.</p>
          )}
        </fieldset>

        <fieldset className="cf-step">
          <legend><span>3</span> Size (in inches)</legend>
          <div className="cf-choices is-sizes">
            {sizeList.map(([w, h], index) => (allSizes || index < FIRST_SIZES || preset === index) && (
              <button type="button" key={`${w}x${h}`} aria-pressed={preset === index} disabled={tooBig(w, h)}
                title={tooBig(w, h) ? 'This picture is not sharp enough to print this big' : undefined} onClick={() => setPreset(index)}>
                <b>{landscape ? `${h} × ${w}"` : `${w} × ${h}"`}</b>
                <small>{tooBig(w, h) ? 'Too big for this picture' : sizePrices[index] ? money(sizePrices[index]) : 'Ask us'}</small>
              </button>
            ))}
            {sizeList.length > FIRST_SIZES ? (
              <button type="button" className="is-own" aria-expanded={allSizes} onClick={() => setAllSizes((open) => !open)}>
                {allSizes ? 'Fewer sizes' : `All ${sizeList.length} sizes`}
              </button>
            ) : null}
            <button type="button" className="is-own" aria-pressed={preset === 'own'} onClick={() => {
              if (preset !== 'own') {
                setOwnW(String(width || 12));
                setOwnH(String(height || 16));
              }
              setPreset('own');
            }}>My own size</button>
          </div>
          {preset === 'own' ? (<>
            <div className="cf-own">
              <label>Width (in)<input className="acc-input" inputMode="decimal" value={ownW} placeholder="16" onChange={(event) => setOwnW(event.target.value.replace(/[^\d.]/g, ''))} /></label>
              <span>×</span>
              <label>Height (in)<input className="acc-input" inputMode="decimal" value={ownH} placeholder="20" onChange={(event) => setOwnH(event.target.value.replace(/[^\d.]/g, ''))} /></label>
            </div>
            {price.ok && price.upsized && price.size ? (
              <p className="cf-own-note">Priced as our {sizeName(price.size).replace(' x ', ' × ')}" size, the next one up. We make it to your exact size.</p>
            ) : null}
          </>) : (
            <button type="button" className="cf-turn" onClick={() => setLandscape((value) => !value)}>
              Orientation: <b>{landscape ? 'Landscape (horizontal)' : 'Portrait (vertical)'}</b> · Switch
            </button>
          )}
          {blurry && limit ? (
            <p className="cf-err" role="alert">This picture prints sharply up to {limit.width} × {limit.height}". Choose a smaller size, or message us about a bigger one.</p>
          ) : null}
        </fieldset>

        <div className="cf-qty-row">
          <span id="cf-qty-label">How many?</span>
          <div className="cf-qty" role="group" aria-labelledby="cf-qty-label">
            <button type="button" aria-label="One fewer" onClick={() => setQty((value) => Math.max(1, value - 1))}><Minus size={16} /></button>
            <output aria-live="polite">{qty}</output>
            <button type="button" aria-label="One more" onClick={() => setQty((value) => Math.min(20, value + 1))}><Plus size={16} /></button>
          </div>
        </div>

        <div ref={totalRef} className={ordering ? 'cf-total is-ordering' : 'cf-total'}>
          <div>
            {price.ok ? (
              <>
                <strong>{money(grandTotal)}</strong>
                <small className="cf-total-what">
                  {qty > 1 ? `${money(price.unitMinor)} each · ` : ''}
                  {canvas ? 'Print only, no frame' : 'Print & frame'}
                  {deliveryMinor > 0 ? ` · Includes ${money(deliveryMinor)} delivery` : ''}
                </small>
                <small><span className="cf-ready-long">Ready in ~{pricing.leadDays} working days.</span><span className="cf-ready-short">Ready in ~{pricing.leadDays} days</span></small>
              </>
            ) : <small className="cf-err">{price.error}</small>}
          </div>
          {!ordering ? (
            <button type="button" className="btn btn-solid" disabled={!price.ok || blurry || !picked} title={picked ? undefined : 'Choose a picture first'} onClick={() => {
              setOrdering(true);
              window.setTimeout(() => document.querySelector('.cf-checkout')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
            }}>
              <span className="cf-cta-long">Continue to checkout</span><span className="cf-cta-short">Checkout</span>
            </button>
          ) : (
            <button type="button" className="btn btn-line" onClick={() => setOrdering(false)}>
              Hide checkout
            </button>
          )}
        </div>


        {ordering ? (
          <form className="cf-checkout" onSubmit={(event) => { event.preventDefault(); void place(); }}>
            {!ready ? null : (
              <>
                <div className="cf-checkout-head">
                  <h3>Delivery &amp; contact</h3>
                  {customer ? (
                    <small>Signed in as <b>{customer.name}</b></small>
                  ) : (
                    <small>Checking out as guest · <button type="button" className="co-link" onClick={() => ask()}>Sign in</button></small>
                  )}
                </div>


                {!customer ? (
                  <label>Full name
                    <input className="acc-input" required value={name} autoComplete="name" placeholder="Amaka Obi" onChange={(event) => setName(event.target.value)} />
                  </label>
                ) : null}

                <div className="ck-row-2">
                  <label>Phone (WhatsApp)
                    <input className="acc-input" required value={phone} inputMode="tel" placeholder="0803 123 4567" onChange={(event) => setPhone(event.target.value)} />
                  </label>
                  {!customer ? (
                    <label><span>Email <span className="muted">(for receipt)</span></span>
                      <input className="acc-input" type="email" required inputMode="email" autoComplete="email" value={email} placeholder="you@example.com" onChange={(event) => setEmail(event.target.value)} />
                    </label>
                  ) : null}
                </div>

                <div className="cf-choices is-two" role="radiogroup" aria-label="Delivery or pickup">
                  <button type="button" role="radio" aria-checked={fulfilment === 'delivery'} aria-pressed={fulfilment === 'delivery'} onClick={() => setFulfilment('delivery')}>
                    <b>Deliver to me</b><small>Lagos in {dayRange(delivery.lagosMin, delivery.lagosMax)} working days, nationwide in {dayRange(delivery.nationwideMin, delivery.nationwideMax)}, once it is made</small>
                  </button>
                  <button type="button" role="radio" aria-checked={fulfilment === 'collection'} aria-pressed={fulfilment === 'collection'} onClick={() => setFulfilment('collection')}>
                    <b>Pick up at studio</b><small>{shopAddress}</small>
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
                      <input className="acc-input" required value={area} placeholder="e.g. Lekki Phase 1, Ikeja, Yaba" onChange={(event) => setArea(event.target.value)} />
                      {matchedZone ? (
                        <small className="ck-zone-match">Matched {matchedZone.name} delivery: <b>{money(matchedZone.feeMinor)}</b>{matchedZone.days ? ` (${matchedZone.days})` : ''}</small>
                      ) : null}
                    </label>
                    <label><span>Street address or landmark <span className="muted">(optional)</span></span>
                      <input className="acc-input" value={address} placeholder="House number, street or landmark" onChange={(event) => setAddress(event.target.value)} />
                    </label>
                  </>
                ) : null}

                <label><span>Order note <span className="muted">(optional)</span></span>
                  <input className="acc-input" value={note} placeholder="Date needed, gift note…" onChange={(event) => setNote(event.target.value)} />
                </label>

                <input className="co-trap" tabIndex={-1} autoComplete="off" aria-hidden="true" value={trap} onChange={(event) => setTrap(event.target.value)} name="website" />
                {error ? <p className="cf-err" role="alert">{error}</p> : null}

                <button type="submit" className="btn btn-solid"
                  disabled={busy || !picked || !price.ok || (fulfilment === 'delivery' && !area.trim()) || !phone.trim() || (!customer && (!name.trim() || !email.trim()))}>
                  {busy ? 'Placing order…' : `Continue to payment · ${money(grandTotal)}`}
                </button>
                <small className="muted">Pay in full securely by card or bank transfer on the next screen.</small>
              </>
            )}
          </form>
        ) : null}

        <p className="cf-hint">
          Rather order by chat, or framing a jersey, mirror or something oversized?{' '}
          <a href={confirmLink} target="_blank" rel="noreferrer">Send these details on WhatsApp</a>.
        </p>
      </div>
    </div>
  );
}
