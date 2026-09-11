import { ArrowLeft, Ruler } from '@/lib/icons';
import { Artwork } from '@/components/artwork';
import { AddToBag, BuyBar } from '@/components/cart';
import { money, productBySlug, relatedTo } from '@/data/catalogue';

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const product = productBySlug(slug);

  if (!product) {
    return (
      <main className="shell section">
        <h1>That piece is not here</h1>
        <p style={{ color: 'var(--warm)' }}>It may have sold or been renamed.</p>
        <a className="btn btn-line" href="/#shop" style={{ marginTop: 20 }}><ArrowLeft size={16} /> Back to the shop</a>
      </main>
    );
  }

  const related = relatedTo(product);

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
          <a className="back-link" href="/#shop" style={{ color: 'var(--warm)', fontSize: '.875rem' }}>
            <ArrowLeft size={14} style={{ verticalAlign: 'middle' }} /> Back to the shop
          </a>
          <h1 style={{ marginTop: 14 }}>{product.name}</h1>
          <p className="product-price">{money(product.priceMinor)}</p>

          <dl className="spec">
            <div><dt>Size</dt><dd>{product.sizeLabel}</dd></div>
            <div><dt>Finish</dt><dd>{product.finish}</dd></div>
            <div><dt>Lead time</dt><dd>{product.madeToOrder ? 'Made to order, about two weeks' : 'In stock, ready to ship'}</dd></div>
          </dl>

          <p style={{ color: 'var(--warm)' }}>{product.blurb}</p>

          <div className="buy">
            <AddToBag slug={product.slug} />
            {/* Second in the row, not first, because the cart is still the
                action. But it comes before asking a person, since seeing the
                size answers the question most people would have messaged to ask. */}
            <a className="btn btn-line" href={`/try?piece=${product.slug}`}>
              <Ruler size={16} /> See it on your wall
            </a>
            <a
              className="btn btn-line"
              href={`https://wa.me/2348168572880?text=${encodeURIComponent(
                `Hello! I am looking at the ${product.name}, ${product.sizeLabel} in ${product.finish} (${money(product.priceMinor)}). `,
              )}`}
              target="_blank"
              rel="noreferrer"
            >
              Ask about this piece
            </a>
          </div>

          <p className="reassure">
            Not sure about the size? <a href={`/try?piece=${product.slug}`}>Put it on your own wall</a> and
            see how big {product.sizeLabel} really is, or send a photograph on WhatsApp and a person will
            tell you what fits before you pay for anything.
          </p>
        </div>
      </div>

      {related.length > 0 ? (
        <section className="shell section">
          <div className="section-head"><h2>Goes with this</h2></div>
          <div className="grid">
            {related.map((item) => (
              <article className="card" key={item.id}>
                <a href={`/shop/${item.slug}`}><Artwork src={item.image} alt={item.name} shape={item.dims.shape} /></a>
                <h3><a href={`/shop/${item.slug}`}>{item.name}</a></h3>
                <p className="card-meta">{item.sizeLabel} · {item.finish}</p>
                <div className="card-foot"><span className="price">{money(item.priceMinor)}</span></div>
              </article>
            ))}
          </div>
        </section>
      ) : null}
      <BuyBar slug={product.slug} />
    </main>
  );
}
