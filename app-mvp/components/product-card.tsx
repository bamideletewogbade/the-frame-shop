import { Artwork } from '@/components/artwork';
import { AddToBag } from '@/components/cart';
import { fewLeft, money, percentOff, soldOut, type Product } from '@/data/catalogue';

/**
 * One piece in a grid. The same card on the home page, the shop and "goes with
 * this", so a price or a button never looks different in two places.
 *
 * ON SALE, a swing tag hangs from the top corner of the picture, the way a
 * price tag hangs off a frame in the shop, and the regular price sits crossed
 * out beside the sale one.
 */
export function ProductCard({ product, add = true }: { product: Product; add?: boolean }) {
  const out = soldOut(product);
  const few = fewLeft(product);
  const off = percentOff(product);
  return (
    <article className={out ? 'card is-sold-out' : off ? 'card is-on-sale' : 'card'}>
      <a href={`/shop/${product.slug}`} className="card-art">
        <Artwork src={product.image} alt={product.name} shape={product.dims.shape} />
        {out ? (
          <span className="stock-badge">Sold out</span>
        ) : product.madeToOrder ? (
          <span className="stock-badge">Made to order</span>
        ) : few ? (
          <span className="stock-badge is-few">Only {few} left</span>
        ) : null}
        {off && !out ? <SaleTag off={off} /> : null}
      </a>
      <h3><a href={`/shop/${product.slug}`}>{product.name}</a></h3>
      <p className="card-meta">{product.sizeLabel} · {product.finish}</p>
      <div className="card-foot">
        <span className="price-pair">
          <span className={off ? 'price is-sale' : 'price'}>{money(product.priceMinor)}</span>
          {off && product.wasMinor ? <s className="price-was" aria-label={`Regular price ${money(product.wasMinor)}`}>{money(product.wasMinor)}</s> : null}
        </span>
        {!add ? null : out ? <span className="made">Sold out</span> : <AddToBag slug={product.slug} label="Add" />}
      </div>
    </article>
  );
}

/** The swing tag: "Sale" over the percentage, hung on a string from a nail. */
export function SaleTag({ off, large = false }: { off: number; large?: boolean }) {
  return (
    <span className={large ? 'sale-swing is-large' : 'sale-swing'} aria-label={`On sale, ${off}% off`}>
      <i aria-hidden="true" />
      <span><small>Sale</small><b>−{off}%</b></span>
    </span>
  );
}
