'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Loader, MessageCircle, Minus, Plus, Upload, X } from '@/lib/icons';
import { SavedAddressPicker } from '@/components/saved-address-picker';
import { useAccount } from '@/components/account';
import { PayNow } from '@/components/pay-now';
import { rememberOrder } from '@/lib/device-orders';
import { money } from '@/data/catalogue';
import { CUSTOM_SIZES, customLabel, priceCustom, type CustomPricing } from '@/data/custom-frame';

const WHATSAPP = '2348168572880';

/** What each finish looks like in the preview. Unknown finishes draw in charcoal. */
const FINISH_LOOK: Record<string, { border: string; inner?: string }> = {
  black: { border: '#1C1A17' },
  white: { border: '#F4F1EA', inner: '#D9D3C7' },
  walnut: { border: '#5A3B25' },
  gold: { border: '#B38B45' },
  ornate: { border: '#A67C2E', inner: '#6E5220' },
};

/**
 * Shrinks a phone photo before it leaves the phone. A 12 megapixel picture is
 * 4 to 6 MB, which is slow on mobile data and more than a print up to 36
 * inches needs. 2400px on the long side, JPEG, lands around 600 KB.
 */
async function shrink(file: File): Promise<{ blob: Blob; width: number; height: number }> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('no canvas');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((out) => (out ? resolve(out) : reject(new Error('encode'))), 'image/jpeg', 0.88));
  bitmap.close();
  return { blob, width: canvas.width, height: canvas.height };
}

type Placed = { id: string; reference: string; whatsapp: string };

/**
 * Will this photo print well at this size, and will it fit the frame's shape?
 *
 * Pixels per inch on the matching sides (long side to long side), because a
 * customer who chooses a landscape frame for a landscape photo should not be
 * warned about the portrait arrangement. Around 150 ppi looks sharp on a wall,
 * 100 is fine at viewing distance, and under 60 looks soft.
 */
function photoFit(px: { width: number; height: number }, width: number, height: number) {
  const photoLandscape = px.width >= px.height;
  const frameLandscape = width >= height;
  const longPx = Math.max(px.width, px.height);
  const shortPx = Math.min(px.width, px.height);
  const ppi = Math.min(longPx / Math.max(width, height), shortPx / Math.min(width, height));
  const quality = ppi >= 150 ? 'sharp' : ppi >= 100 ? 'good' : ppi >= 60 ? 'soft' : 'poor';
  // The longest side this photo prints well at, rounded down to a whole inch.
  const sharpUpTo = Math.floor(longPx / 100);
  const photoRatio = longPx / shortPx;
  const frameRatio = Math.max(width, height) / Math.min(width, height);
  const trimmed = Math.abs(photoRatio - frameRatio) / frameRatio > 0.12;
  return { quality, sharpUpTo, turned: photoLandscape !== frameLandscape && Math.abs(width - height) > 1, trimmed };
}

/**
 * Where the frame sits on a 12 ft by 8 ft wall above a 7 ft sofa, in percent
 * of the wall, so the preview is to scale. Hung at eye level (centre 57 in
 * from the floor) unless that would put it on the sofa, in which case it sits
 * 10 in above the sofa back.
 */
const WALL_W = 144;
const WALL_H = 96;
const SOFA = { width: 84, height: 32 };
function onWall(width: number, height: number) {
  const bottomFloor = Math.max(57 - height / 2, SOFA.height + 10);
  const top = Math.max(2, WALL_H - bottomFloor - height);
  return {
    left: `${((WALL_W - width) / 2 / WALL_W) * 100}%`,
    top: `${(top / WALL_H) * 100}%`,
    width: `${(width / WALL_W) * 100}%`,
    height: `${(Math.min(height, WALL_H - 4) / WALL_H) * 100}%`,
  };
}

