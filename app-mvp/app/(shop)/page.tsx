import { ArrowRight, MessageCircle, ShieldCheck, Truck } from '@/lib/icons';
import { Artwork } from '@/components/artwork';
import { ProductCard } from '@/components/product-card';
import { HeroCarousel, type Slide } from '@/components/hero-carousel';
import { featuredFor, productsFor, soldOut, type Product } from '@/data/catalogue';
import { liveProducts } from '@/lib/products';
import { CustomerReviews } from '@/components/customer-reviews';
import { getSettings } from '@/lib/settings';
import { lagosTime, outsideTime } from '@/data/settings';
import { CampaignFeature } from '@/components/campaign';
import { jsonLd, pageMeta, storeSchema } from '@/lib/seo';
import { approvedReviews } from '@/lib/reviews';

export const metadata = pageMeta({
  title: 'The Frame Shop | Wall frames and decor in Lagos, delivered nationwide',
  description:
    'Ready-to-hang wall frames, statement art and home decor from our Lagos studio. Custom framing for your own photos, delivered across Nigeria. Order online or on WhatsApp.',
  path: '/',
});

// Read on every request (through a twenty second cache), because the catalogue
// is edited in the back office now and a page frozen at build time would keep
// showing the old prices.
export const dynamic = 'force-dynamic';

const BRAND = 'tfs';
const WHATSAPP = '2348168572880';

/**
 * The banner's slides, all her own photographs. Each says one thing and offers
 * the next step for that thing. To change the order or the words, edit here.
 */
const SLIDES: Slide[] = [
  {
    tab: 'Home', eyebrow: 'Frames and decor · Lagos', title: 'Art that feels like home.',
    lede: 'Ready-to-hang frames and home decor, delivered nationwide. Or bring your own photo and we will frame it.',
    // The clip's own Instagram caption was cropped off the top when it was encoded.
    image: 'hero-large-frames.jpg', video: '/video/hero-large-frames.mp4', dwellMs: 9_000,
    alt: 'Two six-foot black and white figure artworks standing in the shop, taller than the person beside them', focus: 'center top',
    primary: { label: 'Shop now', href: '/shop' }, secondary: { label: 'Custom framing', href: '/custom' },
  },
  {
    tab: 'Large', eyebrow: 'Statement pieces', title: 'Go big. Make the wall count.',
    lede: 'Pieces up to six feet tall, for the living room and stairwell walls that a small frame gets lost on.',
    image: 'hero-window-art.jpg', video: '/video/hero-window-art.mp4', dwellMs: 10_400,
    alt: 'Two installers lifting a tall torn-paper sunset artwork into place on a stairwell wall', focus: 'center',
    primary: { label: 'Shop large frames', href: '/shop?cats=statement' }, secondary: { label: 'Preview on a wall', href: '/try' },
  },
  {
    tab: 'Decor', eyebrow: 'Frames and decor together', title: 'Finish the room, not just the wall.',
    lede: 'Sculpture, vases and ornaments chosen alongside your frames, from the same shop and in one delivery.',
    image: 'ig-horse-cape.jpg', alt: 'A wide artwork of a horse and rider in a flowing red cape, in front of shelves of gold and white ornaments', focus: 'center',
    primary: { label: 'Shop decor', href: '/shop?aisle=decor' }, secondary: { label: 'Shop frames', href: '/shop?aisle=frames' },
  },
  {
    tab: 'Hotels', eyebrow: 'Hotels, short-lets and homes', title: 'Hung, level and ready for guests.',
    lede: 'One look repeated across every room, priced per room and installed by us before your handover date.',
    image: 'tree-diptych.jpg', alt: 'A two panel tree print hung over a bed in a finished bedroom', focus: 'center 55%',
    primary: { label: 'Hotels and projects', href: '/projects' }, secondary: { label: 'Split panels', href: '/shop?cats=panels' },
  },
  {
    tab: 'Custom', eyebrow: 'Custom framing', title: 'Your photo, framed properly.',
    lede: 'Choose the size and finish, preview it in a room, and see the price before you order.',
    image: 'ig-braided-portrait.jpg', alt: 'A framed portrait hung on a hallway wall under a pendant light', focus: 'center 40%',
    primary: { label: 'Design your frame', href: '/custom' }, secondary: { label: 'Ask on WhatsApp', href: `https://wa.me/${WHATSAPP}` },
  },
];

