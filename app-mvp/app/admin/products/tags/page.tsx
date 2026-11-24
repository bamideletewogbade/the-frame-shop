'use client';

import { useEffect, useMemo, useState } from 'react';
import { LogoMark } from '@/components/logo';
import { QrCode } from '@/components/qr-code';
import { money, percentOff, type Product } from '@/data/catalogue';

/**
 * Price tags for the pieces on the shop floor, fifteen to an A4 sheet.
 *
 * Each tag has the name, size, finish and price, and a QR code that opens the
 * piece's page on the website: the other sizes, the frame colours, "see it on
 * your wall", and buying it to be delivered instead of carrying it home.
 *
 * The price is printed, so a tag is out of date the moment the price changes.
 * Reprint after changing a price or ending a sale.
 */

/** The public shop, even when the back office is opened on localhost or the vercel.app address. */
function shopAddress() {
  const origin = window.location.origin;
  return /localhost|127\.0\.0\.1|vercel\.app/.test(origin) ? 'https://theframestore.com.ng' : origin;
}

const saleEnd = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', timeZone: 'UTC' });

type Tag = { key: string; kind: 'piece'; product: Product } | { key: string; kind: 'custom' };

export default function PriceTags() {
  const [products, setProducts] = useState<Product[] | null>(null);
  const [copies, setCopies] = useState<Record<string, number>>({});
  const [customSign, setCustomSign] = useState(false);
  const [base, setBase] = useState('https://theframestore.com.ng');
  const [error, setError] = useState('');

  useEffect(() => {
    setBase(shopAddress());
    fetch('/api/admin/products', { cache: 'no-store' })
      .then(async (response) => {
        const data = await response.json() as { products?: Product[]; error?: string };
        if (!response.ok) throw new Error(data.error || 'The products could not be loaded.');
        const list = (data.products ?? []).filter((product) => product.slug !== 'custom-frame');
        setProducts(list);
        // Pieces on the website start ticked, one tag each.
        setCopies(Object.fromEntries(list.filter((product) => product.status === 'live').map((product) => [product.slug, 1])));
      })
      .catch((failure: Error) => { setProducts([]); setError(failure.message); });
  }, []);

  const tags: Tag[] = useMemo(() => {
    const list: Tag[] = [];
    for (const product of products ?? []) {
      for (let n = 0; n < (copies[product.slug] ?? 0); n += 1) list.push({ key: `${product.slug}-${n}`, kind: 'piece', product });
    }
    if (customSign) list.push({ key: 'custom', kind: 'custom' });
    return list;
  }, [products, copies, customSign]);

  const setCount = (slug: string, count: number) =>
    setCopies((current) => ({ ...current, [slug]: Math.max(0, Math.min(20, Math.round(count) || 0)) }));
  const allLive = () => setCopies(Object.fromEntries((products ?? []).filter((p) => p.status === 'live').map((p) => [p.slug, 1])));

  return (
    <div className="pt-page">
      <div className="pt-tools">
        <div className="pt-head">
          <a className="ad-btn" href="/admin/products">Back to Products</a>
          <h1>Price tags</h1>
          <button type="button" className="ad-btn ad-btn-primary" disabled={!tags.length} onClick={() => window.print()}>
            Print {tags.length ? `${tags.length} tag${tags.length === 1 ? '' : 's'}` : 'tags'}
          </button>
        </div>
        <p className="muted">
          Fifteen tags fit on an A4 sheet. The QR code opens the piece on the website, so customers can see other sizes and
          colours or order it for delivery. <b>Reprint a tag when you change its price or a sale ends.</b>
        </p>
        {error ? <p className="ad-fail" role="alert">{error}</p> : null}
        {!products ? <p className="muted">Loading the pieces...</p> : null}

        {products?.length ? (
          <div className="pt-pick">
            <div className="pt-pick-actions">
              <button type="button" className="ad-btn" onClick={allLive}>Every piece on the website</button>
              <button type="button" className="ad-btn" onClick={() => setCopies({})}>Clear</button>
            </div>
            <label className="pt-row pt-custom">
              <input type="checkbox" checked={customSign} onChange={(e) => setCustomSign(e.target.checked)} />
              <span><b>Custom framing sign</b><small>A QR code to the framing page, for the counter or the wall</small></span>
            </label>
            {products.map((product) => (
              <div className="pt-row" key={product.slug}>
                <label>
                  <input type="checkbox" checked={(copies[product.slug] ?? 0) > 0}
                    onChange={(e) => setCount(product.slug, e.target.checked ? 1 : 0)} />
                  <span>
                    <b>{product.name}</b>
                    <small>{product.sizeLabel} · {money(product.priceMinor)}{product.status !== 'live' ? ' · not on the website' : ''}</small>
                  </span>
                </label>
                <input className="ad-input" type="number" min={0} max={20} value={copies[product.slug] ?? 0}
                  aria-label={`How many tags for ${product.name}`} onChange={(e) => setCount(product.slug, Number(e.target.value))} />
              </div>
            ))}
          </div>
        ) : null}
      </div>

      {tags.length ? (
        <div className="pt-sheet" aria-label="Tags to print">
          {tags.map((tag) => tag.kind === 'custom' ? (
            <article className="pt-tag pt-tag-custom" key={tag.key}>
              <header><LogoMark size={16} /> The Frame Shop</header>
              <h2>Custom framing</h2>
              <p>Your photo or one of ours, printed and framed. Choose a size and see the price.</p>
              <div className="pt-foot">
                <span className="pt-scan">Scan to start</span>
                <QrCode value={`${base}/custom`} size={92} label="QR code to the custom framing page" />
              </div>
            </article>
          ) : (
            <article className="pt-tag" key={tag.key}>
              <header><LogoMark size={16} /> The Frame Shop</header>
              <h2>{tag.product.name}</h2>
              <p>{tag.product.sizeLabel}{tag.product.finish ? ` · ${tag.product.finish}` : ''}</p>
              <div className="pt-foot">
                <div className="pt-price">
                  <strong>{money(tag.product.priceMinor)}</strong>
                  {percentOff(tag.product) && tag.product.wasMinor ? (
                    <small><s>{money(tag.product.wasMinor)}</s>{tag.product.saleEndsOn ? ` until ${saleEnd(tag.product.saleEndsOn)}` : ''}</small>
                  ) : null}
                  {tag.product.madeToOrder ? <small>Made to order</small> : null}
                  <span className="pt-scan">{tag.product.previewable ? 'Scan: sizes, colours, see it on your wall' : 'Scan: sizes, colours, delivery'}</span>
                </div>
                <QrCode value={`${base}/shop/${tag.product.slug}`} size={78} label={`QR code for ${tag.product.name}`} />
              </div>
            </article>
          ))}
        </div>
      ) : null}
    </div>
  );
}
