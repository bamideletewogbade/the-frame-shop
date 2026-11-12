'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, Sparkles, Trash2, X } from '@/lib/icons';
import { AI_ENABLED } from '@/lib/features';
import { AISLES, artworkUrl, categories, money, type Product, type ProductStatus } from '@/data/catalogue';

/**
 * Adding or changing one piece, in a drawer over the product list.
 *
 * PLAIN SHOP WORDS, NOT DATABASE WORDS. Naira, not kobo. Inches, because that
 * is how the pieces are already measured and how the wall preview draws them.
 * "On the website", "Being prepared", "Taken down", not live, draft, hidden.
 *
 * THE PICTURE IS SHRUNK IN THE BROWSER before it is sent: at most 1600px on the
 * long side, as a JPEG. A phone photograph is 4 to 12MB, which is a slow upload
 * on Lagos mobile data and a slower page for every customer after it. Shrunk,
 * it is a few hundred kilobytes and still sharper than any product card shows.
 *
 * NOTHING SAVES UNTIL SAVE. The description assistant fills the box and stops;
 * Ope reads it and decides.
 */

type Draft = {
  name: string;
  categoryId: string;
  priceNaira: string;
  costNaira: string;
  sizeLabel: string;
  width: string;
  height: string;
  pieces: string;
  layout: 'row' | 'grid';
  shape: 'rect' | 'round' | 'arch';
  finish: string;
  image: string;
  blurb: string;
  madeToOrder: boolean;
  leadTimeDays: string;
  featured: boolean;
  previewable: boolean;
  status: ProductStatus;
  onSale: boolean;
  salePriceNaira: string;
  saleEndsOn: string;
};

const SALE_STEPS = [10, 15, 20, 25, 30];

/** "20% off" from the regular price, rounded down to the nearest ₦500 so it reads like a price. */
const discounted = (regular: number, pct: number) => Math.max(500, Math.floor((regular * (1 - pct / 100)) / 500) * 500);

const STATUS_CHOICES: Array<{ id: ProductStatus; label: string; hint: string }> = [
  { id: 'live', label: 'On the website', hint: 'Customers can see and buy it.' },
  { id: 'draft', label: 'Being prepared', hint: 'Only you can see it. Publish when it is ready.' },
  { id: 'hidden', label: 'Taken down', hint: 'Off the website, kept for your records.' },
];

function fromProduct(product: Product | null, cost: number | null): Draft {
  return {
    name: product?.name ?? '',
    categoryId: product?.categoryId ?? categories[0]?.id ?? '',
    // The regular price: while a sale runs, priceMinor is the sale price.
    priceNaira: product ? String((product.wasMinor ?? product.priceMinor) / 100) : '',
    costNaira: cost === null ? '' : String(cost / 100),
    sizeLabel: product?.sizeLabel ?? '',
    width: product?.dims.width ? String(product.dims.width) : '',
    height: product?.dims.height ? String(product.dims.height) : '',
    pieces: String(product?.dims.pieces ?? 1),
    layout: product?.dims.layout ?? 'row',
    shape: product?.dims.shape ?? 'rect',
    finish: product?.finish ?? '',
    image: product?.image ?? '',
    blurb: product?.blurb ?? '',
    madeToOrder: product?.madeToOrder ?? false,
    leadTimeDays: product?.leadTimeDays ? String(product.leadTimeDays) : '',
    featured: product?.featured ?? false,
    previewable: product?.previewable ?? false,
    status: product?.status ?? 'draft',
    onSale: Boolean(product?.salePriceMinor),
    salePriceNaira: product?.salePriceMinor ? String(product.salePriceMinor / 100) : '',
    saleEndsOn: product?.saleEndsOn ?? '',
  };
}

/** Draws the photograph onto a canvas no larger than 1600px and saves a JPEG. */
async function shrink(file: File) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser cannot prepare pictures.');
  // White behind anything transparent, because JPEG has no transparency and
  // would otherwise turn it black.
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  return { dataUrl: canvas.toDataURL('image/jpeg', 0.84), width, height };
}