export default async function Home() {
  const [list, { campaign, delivery, business }, reviews] = await Promise.all([liveProducts(), getSettings(), approvedReviews()]);
  const all = productsFor(list, BRAND);
  const featured = featuredFor(list, BRAND);
  // Selling now: featured first, then the rest, sold out pieces last.
  const selling = [...featured, ...all.filter((product) => !product.featured)]
    .sort((a, b) => Number(soldOut(a)) - Number(soldOut(b)))
    .slice(0, 8);

  const tiles = [
    { href: '/shop?aisle=frames', title: 'Frames', image: 'ig-yellow-blossom.jpg', detail: 'Find a piece for your wall' },
    { href: '/shop?aisle=decor', title: 'Decor', image: 'ig-decor-shelves.jpg', detail: 'The finishing touches for your home' },
    { href: '/custom', title: 'Custom framing', image: 'art-queen-gold.jpg', detail: 'Your picture, in a frame you choose' },
  ];

  return (
    <main className="home">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(storeSchema(business)) }} />
      <HeroCarousel slides={SLIDES} />
      <div className="shell"><CampaignFeature campaign={campaign} now={Date.now()} /></div>

      <section className="shell home-section">
        <div className="home-head">
          <h2>Selling now</h2>
          <a href="/shop">See everything <ArrowRight size={15} /></a>
        </div>
        <div className="grid">
          {selling.map((product: Product) => <ProductCard key={product.id} product={product} />)}
        </div>
      </section>

      <section className="shell home-section">
        <div className="home-head"><h2>Shop by</h2></div>
        <div className="home-tiles">
          {tiles.map((tile) => (
            <a key={tile.href} className="home-tile" href={tile.href}>
              <Artwork src={tile.image} alt="" ratio="4 / 3" />
              <span>
                <strong>{tile.title}</strong>
                <small>{tile.detail}</small>
              </span>
            </a>
          ))}
        </div>
      </section>

      <CustomerReviews reviews={reviews} />
      <section className="shell home-section frame-journal">
        <div className="home-head"><h2>A little inspiration goes a long way</h2><a className="journal-link" href="/inspiration">The frame journal <ArrowRight size={14} aria-hidden="true" /></a></div>
        <div className="journal-grid">
          <a href="/inspiration#materials"><img src="/artwork/frame-materials.jpg" alt="An illustrated guide to frame materials" loading="lazy" /><h3>Beautiful, inside and out.</h3><p>Get to know the details behind the frame.</p></a>
          <a href="/inspiration#styling"><img src="/artwork/wall-art-guide.jpg" alt="Wall art ideas for bedrooms, hallways and living rooms" loading="lazy" /><h3>The right art. The right place.</h3><p>Find a starting point for your next room refresh.</p></a>
          <a href="/inspiration#at-home"><img src="/artwork/customer-room.jpg" alt="Colourful framed artwork above a sofa in a customer's room" loading="lazy" /><h3>From our shop to your home.</h3><p>See how one piece brings a room together.</p></a>
        </div>
      </section>

      <section className="shell home-trust" aria-label="Buying from us">
        <span><Truck size={18} /> Lagos delivery {lagosTime(delivery)}, nationwide in {outsideTime(delivery)}</span>
        <span><ShieldCheck size={18} /> Help choosing the right size and frame</span>
        <a href={`https://wa.me/${WHATSAPP}`} target="_blank" rel="noreferrer"><MessageCircle size={18} /> Questions? WhatsApp us</a>
      </section>
    </main>
  );
}
