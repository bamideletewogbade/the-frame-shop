'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, MessageCircle, Minus, Plus, Upload, X } from '@/lib/icons';
import { CUSTOM_SPACE_PREVIEW_ENABLED } from '@/lib/features';
import { CustomFramePreview } from '@/components/custom-frame-preview';
import { SavedAddressPicker } from '@/components/saved-address-picker';
import { useAccount } from '@/components/account';
import { PayNow } from '@/components/pay-now';
import { rememberOrder } from '@/lib/device-orders';
import { money, type Product } from '@/data/catalogue';
import { DEFAULT_SETTINGS, dayRange, matchZone, type Delivery, type Zone } from '@/data/settings';
import { finishColor, customLabel, offeredSizes, priceCustom, sellsCanvas, sizeName, usesTable, type CustomPricing } from '@/data/custom-frame';
import { galleryPreviewUrl, isLandscape, printsSharp, sharpLimit, type GalleryImage } from '@/data/gallery';

const WHATSAPP = '2348168572880';
/** Size buttons shown before "All sizes" is opened. */
const FIRST_SIZES = 7;

/** Keep small originals intact; make a bounded upload copy of larger photos. */
async function preparePhoto(file: File): Promise<{ blob: Blob; width: number; height: number }> {
  const bitmap = await createImageBitmap(file);
  try {
    const { width, height } = bitmap;
    if (file.size <= 2 * 1024 * 1024 && ['image/jpeg', 'image/png'].includes(file.type)) {
      return { blob: file, width, height };
    }
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 3600 / Math.max(width, height));
    canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Please try another photo.');
    for (const quality of [0.9, 0.8, 0.65, 0.5]) {
      context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (blob && blob.size <= 2 * 1024 * 1024) return { blob, width, height };
      canvas.width = Math.round(canvas.width * 0.85); canvas.height = Math.round(canvas.height * 0.85);
    }
    throw new Error('Please choose another photo or send the original on WhatsApp.');
  } finally { bitmap.close(); }
}

type Placed = { id: string; reference: string; whatsapp: string };

