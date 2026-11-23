import { ArrowLeft, Ruler } from '@/lib/icons';
import { Artwork } from '@/components/artwork';
import { AddToBag, BuyBar } from '@/components/cart';
import { ProductCard, SaleTag } from '@/components/product-card';
import { fewLeft, money, percentOff, relatedTo, soldOut } from '@/data/catalogue';

/** "30 November", from YYYY-MM-DD, without letting a timezone move the day. */
const saleEnd = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-NG', { day: 'numeric', month: 'long', timeZone: 'UTC' });
import { liveProduct, liveProducts } from '@/lib/products';
import { getSettings } from '@/lib/settings';
import { deliveryLine } from '@/data/settings';
import { jsonLd, pageMeta, productImageUrl, productSchema } from '@/lib/seo';
import { reviewsForProduct } from '@/lib/reviews';
import { ReviewList, ReviewSummary } from '@/components/review-list';

export const dynamic = 'force-dynamic';

/**
 * Every product page used to carry the site's default title, so thirteen
 * different pieces all read "The Frame Shop | Wall frames for elegant homes and
 * hotels" in the browser tab and in a search result. A customer comparing three
 * frames in three tabs could not tell them apart, and a search engine was given
 * one page's worth of signal for the whole catalogue.
 */
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const product = await liveProduct(slug);
  if (!product) return { title: 'Piece not found | The Frame Shop', robots: { index: false } };

  return pageMeta({
    title: `${product.name}, ${product.sizeLabel} | The Frame Shop`,
    description: `${product.name} in ${product.finish}, ${product.sizeLabel}, ${money(product.priceMinor)}. ${product.blurb}`,
    path: `/shop/${product.slug}`,
    image: product.image ? productImageUrl(product.image) : undefined,
  });
}

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  // Drafts and hidden pieces answer "not here", the same as a piece that never
  // existed. A draft is not public until Ope says it is.
  const [list, { delivery }, reviews] = await Promise.all([liveProducts(), getSettings(), reviewsForProduct(slug)]);
  const product = list.find((item) => item.slug === slug);

  if (!product) {
    return (
      <main className="shell section">
        <h1>That piece is not here</h1>
        <p style={{ color: 'var(--warm)' }}>It may have sold or been renamed.</p>
        <a className="btn btn-line" href="/shop" style={{ marginTop: 20 }}><ArrowLeft size={16} /> Back to the shop</a>
      </main>
    );
  }

  const related = relatedTo(list, product, 4);
  const off = percentOff(product);

  return (
    <main className="product-page-pad">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(productSchema(product, soldOut(product), reviews)) }} />
      <div className="shell product">
        {/*
          Uncropped, and loaded first.

          The slot used to be a fixed 4:5 with a 4:3 exception for landscape
          pieces, and every photograph was cropped to fit it. The files in the
          catalogue run from 0.48 to 1.41 in aspect ratio, so the tall artwork
          lost about forty percent of its height on the one page where the
          customer is deciding whether to buy it.

          `ratio` is now the piece's REAL dimensions, and it is used only when
          there is no photograph, so an empty slot is the shape of the frame
          rather than a generic rectangle.
        */}
        <div className="product-art">
        {off && !soldOut(product) ? <SaleTag off={off} large /> : null}
        <Artwork
          src={product.image}
          alt={product.name}
          tag={product.finish}
          shape={product.dims.shape}
          ratio={product.dims.width > 0 && product.dims.height > 0 ? `${product.dims.width} / ${product.dims.height}` : undefined}
          fit="whole"
          priority
        />
        </div>
        <div>
          <a className="back-link" href="/shop" style={{ color: 'var(--warm)', fontSize: '.875rem' }}>
            <ArrowLeft size={14} aria-hidden="true" />Back to the shop
          </a>
          <h1 style={{ marginTop: 14 }}>{product.name}</h1>
          {reviews.length ? <a href="#reviews-heading" className="rv-jump"><ReviewSummary reviews={reviews} /></a> : null}
          <p className={off ? 'product-price is-sale' : 'product-price'}>{money(product.priceMinor)}</p>
          {off && product.wasMinor ? (
            <p className="product-sale">
              <s aria-label={`Regular price ${money(product.wasMinor)}`}>{money(product.wasMinor)}</s>
              <span className="save">Save {money(product.wasMinor - product.priceMinor)} · {off}% off</span>
              {product.saleEndsOn ? <span className="ends">Sale price until {saleEnd(product.saleEndsOn)}.</span> : null}
            </p>
          ) : null}

          <dl className="spec">
            <div><dt>Size</dt><dd>{product.sizeLabel}</dd></div>
            <div><dt>Finish</dt><dd>{product.finish}</dd></div>
            <div><dt>Availability</dt><dd>{
              product.madeToOrder ? `Made to order, about ${product.leadTimeDays || delivery.madeToOrderDays} working days`
                : soldOut(product) ? 'Sold out for now'
                  : fewLeft(product) ? `Only ${fewLeft(product)} left, ready to ship`
                    : 'In stock, ready to ship'
            }</dd></div>
            <div><dt>Delivery</dt><dd>{product.madeToOrder ? 'Once it is made: ' : ''}{deliveryLine(delivery)}</dd></div>
          </dl>

          <p style={{ color: 'var(--warm)' }}>{product.blurb}</p>

          <div className="buy">
            <AddToBag slug={product.slug} />
            {/*
              OFFERED ONLY WHERE IT WORKS.

              The wall preview can only hang pieces whose image is the artwork
              itself, which is what `previewable` marks. The button used to show
              on all thirteen products, and on the ten without clean artwork it
              sent the customer to /try where a DIFFERENT piece was selected and
              the one they asked for was not mentioned anywhere. A button that
              makes a promise the next page silently breaks is worse than no
              button, so on those pieces the WhatsApp route below carries the
              same question to a person who can answer it.

              This whole branch disappears the day a proper product shoot lands
              and `previewable` is deleted.
            */}
            {product.previewable ? (
              <a className="btn btn-line" href={`/try?piece=${product.slug}`}>
                <Ruler size={16} /> See it on your wall
              </a>
            ) : null}
            <a
              className="btn btn-line"
              href={`https://wa.me/2348168572880?text=${encodeURIComponent(
                soldOut(product)
                  ? `Hello! The ${product.name}, ${product.sizeLabel} in ${product.finish}, shows sold out. Will it be back, or can you make one?`
                  : `Hello! I am looking at the ${product.name}, ${product.sizeLabel} in ${product.finish} (${money(product.priceMinor)}). `,
              )}`}
              target="_blank"
              rel="noreferrer"
            >
              {soldOut(product) ? 'Ask when it is back' : 'Ask on WhatsApp'}
            </a>
          </div>
        </div>
      </div>

      <ReviewList reviews={reviews} title="What customers say" />

      {related.length > 0 ? (
        <section className="shell section">
          <div className="section-head"><h2>You might also like</h2></div>
          <div className="grid">
            {related.map((item) => <ProductCard key={item.id} product={item} />)}
          </div>
        </section>
      ) : null}
      <BuyBar slug={product.slug} />
    </main>
  );
}