async function send(path: string, init: RequestInit) {
  const response = await fetch(path, { ...init, headers: { 'content-type': 'application/json' } });
  const data = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : 'That did not save.');
  return data;
}

export function ProductEditor({ product, history, sold, cost = null, onClose, onSaved }: {
  product: Product | null;
  history: Array<{ priceMinor: number; changedAt: string }>;
  sold: number;
  /** What it costs to make, from the admin-only facts. Never on the Product itself. */
  cost?: number | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => fromProduct(product, cost));
  const decor = categories.find(category => category.id === draft.categoryId)?.aisle === 'decor';
  const measurementsRequired = !decor || draft.previewable;
  const regularValue = Number(draft.priceNaira.replace(/[^\d.]/g, ''));
  const saleValue = draft.onSale ? Number(draft.salePriceNaira.replace(/[^\d.]/g, '')) : 0;
  const saleOk = draft.onSale && saleValue > 0 && saleValue < regularValue;
  const salePct = saleOk ? Math.round(((regularValue - saleValue) / regularValue) * 100) : 0;
  const today = new Date(Date.now() + 3_600_000).toISOString().slice(0, 10);
  const saleEnded = saleOk && draft.saleEndsOn !== '' && draft.saleEndsOn < today;
  // Margin at the price customers actually pay right now.
  const priceValue = saleOk && !saleEnded ? saleValue : regularValue;
  const costValue = draft.costNaira.trim() === '' ? null : Number(draft.costNaira.replace(/[^\d.]/g, ''));
  const margin = costValue !== null && Number.isFinite(costValue) && priceValue > 0
    ? { naira: priceValue - costValue, pct: Math.round(((priceValue - costValue) / priceValue) * 100) }
    : null;
  const [busy, setBusy] = useState<'' | 'save' | 'photo' | 'write' | 'delete'>('');
  const [error, setError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const first = useRef<HTMLInputElement>(null);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((current) => ({ ...current, [key]: value }));

  useEffect(() => {
    first.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && !busy) onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const pieces = Math.max(1, Math.round(Number(draft.pieces) || 1));

  async function upload(file: File) {
    setBusy('photo'); setError('');
    try {
      const picture = await shrink(file);
      const data = await send('/api/admin/products/image', { method: 'POST', body: JSON.stringify(picture) });
      set('image', String(data.url));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'That picture did not upload.');
    } finally {
      setBusy('');
    }
  }

  async function write() {
    setBusy('write'); setError('');
    try {
      const data = await send('/api/admin/products/describe', {
        method: 'POST',
        body: JSON.stringify({
          name: draft.name, categoryId: draft.categoryId, sizeLabel: draft.sizeLabel || `${draft.width} x ${draft.height} in`,
          finish: draft.finish, madeToOrder: draft.madeToOrder, note: draft.blurb,
        }),
      });
      set('blurb', String(data.blurb));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The assistant did not answer.');
    } finally {
      setBusy('');
    }
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy('save'); setError('');
    const payload = {
      ...(product ? { id: product.id } : {}),
      name: draft.name, categoryId: draft.categoryId, priceNaira: Number(draft.priceNaira.replace(/[^\d.]/g, '')),
      costNaira: draft.costNaira,
      salePriceNaira: draft.onSale ? draft.salePriceNaira : '',
      saleEndsOn: draft.onSale ? draft.saleEndsOn : '',
      sizeLabel: draft.sizeLabel, finish: draft.finish, image: draft.image, blurb: draft.blurb,
      dims: { width: draft.width, height: draft.height, pieces, layout: draft.layout, shape: draft.shape },
      madeToOrder: draft.madeToOrder, leadTimeDays: draft.madeToOrder ? draft.leadTimeDays : '',
      featured: draft.featured, previewable: draft.previewable, status: draft.status,
    };
    try {
      await send('/api/admin/products', { method: product ? 'PATCH' : 'POST', body: JSON.stringify(payload) });
      onSaved(product ? `${draft.name} saved.` : `${draft.name} added${draft.status === 'live' ? ' to the website' : ' as a draft'}.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'That did not save.');
      setBusy('');
    }
  }

  async function remove() {
    if (!product) return;
    if (!window.confirm(`Delete ${product.name} for good? This cannot be undone.`)) return;
    setBusy('delete'); setError('');
    try {
      const response = await fetch(`/api/admin/products?id=${encodeURIComponent(product.id)}`, { method: 'DELETE' });
      const data = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(data.error || 'That did not delete.');
      onSaved(`${product.name} deleted.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'That did not delete.');
      setBusy('');
    }
  }

  return createPortal(
    <div className="pe-veil" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
      <form className="pe" onSubmit={save} role="dialog" aria-modal="true" aria-label={product ? `Edit ${product.name}` : 'Add a piece'}>
        <header className="pe-head">
          <div>
            <p className="ov-label">{product ? 'Edit piece' : 'New piece'}</p>
            <h2>{draft.name || 'Untitled piece'}</h2>
            {product ? <small>/shop/{product.slug} · {sold} sold</small> : <small>The web address is made from the name when you first save.</small>}
          </div>
          <button type="button" className="ad-btn" onClick={onClose} aria-label="Close" disabled={Boolean(busy)}><X size={15} /></button>
        </header>

        <div className="pe-body">
          {/* The picture first: it is what the piece is. */}
          <section className="pe-photo">
            <div className="pe-frame" data-shape={draft.shape}>
              {draft.image
                ? <img src={artworkUrl(draft.image)} alt="" />
                : <span>No picture yet</span>}
            </div>
            <div className="pe-photo-actions">
              <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" hidden
                onChange={(event) => { const file = event.target.files?.[0]; if (file) upload(file); event.target.value = ''; }} />
              <button type="button" className="ad-btn" onClick={() => fileInput.current?.click()} disabled={Boolean(busy)}>
                <Camera size={15} /> {busy === 'photo' ? 'Uploading…' : draft.image ? 'Replace picture' : 'Add a picture'}
              </button>
              {draft.image ? <button type="button" className="ad-btn" onClick={() => { set('image', ''); set('previewable', false); }}>Remove</button> : null}
              <small>A clear photograph on a plain wall sells best. Large photos are made smaller for you.</small>
            </div>
          </section>

          <div className="pe-grid">
            <label className="pe-wide">
              Name
              <input ref={first} className="ad-input" required maxLength={120} value={draft.name}
                placeholder="Golden Bloom" onChange={(event) => set('name', event.target.value)} />
            </label>
            <label>
              Category
              <select className="ad-select" value={draft.categoryId} onChange={(event) => set('categoryId', event.target.value)}>
                {AISLES.map((aisle) => (
                  <optgroup key={aisle.id} label={aisle.name}>
                    {categories.filter((category) => category.aisle === aisle.id)
                      .map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                  </optgroup>
                ))}
              </select>
            </label>
            <label>
              Regular price (₦)
              <input className="ad-input" required inputMode="decimal" value={draft.priceNaira} placeholder="85,000"
                onChange={(event) => set('priceNaira', event.target.value)} />
            </label>
            <label>
              Cost to make (₦)
              <input className="ad-input" inputMode="decimal" value={draft.costNaira} placeholder="Moulding, glass, print, labour"
                onChange={(event) => set('costNaira', event.target.value)} />
              <small className={margin && margin.naira < 0 ? 'pe-loss' : undefined}>
                {margin
                  ? `You keep ${money(Math.round(margin.naira * 100))} a piece, ${margin.pct}%${saleOk && !saleEnded ? ', at the sale price' : ''}.`
                  : 'Only you see this. It is how the Money screen works out what each piece earns.'}
              </small>
            </label>
            <label>
              Finish
              <input className="ad-input" maxLength={80} value={draft.finish} placeholder="Black oak"
                onChange={(event) => set('finish', event.target.value)} />
            </label>
            <label>
              Size, as customers see it
              <input className="ad-input" maxLength={80} value={draft.sizeLabel}
                placeholder={draft.width && draft.height ? `${draft.width} x ${draft.height} in` : '36 x 70 in'}
                onChange={(event) => set('sizeLabel', event.target.value)} />
            </label>
          </div>

          {/* THE SALE. The regular price above never changes; the sale sits on
              top of it and, with an end date, comes off by itself. */}
          <fieldset className={draft.onSale ? 'pe-fieldset pe-sale is-on' : 'pe-fieldset pe-sale'}>
            <legend>Sale</legend>
            <label className="pe-check">
              <input type="checkbox" checked={draft.onSale} disabled={!(regularValue > 0)}
                onChange={(event) => {
                  const on = event.target.checked;
                  setDraft((current) => ({
                    ...current, onSale: on,
                    salePriceNaira: on && !current.salePriceNaira && regularValue > 0 ? String(discounted(regularValue, 20)) : current.salePriceNaira,
                  }));
                }} />
              <span><b>Put this piece on sale</b><small>Customers see the regular price crossed out and a sale badge on the picture.</small></span>
            </label>
            {draft.onSale ? (
              <>
                <div className="pe-sale-steps" role="group" aria-label="Quick discount">
                  {SALE_STEPS.map((pct) => (
                    <button type="button" key={pct} aria-pressed={salePct === pct}
                      onClick={() => set('salePriceNaira', String(discounted(regularValue, pct)))}>{pct}% off</button>
                  ))}
                </div>
                <div className="pe-grid">
                  <label>
                    Sale price (₦)
                    <input className="ad-input" inputMode="decimal" required value={draft.salePriceNaira} placeholder="68,000"
                      onChange={(event) => set('salePriceNaira', event.target.value)} />
                    {draft.salePriceNaira && !saleOk ? <small className="pe-loss">Must be lower than the regular price.</small> : null}
                  </label>
                  <label>
                    Sale ends, if it does
                    <input className="ad-input" type="date" min={today} value={draft.saleEndsOn}
                      onChange={(event) => set('saleEndsOn', event.target.value)} />
                    <small>{draft.saleEndsOn ? 'Back to the regular price the day after.' : 'Leave empty to keep it on sale until you turn it off.'}</small>
                  </label>
                </div>
                {saleOk ? (
                  <div className={saleEnded ? 'pe-sale-preview is-ended' : 'pe-sale-preview'} aria-live="polite">
                    <span className="sale-tag">−{salePct}%</span>
                    <span><s>{money(Math.round(regularValue * 100))}</s> <b>{money(Math.round(saleValue * 100))}</b></span>
                    <small>{saleEnded ? `This sale ended on ${draft.saleEndsOn}. Set a new date or turn it off.` : `Customers save ${money(Math.round((regularValue - saleValue) * 100))}.`}</small>
                  </div>
                ) : null}
              </>
            ) : null}
          </fieldset>

          {/* Real measurements, separate from the label, because the label may
              say "3 frames per room" and the wall preview needs numbers. */}
          <fieldset className="pe-fieldset">
            <legend>Measurements, for the wall preview</legend>
            <div className="pe-grid is-dims">
              <label>Width (in)<input className="ad-input" required={measurementsRequired} inputMode="decimal" value={draft.width} onChange={(event) => set('width', event.target.value)} /></label>
              <label>Height (in)<input className="ad-input" required={measurementsRequired} inputMode="decimal" value={draft.height} onChange={(event) => set('height', event.target.value)} /></label>
              <label>Panels<input className="ad-input" inputMode="numeric" value={draft.pieces} onChange={(event) => set('pieces', event.target.value)} /></label>
              {pieces > 1 ? (
                <label>
                  Hung as
                  <select className="ad-select" value={draft.layout} onChange={(event) => set('layout', event.target.value as Draft['layout'])}>
                    <option value="row">One row</option>
                    <option value="grid">A grid</option>
                  </select>
                </label>
              ) : null}
              <label>
                Shape
                <select className="ad-select" value={draft.shape} onChange={(event) => set('shape', event.target.value as Draft['shape'])}>
                  <option value="rect">Rectangle</option>
                  <option value="round">Round</option>
                  <option value="arch">Arch</option>
                </select>
              </label>
            </div>
            <small>{decor ? 'Leave both measurements blank if unknown. Add accurate dimensions before enabling the space preview.' : 'Size of one panel. Three 28 × 48 in panels: width 28, height 48, panels 3.'}</small>
          </fieldset>

          <label className="pe-blurb">
            <span>
              Description
              {AI_ENABLED ? (
                <button type="button" className="ad-btn pe-write" onClick={write} disabled={Boolean(busy) || !draft.name}
                  title="Drafts a description in your shop's voice from the details above. Anything you have typed is used as notes.">
                  <Sparkles size={14} /> {busy === 'write' ? 'Writing…' : 'Write it for me'}
                </button>
              ) : null}
            </span>
            <textarea className="ad-area" maxLength={600} value={draft.blurb}
              placeholder="One or two sentences on what this piece does on a wall."
              onChange={(event) => set('blurb', event.target.value)} />
          </label>

          <div className="pe-checks">
            <label className="pe-check">
              <input type="checkbox" checked={draft.madeToOrder} onChange={(event) => set('madeToOrder', event.target.checked)} />
              <span><b>Made to order</b><small>Not kept in stock. No stock count.</small></span>
            </label>
            {draft.madeToOrder ? (
              <label className="pe-lead">
                Working days to make
                <input className="ad-input" inputMode="numeric" value={draft.leadTimeDays} placeholder="10"
                  onChange={(event) => set('leadTimeDays', event.target.value)} />
              </label>
            ) : null}
            <label className="pe-check">
              <input type="checkbox" checked={draft.featured} onChange={(event) => set('featured', event.target.checked)} />
              <span><b>Show on the home page</b><small>Among the featured pieces at the top of the shop.</small></span>
            </label>
            <label className="pe-check">
              <input type="checkbox" checked={draft.previewable} disabled={!draft.image}
                onChange={(event) => set('previewable', event.target.checked)} />
              <span><b>Offer space preview</b><small>Use clean artwork or a transparent decor cutout. Available, priced pieces appear in the framing studio’s Your space picker.</small></span>
            </label>
          </div>

          <fieldset className="pe-fieldset">
            <legend>Where it shows</legend>
            <div className="pe-status" role="radiogroup">
              {STATUS_CHOICES.map((choice) => (
                <label key={choice.id} className={draft.status === choice.id ? 'is-on' : ''}>
                  <input type="radio" name="status" value={choice.id} checked={draft.status === choice.id}
                    onChange={() => set('status', choice.id)} />
                  <b>{choice.label}</b>
                  <small>{choice.hint}</small>
                </label>
              ))}
            </div>
          </fieldset>

          {history.length > 1 ? (
            <details className="pe-history">
              <summary>Price history ({history.length} prices)</summary>
              <ul>
                {[...history].reverse().map((entry, index) => (
                  <li key={`${entry.changedAt}-${index}`}><span>{entry.changedAt}</span><b>{money(entry.priceMinor)}</b></li>
                ))}
              </ul>
            </details>
          ) : null}

          {error ? <p className="ad-fail" role="alert">{error}</p> : null}
        </div>

        <footer className="pe-foot">
          {product ? (
            <button type="button" className="ad-btn pe-delete" onClick={remove} disabled={Boolean(busy) || sold > 0}
              title={sold > 0 ? 'Sold pieces are kept for your records. Take it down instead.' : 'Delete for good'}>
              <Trash2 size={14} /> {busy === 'delete' ? 'Deleting…' : 'Delete'}
            </button>
          ) : <span />}
          <div>
            <button type="button" className="ad-btn" onClick={onClose} disabled={Boolean(busy)}>Cancel</button>
            <button type="submit" className="ad-btn ad-btn-primary" disabled={Boolean(busy)}>
              {busy === 'save' ? 'Saving…' : product ? 'Save changes' : draft.status === 'live' ? 'Add to the website' : 'Save draft'}
            </button>
          </div>
        </footer>
      </form>
    </div>, document.body
  );
}