export function CustomFrame({
  pricing,
  pieces = [],
  zones = [],
  delivery = DEFAULT_SETTINGS.delivery,
  shopAddress = '60 Shipeolu Street, Palmgrove, Lagos',
  whatsapp = WHATSAPP,
  gallery = [],
  initialImage = '',
}: {
  pricing: CustomPricing;
  pieces?: Product[];
  zones?: Zone[];
  delivery?: Delivery;
  shopAddress?: string;
  whatsapp?: string;
  /** The shop's image collection; customers can pick one instead of uploading. */
  gallery?: GalleryImage[];
  /** A collection picture chosen before arriving, from /custom?image=… */
  initialImage?: string;
}) {
  const { customer, ready, ask } = useAccount();

  // print: we print and frame. own: the customer's artwork, framed. canvas: printed on canvas, not framed.
  const [kind, setKind] = useState<'print' | 'own' | 'canvas'>('print');
  const print = kind !== 'own';
  const canvas = kind === 'canvas';
  const canvasOnline = sellsCanvas(pricing);
  const [handover, setHandover] = useState<'dropoff' | 'pickup'>('dropoff');
  const sizeList = useMemo(() => offeredSizes(pricing, canvas), [pricing, canvas]);
  const [preset, setPreset] = useState<number | 'own'>(Math.min(1, sizeList.length - 1));
  const firstPick = gallery.find((image) => image.id === initialImage);
  const [landscape, setLandscape] = useState(firstPick ? isLandscape(firstPick) : false);
  const [ownW, setOwnW] = useState('12');
  const [ownH, setOwnH] = useState('16');
  const [finishId, setFinishId] = useState(pricing.finishes[0]?.id ?? '');
  const [mount, setMount] = useState<'mat' | 'none'>('mat');
  const [qty, setQty] = useState(1);
  // A long price list starts with the sizes most people order; the rest open on request.
  const [allSizes, setAllSizes] = useState(false);

  const [photoUrl, setPhotoUrl] = useState('');
  const [photoId, setPhotoId] = useState('');
  const [uploading, setUploading] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  // Their own photo, or a picture from the shop's collection (print and canvas only).
  const [source, setSource] = useState<'upload' | 'collection'>(firstPick ? 'collection' : 'upload');
  const [pickedId, setPickedId] = useState(firstPick?.id ?? '');
  const [shelf, setShelf] = useState('all');
  const collectionOn = gallery.length > 0 && print;
  const picked = collectionOn && source === 'collection' ? gallery.find((image) => image.id === pickedId) : undefined;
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
  useEffect(() => () => { if (photoUrl) URL.revokeObjectURL(photoUrl); }, [photoUrl]);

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
    () => priceCustom(pricing, { width, height, finishId, print, canvas, qty }),
    [pricing, width, height, finishId, print, canvas, qty],
  );
  const finishName = pricing.finishes.find((entry) => entry.id === finishId)?.name ?? '';
  const listed = usesTable(pricing);
  // The price on each size button, in the finish and option already chosen,
  // so the customer can see what a step up costs before tapping it.
  const sizePrices = useMemo(() => sizeList.map(([w, h]) => {
    const result = priceCustom(pricing, { width: w, height: h, finishId, print, canvas, qty: 1 });
    return result.ok ? result.unitMinor : 0;
  }), [pricing, sizeList, finishId, print, canvas]);
  // On the price list a finish can be left out at some sizes; say so on the button.
  const finishMade = (id: string) => {
    if (!listed) return true;
    const result = priceCustom(pricing, { width, height, finishId: id, print, qty: 1 });
    return result.ok || !result.error.includes('is not made');
  };
  const look = { border: finishColor(pricing.finishes.find((entry) => entry.id === finishId) ?? { id: finishId }) };
  const matchedZone = fulfilment === 'delivery' ? matchZone(`${area} ${address}`, zones) : null;
  const deliveryMinor = fulfilment === 'collection' ? 0 : matchedZone ? matchedZone.feeMinor : 0;
  const grandTotal = price.ok ? price.totalMinor + deliveryMinor : 0;

  function chooseKind(next: 'print' | 'own' | 'canvas') {
    if (next === kind) return;
    if (preset !== 'own') {
      const nextList = offeredSizes(pricing, next === 'canvas');
      const [w, h] = sizeList[preset] ?? [0, 0];
      const same = nextList.findIndex(([a, b]) => a === w && b === h);
      setPreset(same >= 0 ? same : Math.min(1, Math.max(0, nextList.length - 1)));
    }
    setKind(next);
  }

  async function choosePhoto(file: File | undefined) {
    if (!file || uploading) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { setPhotoError('Choose a JPG, PNG or WebP picture.'); return; }
    if (file.size > 30 * 1024 * 1024) { setPhotoError('This file is very large. Choose a smaller copy or send it on WhatsApp.'); return; }
    setPhotoError(''); setPhotoId(''); setUploading(true); setSource('upload');
    if (photoUrl) URL.revokeObjectURL(photoUrl);
    setPhotoUrl(URL.createObjectURL(file));
    try {
      const { blob, width: pxW, height: pxH } = await preparePhoto(file);
      if (preset !== 'own') setLandscape(pxW > pxH);
      const response = await fetch('/api/custom/photo', { method: 'POST', headers: { 'content-type': blob.type }, body: blob });
      const body = await response.json() as { id?: string; error?: string };
      if (!response.ok || !body.id) throw new Error(body.error || 'The photo did not upload.');
      setPhotoId(body.id);
    } catch {
      setPhotoError('Your photo could not be saved. Try again or send it on WhatsApp after ordering.');
    } finally {
      setUploading(false);
    }
  }

  function pickImage(image: GalleryImage) {
    clearPhoto();
    setPickedId(image.id);
    setSource('collection');
    if (preset === 'own') return;
    setLandscape(isLandscape(image));
    // Keep the size if it prints sharply; otherwise step down to the biggest one that does.
    const [w, h] = sizeList[preset] ?? [0, 0];
    if (!printsSharp(image, w, h)) {
      const fits = sizeList.map(([a, b], index) => ({ index, area: a * b, ok: printsSharp(image, a, b) })).filter((entry) => entry.ok);
      if (fits.length) setPreset(fits.sort((x, y) => y.area - x.area)[0].index);
    }
  }

  function clearPhoto() {
    if (photoUrl) URL.revokeObjectURL(photoUrl);
    setPhotoUrl(''); setPhotoId(''); setPhotoError('');
    if (fileInput.current) fileInput.current.value = '';
  }

  async function place() {
    if (!price.ok || busy || uploading || blurry || (photoUrl && !photoId)) return;
    setBusy(true); setError('');
    try {
      const customerEmail = email.trim() || customer?.email || '';
      const response = await fetch('/api/custom', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          width,
          height,
          finishId,
          mount,
          print,
          canvas,
          handover,
          qty,
          photoId: picked ? undefined : photoId || undefined,
          galleryId: picked?.id,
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
    ? `${qty} × canvas print, ${customLabel({ width, height, print, canvas })}${pictureNote}`
    : `${qty} × custom frame (${mount === 'mat' ? 'with mat' : 'edge to edge'}), ${customLabel({ width, height, print })}, ${finishName}${pictureNote}`;
  const confirmLink = `https://wa.me/${whatsapp}?text=${encodeURIComponent([
    canvas ? 'Hello! I would like to confirm a canvas print order.' : 'Hello! I would like to confirm a custom frame order.',
    summary,
    price.ok ? `${canvas ? 'Print' : 'Frame'} total: ${money(price.totalMinor)} (delivery to be confirmed).` : 'Please confirm the price for this size.',
    picked ? `Picture: "${picked.title}" from your collection.` : print ? 'I can send my original photo here for you to check before printing.' : `I have the artwork and would like to ${handover === 'pickup' ? 'arrange artwork pickup' : 'drop it off at the studio'}.`,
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
          <MessageCircle size={16} /> {photoId ? 'Message on WhatsApp' : 'Send your photo on WhatsApp'}
        </a>
        <a className="btn btn-line" href="/account">View your orders</a>
      </div>
    );
  }

  return (
    <div className="cf">
      <CustomFramePreview
        pieces={pieces}
        allowSpacePreview={CUSTOM_SPACE_PREVIEW_ENABLED && pricing.allowSpacePreview !== false}
        width={width}
        height={height}
        photoUrl={picked ? galleryPreviewUrl(picked.id) : photoUrl}
        color={look.border}
        canvas={canvas}
        finishName={finishName}
        mount={mount}
        onUpload={() => fileInput.current?.click()}
      />

      <div className="cf-form">
        <fieldset className="cf-step">
          <legend><span>1</span> What are we making?</legend>
          <div className={canvasOnline ? 'cf-choices is-three' : 'cf-choices is-two is-compact'}>
            <button type="button" aria-pressed={kind === 'print'} onClick={() => chooseKind('print')}>
              <b>Print my photo</b><small>We print and frame your photo</small>
            </button>
            <button type="button" aria-pressed={kind === 'own'} onClick={() => chooseKind('own')}>
              <b>I have the artwork</b><small>Print, canvas, painting or certificate</small>
            </button>
            {canvasOnline ? (
              <button type="button" aria-pressed={canvas} onClick={() => chooseKind('canvas')}>
                <b>Canvas print only</b><small>We print on canvas, you frame it</small>
              </button>
            ) : null}
          </div>

          {kind === 'own' ? (
            <div className="cf-subchoice">
              <span className="cf-sublabel">How will we receive your artwork?</span>
              <div className="cf-choices is-two">
                <button type="button" aria-pressed={handover === 'dropoff'} onClick={() => setHandover('dropoff')}>
                  <b>I’ll drop it off</b><small>{shopAddress}</small>
                </button>
                <button type="button" aria-pressed={handover === 'pickup'} onClick={() => setHandover('pickup')}>
                  <b>Pick up from me</b><small>We arrange pickup in Lagos</small>
                </button>
              </div>
            </div>
          ) : null}

          {collectionOn ? (
            <div className="cf-source" role="tablist" aria-label="Where the picture comes from">
              <button type="button" role="tab" aria-selected={source === 'upload'} onClick={() => setSource('upload')}>Your photo</button>
              <button type="button" role="tab" aria-selected={source === 'collection'} onClick={() => setSource('collection')}>
                Our collection <small>{gallery.length}</small>
              </button>
            </div>
          ) : null}

          {collectionOn && source === 'collection' ? (
            <div className="cf-shelf" role="tabpanel" aria-label="Our collection">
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
                  : 'Tap a picture to see it in the frame.'}
              </p>
            </div>
          ) : (
          <div className="cf-upload" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); void choosePhoto(event.dataTransfer.files[0]); }}>
            <input ref={fileInput} id="cf-photo" type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={uploading}
              onChange={(event) => { void choosePhoto(event.target.files?.[0]); event.target.value = ''; }} />
            {photoUrl ? (
              <div className="cf-upload-row">
                <img src={photoUrl} alt="Your selected picture" />
                <span role="status">{uploading ? 'Uploading photo…' : photoId ? 'Photo uploaded' : 'Photo not saved'}</span>
                <button type="button" className="cf-inline" disabled={uploading} onClick={() => fileInput.current?.click()}>Change</button>
                <button type="button" className="cf-x" onClick={clearPhoto} disabled={uploading} aria-label="Remove photo"><X size={16} /></button>
              </div>
            ) : (
              <button type="button" className="cf-dropzone" onClick={() => fileInput.current?.click()}>
                <Upload size={22} />
                <b>{print ? 'Upload your photo' : 'Optional: Upload a photo of your artwork'}</b>
                <span>{print ? 'JPG, PNG or WebP (or send on WhatsApp after ordering)' : 'Helps us preview and plan your frame'}</span>
              </button>
            )}
            {photoError ? <p className="cf-err" role="alert">{photoError}</p> : null}
          </div>
          )}
        </fieldset>

        <fieldset className="cf-step">
          <legend><span>2</span> Size (in inches)</legend>
          <div className="cf-choices is-sizes">
            {sizeList.map(([w, h], index) => (allSizes || index < FIRST_SIZES || preset === index) && (
              <button type="button" key={`${w}x${h}`} aria-pressed={preset === index} disabled={tooBig(w, h)}
                title={tooBig(w, h) ? 'This picture is not sharp enough to print this big' : undefined} onClick={() => setPreset(index)}>
                <b>{landscape ? `${h} × ${w}"` : `${w} × ${h}"`}</b>
                <small>{tooBig(w, h) ? 'Too big for this picture' : sizePrices[index] ? money(sizePrices[index]) : listed ? 'Not in this finish' : 'Ask us'}</small>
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

        {canvas ? null : <fieldset className="cf-step">
          <legend><span>3</span> Frame</legend>
          <div className="cf-choices is-finishes">
            {pricing.finishes.map((finish) => (
              <button type="button" key={finish.id} aria-pressed={finishId === finish.id} data-off={finishMade(finish.id) ? undefined : ''}
                title={finishMade(finish.id) ? undefined : `Not made at this size`} onClick={() => setFinishId(finish.id)}>
                <i style={{ background: finishColor(finish) }} />
                {finish.name}
              </button>
            ))}
          </div>
          <div className="cf-choices is-two is-compact" role="group" aria-label="Border around the picture">
            <button type="button" aria-pressed={mount === 'mat'} onClick={() => setMount('mat')}>
              <b>White border</b><small>A mat around the picture</small>
            </button>
            <button type="button" aria-pressed={mount === 'none'} onClick={() => setMount('none')}>
              <b>Edge to edge</b><small>No border</small>
            </button>
          </div>
        </fieldset>}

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
                  {canvas ? 'Canvas print only, unframed' : <>{print ? 'Print & frame' : 'Frame only'} · {mount === 'mat' ? 'With mat' : 'Edge to edge'}</>}
                  {deliveryMinor > 0 ? ` · Includes ${money(deliveryMinor)} delivery` : ''}
                </small>
                <small><span className="cf-ready-long">Ready in ~{pricing.leadDays} working days.</span><span className="cf-ready-short">Ready in ~{pricing.leadDays} days</span></small>
              </>
            ) : <small className="cf-err">{price.error}</small>}
          </div>
          {!ordering ? (
            <button type="button" className="btn btn-solid" disabled={!price.ok || uploading || blurry || Boolean(photoUrl && !photoId)} onClick={() => {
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

                {print && !photoId ? (
                  <p className="cf-photo-notice">No photo uploaded yet — you can upload one in Step 1 or send it on WhatsApp right after ordering.</p>
                ) : null}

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
                    <label><span>Street address or landmark <span className="muted">({!print && handover === 'pickup' ? 'required for artwork pickup' : 'optional'})</span></span>
                      <input className="acc-input" required={!print && handover === 'pickup'} value={address} placeholder="House number, street or landmark" onChange={(event) => setAddress(event.target.value)} />
                    </label>
                  </>
                ) : null}

                <label><span>Order note <span className="muted">(optional)</span></span>
                  <input className="acc-input" value={note} placeholder="Date needed, gift note…" onChange={(event) => setNote(event.target.value)} />
                </label>

                <input className="co-trap" tabIndex={-1} autoComplete="off" aria-hidden="true" value={trap} onChange={(event) => setTrap(event.target.value)} name="website" />
                {error ? <p className="cf-err" role="alert">{error}</p> : null}

                <button type="submit" className="btn btn-solid"
                  disabled={busy || uploading || Boolean(photoUrl && !photoId) || !price.ok || (fulfilment === 'delivery' && !area.trim()) || (!print && handover === 'pickup' && fulfilment === 'delivery' && !address.trim()) || !phone.trim() || (!customer && (!name.trim() || !email.trim()))}>
                  {busy ? 'Placing order…' : uploading ? 'Uploading photo…' : `Continue to payment · ${money(grandTotal)}`}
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
