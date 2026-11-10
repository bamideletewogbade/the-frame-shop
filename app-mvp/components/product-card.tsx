import { Artwork } from '@/components/artwork';
import { AddToBag } from '@/components/cart';
import { fewLeft, money, soldOut, type Product } from '@/data/catalogue';

/**
 * One piece in a grid. The same card on the home page, the shop and "goes with
 * this", so a price or a button never looks different in two places.
 */
export function ProductCard({ product, add = true }: { product: Product; add?: boolean }) {
  const out = soldOut(product);
  const few = fewLeft(product);
  return (
    <article className={out ? 'card is-sold-out' : 'card'}>
      <a href={`/shop/${product.slug}`} className="card-art">
        <Artwork src={product.image} alt={product.name} shape={product.dims.shape} />
        {out ? (
          <span className="stock-badge">Sold out</span>
        ) : product.madeToOrder ? (
          <span className="stock-badge">Made to order</span>
        ) : few ? (
          <span className="stock-badge is-few">Only {few} left</span>
        ) : null}
      </a>
      <h3><a href={`/shop/${product.slug}`}>{product.name}</a></h3>
      <p className="card-meta">{product.sizeLabel} · {product.finish}</p>
      <div className="card-foot">
        <span className="price">{money(product.priceMinor)}</span>
        {!add ? null : out ? <span className="made">Sold out</span> : <AddToBag slug={product.slug} label="Add" />}
      </div>
    </article>
  );
}
