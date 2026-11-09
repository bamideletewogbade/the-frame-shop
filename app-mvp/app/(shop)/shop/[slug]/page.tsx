import { ArrowLeft, Ruler } from '@/lib/icons';
import { Artwork } from '@/components/artwork';
import { AddToBag, BuyBar } from '@/components/cart';
import { ProductCard } from '@/components/product-card';
import { fewLeft, money, relatedTo, soldOut } from '@/data/catalogue';
import { liveProduct, liveProducts } from '@/lib/products';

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
  if (!product) return { title: 'Piece not found | The Frame Shop' };

  return {
    title: `${product.name}, ${product.sizeLabel} | The Frame Shop`,
    description: `${product.name} in ${product.finish}, ${product.sizeLabel}, ${money(product.priceMinor)}. ${product.blurb}`,
  };
}

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  // Drafts and hidden pieces answer "not here", the same as a piece that never
  // existed. A draft is not public until Ope says it is.
  const list = await liveProducts();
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

  const related = relatedTo(list, product);

  return (
    <main className="product-page-pad">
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
        <Artwork
          src={product.image}
          alt={product.name}
          tag={product.finish}
          shape={product.dims.shape}
          ratio={`${product.dims.width} / ${product.dims.height}`}
          fit="whole"
          priority
        />
        <div>
          <a className="back-link" href="/shop" style={{ color: 'var(--warm)', fontSize: '.875rem' }}>
            <ArrowLeft size={14} style={{ verticalAlign: 'middle' }} /> Back to the shop
          </a>
          <h1 style={{ marginTop: 14 }}>{product.name}</h1>
          <p className="product-price">{money(product.priceMinor)}</p>

          <dl className="spec">
            <div><dt>Size</dt><dd>{product.sizeLabel}</dd></div>
            <div><dt>Finish</dt><dd>{product.finish}</dd></div>
            <div><dt>Availability</dt><dd>{
              product.madeToOrder ? `Made to order, about ${product.leadTimeDays ? `${product.leadTimeDays} days` : 'two weeks'}`
                : soldOut(product) ? 'Sold out for now'
                  : fewLeft(product) ? `Only ${fewLeft(product)} left, ready to ship`
                    : 'In stock, ready to ship'
            }</dd></div>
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
              {soldOut(product) ? 'Ask when it is back' : 'Ask about this piece'}
            </a>
          </div>

          {/* Same rule as the button above: only offer the preview where it can
              actually show this piece. The WhatsApp half of the sentence works
              for everything, so a piece without clean artwork keeps the reassurance
              and loses only the link that would have disappointed. */}
          <p className="reassure">
            Not sure about the size?{' '}
            {product.previewable ? (
              <>
                <a href={`/try?piece=${product.slug}`}>Put it on your own wall</a> and see how big{' '}
                {product.sizeLabel} really is, or send a photograph on WhatsApp and a person will
                tell you what fits before you pay for anything.
              </>
            ) : (
              <>
                Send a photograph of your wall on WhatsApp and a person will tell you whether{' '}
                {product.sizeLabel} is right for it, before you pay for anything.
              </>
            )}
          </p>
        </div>
      </div>

      {related.length > 0 ? (
        <section className="shell section">
          <div className="section-head"><h2>Goes with this</h2></div>
          <div className="grid">
            {related.map((item) => <ProductCard key={item.id} product={item} />)}
          </div>
        </section>
      ) : null}
      <BuyBar slug={product.slug} />
    </main>
  );
}
