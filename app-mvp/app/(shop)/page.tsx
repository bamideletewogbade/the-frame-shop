import { ArrowRight, Truck, Ruler, ShieldCheck } from '@/lib/icons';
import { Artwork } from '@/components/artwork';
import { HeroSizer } from '@/components/hero-sizer';
import { AddToBag } from '@/components/cart';
import { brandById, categoriesFor, featuredFor, money, productsFor, type Product } from '@/data/catalogue';
import { roomById } from '@/data/rooms';
import { liveProducts } from '@/lib/products';

// Read on every request (through a twenty second cache), because the catalogue
// is edited in the back office now and a page frozen at build time would keep
// showing the old prices.
export const dynamic = 'force-dynamic';

const BRAND = 'tfs';
const WHATSAPP = '2348168572880';

/**
 * The three rooms the hero offers. Every number comes from data/rooms.ts.
 *
 * It used to carry its own table of hang points, tuned by eye against the
 * hero's cropped box, which drifted away from the measured ones the /try page
 * and the WhatsApp preview use. The crop is now undone inside the sizer, so
 * there is one set of measurements and three things reading it.
 */
const HERO_ROOMS = ['living-room', 'bedroom', 'hotel-room'].flatMap((id) => {
  const room = roomById(id);
  if (!room) return [];
  return [{
    id: room.id,
    name: room.name,
    photo: room.photo,
    widthPerInch: room.placement.widthPerInch,
    centreX: room.placement.hang.x,
    centreY: room.placement.hang.y,
    tilt: room.placement.tilt,
    reference: room.placement.reference,
  }];
});

/** Only pieces whose image is the artwork itself. See `previewable`. */
const heroPieces = (list: Product[]) => list
  .filter((product) => product.previewable && product.image)
  .map((product) => ({
    slug: product.slug,
    name: product.name,
    image: product.image,
    widthInches: product.dims.width,
    heightInches: product.dims.height,
  }));