export function CustomFrame({ pricing }: { pricing: CustomPricing }) {
  const { customer, ready, ask } = useAccount();

  const [print, setPrint] = useState(true);
  const [preset, setPreset] = useState<number | 'own'>(1);
  const [landscape, setLandscape] = useState(false);
  const [ownW, setOwnW] = useState('');
  const [ownH, setOwnH] = useState('');
  const [finishId, setFinishId] = useState(pricing.finishes[0]?.id ?? '');
  const [qty, setQty] = useState(1);

  const [photoUrl, setPhotoUrl] = useState('');
  const [photoId, setPhotoId] = useState('');
  const [uploading, setUploading] = useState(false);
  const [photoError, setPhotoError] = useState('');
  /** The uploaded image dimensions used for the print-quality estimate. */
  const [photoPx, setPhotoPx] = useState<{ width: number; height: number } | null>(null);
  const [view, setView] = useState<'wall' | 'close'>('wall');
  const fileInput = useRef<HTMLInputElement>(null);

  const [ordering, setOrdering] = useState(false);
  const [area, setArea] = useState('');
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [placed, setPlaced] = useState<Placed | null>(null);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [trap, setTrap] = useState('');

  useEffect(() => { if (customer?.phone) setPhone((current) => current || customer.phone); }, [customer]);
  // A returning guest's details, so they are not typed twice. Device only.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('tfs-guest') || '{}') as Record<string, string>;
      if (saved.name) setName(saved.name);
      if (saved.phone) setPhone((current) => current || saved.phone);
      if (saved.email) setEmail(saved.email);
      if (saved.area) setArea(saved.area);
    } catch {}
  }, []);
  useEffect(() => () => { if (photoUrl) URL.revokeObjectURL(photoUrl); }, [photoUrl]);

  const [baseW, baseH] = preset === 'own'
    ? [Number(ownW) || 0, Number(ownH) || 0]
    : CUSTOM_SIZES[preset];
  const width = preset !== 'own' && landscape ? baseH : baseW;
  const height = preset !== 'own' && landscape ? baseW : baseH;

  const price = useMemo(
    () => priceCustom(pricing, { width, height, finishId, print, qty }),
    [pricing, width, height, finishId, print, qty],
  );
  const finishName = pricing.finishes.find((entry) => entry.id === finishId)?.name ?? '';
  const look = FINISH_LOOK[finishId] ?? { border: '#1C1A17' };
  const sized = width > 0 && height > 0;
  const fit = print && photoPx && sized ? photoFit(photoPx, width, height) : null;
  const wall = sized ? onWall(width, height) : null;

  async function choosePhoto(file: File | undefined) {
    if (!file) return;
    setPhotoError(''); setPhotoId(''); setPhotoPx(null); setUploading(true);
    if (photoUrl) URL.revokeObjectURL(photoUrl);
    setPhotoUrl(URL.createObjectURL(file));
    try {
      const { blob, width: pxW, height: pxH } = await shrink(file);
      setPhotoPx({ width: pxW, height: pxH });
      const response = await fetch('/api/custom/photo', { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: blob });
      const body = await response.json() as { id?: string; error?: string };
      if (!response.ok || !body.id) throw new Error(body.error || 'The photo did not upload.');
      setPhotoId(body.id);
    } catch (problem) {
      setPhotoError(problem instanceof Error ? problem.message : 'The photo did not upload. You can send it on WhatsApp instead.');
    } finally {
      setUploading(false);
    }
  }

  function clearPhoto() {
    if (photoUrl) URL.revokeObjectURL(photoUrl);
    setPhotoUrl(''); setPhotoId(''); setPhotoError(''); setPhotoPx(null);
    if (fileInput.current) fileInput.current.value = '';
  }

  async function place() {
    if (!price.ok || busy) return;
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/custom', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ width, height, finishId, print, qty, photoId: print ? photoId || undefined : undefined, area, phone, note, name, website: trap }),
      });
      const body = await response.json() as { error?: string; claimToken?: string; order?: { id: string; reference: string }; whatsapp?: string };
      if (!response.ok || !body.order) { setError(body.error || 'The order did not go through. Try again, or order on WhatsApp.'); return; }
      setPlaced({ id: body.order.id, reference: body.order.reference, whatsapp: body.whatsapp ?? '' });
      rememberOrder({
        claimToken: body.claimToken, id: body.order.id, reference: body.order.reference, placedAt: new Date().toISOString(),
        email: email.trim() || customer?.email, totalMinor: price.ok ? price.totalMinor : undefined,
      });
      if (!customer) {
        try { localStorage.setItem('tfs-guest', JSON.stringify({ name, phone, email, area })); } catch {}
      }
      // Straight on to paying, the same as the cart.
      window.location.href = `/pay/${body.order.id}?placed=1`;
    } catch {
      setError('The order did not go through. Try again, or order on WhatsApp.');
    } finally {
      setBusy(false);
    }
  }

  const summary = `${qty} x custom frame, ${customLabel({ width, height, print })}, ${finishName}`;
  const askLink = `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(`Hello! I would like a custom frame: ${summary}.`)}`;

  if (!pricing.enabled) {
    return (
      <div className="shop-empty">
        <p><b>Custom framing is taken on WhatsApp at the moment.</b> Send the photo and the size you want and the shop will price it.</p>
        <a className="btn btn-solid" href={`https://wa.me/${WHATSAPP}`} target="_blank" rel="noreferrer"><MessageCircle size={16} /> Message the shop</a>
      </div>
    );
  }

  if (placed) {
    return (
      <div className="cf-done" role="status">
        <span className="cf-done-tick"><Check size={22} /></span>
        <h2>Order {placed.reference} is in</h2>
        <p>The shop will check {photoId ? 'your photo' : 'the details'} and confirm delivery to {area}. Nothing has been charged yet.</p>
        <PayNow orderId={placed.id} label="Pay a down payment or in full" />
        <a className="btn btn-line" href={`https://wa.me/${WHATSAPP}?text=${encodeURIComponent(placed.whatsapp)}`} target="_blank" rel="noreferrer">
          <MessageCircle size={16} /> {photoId ? 'Tell the shop on WhatsApp' : 'Send your photo on WhatsApp'}
        </a>
        <a className="btn btn-line" href="/account">See your orders</a>
      </div>
    );
  }

  return (
    <div className="cf">
      {/* Two views of the same frame: to scale on a wall over a sofa (the
          question everyone has about size), and close up (how the photo and
          finish look). */}
      <div className="cf-preview">
        <div className="cf-views" role="group" aria-label="Preview">
          <button type="button" aria-pressed={view === 'wall'} onClick={() => setView('wall')}>On a wall</button>
          <button type="button" aria-pressed={view === 'close'} onClick={() => setView('close')}>Close up</button>
        </div>

        {view === 'wall' ? (
          <div className="cf-room" aria-label={sized ? `A ${width} by ${height} inch frame on a wall above a 7 foot sofa` : 'Enter a size'} role="img">
            {wall ? (
              <div className="cf-room-frame" style={{ ...wall, borderColor: look.border }}>
                {print && photoUrl ? <img src={photoUrl} alt="" /> : null}
              </div>
            ) : <span className="cf-frame-empty">Enter a size</span>}
            <div className="cf-sofa" aria-hidden="true"><i /><b /></div>
            <span className="cf-room-note">Sofa is 7 ft wide, for scale</span>
          </div>
        ) : (
          <div className="cf-wall" aria-hidden="true">
            {sized ? (
              <div
                className="cf-frame"
                style={{
                  aspectRatio: `${width} / ${height}`,
                  width: width >= height ? '78%' : undefined,
                  height: height > width ? '86%' : undefined,
                  borderColor: look.border,
                  boxShadow: look.inner ? `inset 0 0 0 2px ${look.inner}, 0 18px 40px -18px rgba(20,19,16,.6)` : undefined,
                }}
              >
                {print && photoUrl
                  ? <img src={photoUrl} alt="" />
                  : <span className="cf-frame-empty">{print ? 'Your photo' : 'Your artwork'}</span>}
              </div>
            ) : <span className="cf-frame-empty">Enter a size</span>}
          </div>
        )}
        <p className="cf-size-note">{width > 0 && height > 0 ? `${width} x ${height} in, finished frame` : ' '}</p>
      </div>

      <div className="cf-form">
        <fieldset className="cf-step">
          <legend><span>1</span> What are we framing?</legend>
          <div className="cf-choices is-two">
            <button type="button" aria-pressed={print} onClick={() => setPrint(true)}>
              <b>Print my photo</b><small>Upload it, we print and frame it</small>
            </button>
            <button type="button" aria-pressed={!print} onClick={() => setPrint(false)}>
              <b>I have the artwork</b><small>A print, painting or certificate</small>
            </button>
          </div>

          {print ? (
            <div className="cf-upload">
              <input ref={fileInput} id="cf-photo" type="file" accept="image/jpeg,image/png,image/webp" hidden
                onChange={(event) => choosePhoto(event.target.files?.[0])} />
              {photoUrl ? (
                <div className="cf-upload-row">
                  <img src={photoUrl} alt="Your photo" />
                  <span>
                    {uploading ? <><Loader size={14} className="spin" /> Uploading…</> : photoId ? <><Check size={14} /> Photo added</> : 'Not uploaded'}
                    {photoError ? <small className="cf-err">{photoError}</small> : null}
                  </span>
                  <button type="button" className="cf-x" onClick={clearPhoto} disabled={uploading} aria-label="Remove photo"><X size={16} /></button>
                </div>
              ) : (
                <label htmlFor="cf-photo" className="btn btn-line cf-upload-btn"><Upload size={16} /> Upload your photo</label>
              )}
              {fit ? (
                <div className={`cf-check is-${fit.quality}`} role="status">
                  <b>{fit.quality === 'sharp' ? 'Prints sharp at this size' : fit.quality === 'good' ? 'Prints well at this size'
                    : fit.quality === 'soft' ? 'May look a little soft at this size' : 'Too small to print well at this size'}</b>
                  {fit.quality === 'soft' || fit.quality === 'poor'
                    ? <small>This photo prints well up to about {fit.sharpUpTo} in on its longest side. Choose a smaller size, or send the original file on WhatsApp.</small>
                    : null}
                  {fit.turned ? (
                    <small>Your photo is {width >= height ? 'portrait' : 'landscape'} and the frame is {width >= height ? 'landscape' : 'portrait'}.{' '}
                      {preset !== 'own' ? <button type="button" className="cf-inline" onClick={() => setLandscape((value) => !value)}>Turn the frame</button> : 'Swap the width and height to match.'}
                    </small>
                  ) : fit.trimmed ? <small>The photo is a different shape from the frame, so the edges will be trimmed slightly. Check the close up.</small> : null}
                </div>
              ) : null}
              <small className="muted">Optional now. You can also send it on WhatsApp after ordering.{width > 24 || height > 24 ? ' For large prints we may ask for the original file.' : ''}</small>
            </div>
          ) : (
            <p className="cf-hint">Bring it to the shop at Palmgrove or we arrange pickup. Measure the artwork itself and choose the frame size around it.</p>
          )}
        </fieldset>

        <fieldset className="cf-step">
          <legend><span>2</span> Size, in inches</legend>
          <div className="cf-choices is-sizes">
            {CUSTOM_SIZES.map(([w, h], index) => (
              <button type="button" key={`${w}x${h}`} aria-pressed={preset === index} onClick={() => setPreset(index)}>
                {landscape ? `${h} x ${w}` : `${w} x ${h}`}
              </button>
            ))}
            <button type="button" aria-pressed={preset === 'own'} onClick={() => setPreset('own')}>Other</button>
          </div>
          {preset === 'own' ? (
            <div className="cf-own">
              <label>Width<input className="acc-input" inputMode="decimal" value={ownW} placeholder="20" onChange={(event) => setOwnW(event.target.value.replace(/[^\d.]/g, ''))} /></label>
              <span>x</span>
              <label>Height<input className="acc-input" inputMode="decimal" value={ownH} placeholder="30" onChange={(event) => setOwnH(event.target.value.replace(/[^\d.]/g, ''))} /></label>
            </div>
          ) : (
            <button type="button" className="cf-turn" onClick={() => setLandscape((value) => !value)}>
              {landscape ? 'Landscape' : 'Portrait'} · turn it
            </button>
          )}
        </fieldset>

        <fieldset className="cf-step">
          <legend><span>3</span> Frame finish</legend>
          <div className="cf-choices is-finishes">
            {pricing.finishes.map((finish) => (
              <button type="button" key={finish.id} aria-pressed={finishId === finish.id} onClick={() => setFinishId(finish.id)}>
                <i style={{ background: (FINISH_LOOK[finish.id] ?? { border: '#1C1A17' }).border }} />
                {finish.name}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="cf-step">
          <legend><span>4</span> How many?</legend>
          <div className="cf-qty">
            <button type="button" aria-label="One fewer" onClick={() => setQty((value) => Math.max(1, value - 1))}><Minus size={16} /></button>
            <output aria-live="polite">{qty}</output>
            <button type="button" aria-label="One more" onClick={() => setQty((value) => Math.min(20, value + 1))}><Plus size={16} /></button>
          </div>
        </fieldset>

        {/* The price, kept in view on a phone, with the one button that matters. */}
        <div className="cf-total">
          <div>
            {price.ok ? (
              <>
                <strong>{money(price.totalMinor)}</strong>
                <small>{qty > 1 ? `${money(price.unitMinor)} each · ` : ''}ready in about {pricing.leadDays} working days · delivery quoted</small>
              </>
            ) : <small className="cf-err">{price.error}</small>}
          </div>
          {!ordering ? (
            <button type="button" className="btn btn-solid" disabled={!price.ok} onClick={() => {
              setOrdering(true);
              // Bring the short form into view on a phone, where it opens below the price bar.
              window.setTimeout(() => document.querySelector('.cf-checkout')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
            }}>
              Order this frame
            </button>
          ) : null}
        </div>

        {ordering ? (
          <form className="cf-checkout" onSubmit={(event) => { event.preventDefault(); void place(); }}>
            {!ready ? null : (
              <>
                {customer ? (
                  <p>Ordering as <b>{customer.name}</b></p>
                ) : (
                  <>
                    <p>No account needed. <button type="button" className="co-link" onClick={() => ask()}>Have an account? Sign in</button></p>
                    <label>Your name
                      <input className="acc-input" value={name} autoComplete="name" placeholder="Amaka Obi" onChange={(event) => setName(event.target.value)} />
                    </label>
                  </>
                )}
                <SavedAddressPicker onChoose={(a) => { setArea(a.area); setPhone(a.phone); setNote(`Deliver to ${a.recipient}: ${a.address}`); }} />
              <label>Deliver to which area?
                  <input className="acc-input" value={area} placeholder="Lekki Phase 1, Lagos" onChange={(event) => setArea(event.target.value)} />
                </label>
                <label>Phone
                  <input className="acc-input" value={phone} inputMode="tel" placeholder="08031234567" onChange={(event) => setPhone(event.target.value)} />
                </label>
                {!customer ? (
                  <label>Email for your payment receipt <span className="muted">(optional)</span>
                    <input className="acc-input" type="email" inputMode="email" autoComplete="email" value={email} placeholder="you@example.com" onChange={(event) => setEmail(event.target.value)} />
                  </label>
                ) : null}
                <label>Anything we should know? <span className="muted">(optional)</span>
                  <input className="acc-input" value={note} placeholder="Gift, deadline, a mount or no mount…" onChange={(event) => setNote(event.target.value)} />
                </label>
                <input className="co-trap" tabIndex={-1} autoComplete="off" aria-hidden="true" value={trap} onChange={(event) => setTrap(event.target.value)} name="website" />
                {error ? <p className="cf-err" role="alert">{error}</p> : null}
                <button type="submit" className="btn btn-solid"
                  disabled={busy || uploading || !price.ok || !area.trim() || !phone.trim() || (!customer && !name.trim())}>
                  {busy ? 'Placing your order…' : uploading ? 'Waiting for the photo…' : `Place order and pay · ${price.ok ? money(price.totalMinor) : ''}`}
                </button>
                <small className="muted">Next you choose a down payment or the full amount. The shop checks the photo and confirms delivery before anything is made.</small>
              </>
            )}
          </form>
        ) : null}

        <p className="cf-hint">
          Something unusual, like a jersey, a mirror or a very large piece?{' '}
          <a href={askLink} target="_blank" rel="noreferrer">Ask on WhatsApp</a> and we will quote it.
        </p>
      </div>
    </div>
  );
}