export default async function Home() {
  const list = await liveProducts();
  const HERO_PIECES = heroPieces(list);
  const brand = brandById(BRAND)!;
  const categories = categoriesFor(BRAND);
  const featured = featuredFor(list, BRAND);
  const all = productsFor(list, BRAND);

  return (
    <main>
      {/*
        Full bleed, split, and the right half runs off the edge of the screen.

        The left panel says what this is. The right half is the product itself,
        working: a real room, a real frame, and a corner you drag to change the
        size. Every other frame shop opens with a photograph of a frame. This
        one opens with the question its customers actually have, already being
        answered.

        The strip underneath is the whole journey in three steps, so nobody has
        to hunt for the way through.
      */}
      <section className="hero-bleed">
        <div className="hero-panel">
          <div className="hero-copy">
            <p className="eyebrow">{brand.tagline}</p>
            <h1 className="hero-title">
              <span>The wall is</span>
              <span>the last thing</span>
              <span>anyone <em>finishes.</em></span>
            </h1>
            <p className="hero-lede">
              Wall frames sized properly for the room they are going into, and delivered nationwide.
              Buy a piece here, or send us the wall and we will work it out with you.
            </p>
            <div className="hero-actions">
              <a className="btn btn-brass" href="/try"><Ruler size={16} /> See it on your wall</a>
              <a className="btn btn-ghost" href="#shop">Shop the frames <ArrowRight size={16} /></a>
            </div>
            <dl className="hero-facts">
              <div><dt>2 to 4 days</dt><dd>Lagos delivery</dd></div>
              <div><dt>Nationwide</dt><dd>Quoted before you pay</dd></div>
              <div><dt>Any size</dt><dd>Made to order</dd></div>
            </dl>
          </div>
        </div>

        {/* Not a picture of the product. The product, working. See
            components/hero-sizer.tsx for why this replaced a rotating collage. */}
        <HeroSizer rooms={HERO_ROOMS} pieces={HERO_PIECES} />
      </section>

      {/* The shortest route through the business, said once, near the top.
          Each step is a link to the thing it describes, so the strip is the
          navigation rather than a description of it. */}
      <section className="shell steps" aria-label="How it works">
        <a href="/try">
          <span className="steps-n">01</span>
          <strong>Find your size</strong>
          <small>Photograph your wall and we measure it. The piece is drawn at the size it really is.</small>
          <em>Size my wall <ArrowRight size={14} /></em>
        </a>
        <a href="#shop">
          <span className="steps-n">02</span>
          <strong>Choose the piece</strong>
          <small>Single frames, split panels, gallery sets. Every price on the page, nothing to request.</small>
          <em>Browse the shop <ArrowRight size={14} /></em>
        </a>
        <a href={`https://wa.me/${WHATSAPP}`} target="_blank" rel="noreferrer">
          <span className="steps-n">03</span>
          <strong>Order and we deliver</strong>
          <small>Your cart goes to WhatsApp with sizes and total. Delivery confirmed before you pay.</small>
          <em>Talk to the shop <ArrowRight size={14} /></em>
        </a>
      </section>

      <section className="shell section" id="shop">
        <div className="section-head">
          <div>
            <p className="eyebrow">The shop</p>
            <h2>Ready to hang</h2>
            <p>Every piece comes finished, wired and ready for the wall. Sizes are the finished frame, not the print.</p>
          </div>
        </div>

        <nav className="filters" aria-label="Categories">
          <a href="#shop" aria-current="true">Everything</a>
          {categories.map((category) => (
            <a key={category.id} href={`#${category.id}`}>{category.name}</a>
          ))}
        </nav>

        <div className="grid">
          {featured.map((product) => (
            <article className="card" key={product.id}>
              <a href={`/shop/${product.slug}`}>
                <Artwork src={product.image} alt={product.name} shape={product.dims.shape} />
              </a>
              <h3><a href={`/shop/${product.slug}`}>{product.name}</a></h3>
              <p className="card-meta">{product.sizeLabel} · {product.finish}</p>
              <div className="card-foot">
                <span className="price">{money(product.priceMinor)}</span>
                {product.madeToOrder ? <span className="made">Made to order</span> : <AddToBag slug={product.slug} label="Add" />}
              </div>
            </article>
          ))}
        </div>
      </section>

      {categories.map((category) => {
        const items = all.filter((product) => product.categoryId === category.id);
        if (!items.length) return null;
        return (
          <section className="shell section" id={category.id} key={category.id}>
            <div className="section-head">
              <div>
                <h2>{category.name}</h2>
                <p>{category.blurb}</p>
              </div>
            </div>
            <div className="grid">
              {items.map((product) => (
                <article className="card" key={product.id}>
                  <a href={`/shop/${product.slug}`}>
                    <Artwork src={product.image} alt={product.name} shape={product.dims.shape} />
                  </a>
                  <h3><a href={`/shop/${product.slug}`}>{product.name}</a></h3>
                  <p className="card-meta">{product.sizeLabel} · {product.finish}</p>
                  <div className="card-foot">
                    <span className="price">{money(product.priceMinor)}</span>
                    {product.madeToOrder ? <span className="made">Made to order</span> : <AddToBag slug={product.slug} label="Add" />}
                  </div>
                </article>
              ))}
            </div>
          </section>
        );
      })}

      <section className="projects-room">
        <div className="shell">
          <p className="eyebrow">Projects</p>
          <h2>Hotels, short-lets and interior designers.</h2>
          <p>
            Whole floors, repeated room sets and commissioned pieces. We quote per room, install
            ourselves, and work to your handover date.
          </p>
          <div className="project-grid">
            {/* Real photographs rather than three empty placeholders. This is
                the section that sells a whole floor of a hotel, so it was the
                worst place on the site to be showing nothing. */}
            <article>
              <Artwork src="install-bedroom.jpg" alt="A two panel piece installed over a headboard" ratio="4 / 3" />
              <h3>Repeated room sets</h3>
              <p>One specification, priced per room and rolled out across a floor.</p>
            </article>
            <article>
              <Artwork src="hero-canvas.jpg" alt="A large commissioned piece in a reception area" ratio="4 / 3" />
              <h3>Reception and lobby</h3>
              <p>The large single piece that carries a double height wall.</p>
            </article>
            <article>
              <Artwork src="portrait.jpg" alt="Frames being prepared for installation" ratio="4 / 3" />
              <h3>Installation</h3>
              <p>We hang it. Templates, fixings and a straight line, done once.</p>
            </article>
          </div>
          <div className="hero-actions">
            <a className="btn btn-solid" href="/projects">See the projects room <ArrowRight size={16} /></a>
          </div>
        </div>
      </section>

      <section className="shell section" id="visit">
        <div className="grid">
          <article className="card">
            <Ruler size={22} color="#9A7433" />
            <h3 style={{ marginTop: 12 }}>Sized for the wall</h3>
            <p className="card-meta">Send a photograph with a door or sofa in it and we will tell you what size actually works.</p>
          </article>
          <article className="card">
            <Truck size={22} color="#9A7433" />
            <h3 style={{ marginTop: 12 }}>Nationwide delivery</h3>
            <p className="card-meta">Lagos within days. Everywhere else quoted when you order, before you pay.</p>
          </article>
          <article className="card">
            <ShieldCheck size={22} color="#9A7433" />
            <h3 style={{ marginTop: 12 }}>Made properly</h3>
            <p className="card-meta">Premium finish, wired and ready to hang. Made to order pieces confirmed before production.</p>
          </article>
        </div>
      </section>
    </main>
  );
}
