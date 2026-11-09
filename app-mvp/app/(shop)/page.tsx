import { ArrowRight, MessageCircle, ShieldCheck, Truck } from '@/lib/icons';
import { Artwork } from '@/components/artwork';
import { ProductCard } from '@/components/product-card';
import { HeroCarousel, type Slide } from '@/components/hero-carousel';
import { aisleOf, featuredFor, money, productsFor, soldOut, type Aisle, type Product } from '@/data/catalogue';
import { liveProducts } from '@/lib/products';
import { getSettings } from '@/lib/settings';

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
    image: 'tree-landscape.jpg', alt: 'A large framed tree print in the shop, in front of shelves of decor', focus: 'center 60%',
    primary: { label: 'Shop now', href: '/shop' }, secondary: { label: 'Custom framing', href: '/custom' },
  },
  {
    tab: 'Large', eyebrow: 'Statement pieces', title: 'Go big. Make the wall count.',
    lede: 'Pieces up to six feet tall, for the living room and stairwell walls that a small frame gets lost on.',
    image: 'ashford.jpg', alt: 'Two tall framed pieces standing in the shop, taller than the person beside them', focus: 'center 45%',
    primary: { label: 'Shop statement pieces', href: '/shop?cats=statement' }, secondary: { label: 'See it on your wall', href: '/try' },
  },
  {
    tab: 'Decor', eyebrow: 'Frames and decor together', title: 'Finish the room, not just the wall.',
    lede: 'Sculpture, vases and ornaments chosen alongside your frames, from the same shop and in one delivery.',
    image: 'triptych.jpg', alt: 'A three panel framed set in front of shelves of gold and white decor', focus: 'center 40%',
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
    lede: 'Choose the size and finish, see it to scale on a wall, and see the price before you order.',
    image: 'portrait.jpg', alt: 'The team holding framed portraits in the shop', focus: 'center 55%',
    primary: { label: 'Design your frame', href: '/custom' }, secondary: { label: 'Ask on WhatsApp', href: `https://wa.me/${WHATSAPP}` },
  },
];

/**
 * A shop front, not a brochure.
 *
 * The page used to open with a dark full-screen panel, a draggable wall
 * preview, a moving ticker and three illustrated steps before a single price
 * appeared. Customers who came to buy had to scroll past all of it. Now it is:
 * one short banner with two buttons, what is selling, the three ways in with a
 * starting price on each, and one line of reassurance. The wall preview still
 * lives at /try and on the product pages, where someone deciding on a size
 * actually needs it.
 */
export default async function Home() {
  const [list, { custom }] = await Promise.all([liveProducts(), getSettings()]);
  const all = productsFor(list, BRAND);
  const featured = featuredFor(list, BRAND);
  // Selling now: featured first, then the rest, sold out pieces last.
  const selling = [...featured, ...all.filter((product) => !product.featured)]
    .sort((a, b) => Number(soldOut(a)) - Number(soldOut(b)))
    .slice(0, 8);

  const from = (aisle: Aisle) => {
    const prices = all.filter((product) => aisleOf(product) === aisle && !soldOut(product)).map((product) => product.priceMinor);
    return prices.length ? Math.min(...prices) : null;
  };
  const tiles: Array<{ href: string; title: string; image: string; fromMinor: number | null; empty: string }> = [
    { href: '/shop?aisle=frames', title: 'Frames', image: 'art-queen-gold.jpg', fromMinor: from('frames'), empty: 'Wall art, ready to hang' },
    { href: '/shop?aisle=decor', title: 'Decor', image: 'install-bedroom.jpg', fromMinor: from('decor'), empty: 'New pieces coming in' },
    { href: '/custom', title: 'Custom framing', image: 'portrait.jpg', fromMinor: custom.enabled ? custom.minimumMinor : null, empty: 'Your photo, your size' },
  ];

  return (
    <main className="home">
      <HeroCarousel slides={SLIDES} />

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
                <small>{tile.fromMinor !== null ? `From ${money(tile.fromMinor)}` : tile.empty}</small>
              </span>
            </a>
          ))}
        </div>
      </section>

      <section className="shell home-trust" aria-label="Buying from us">
        <span><Truck size={18} /> Lagos in 2 to 4 days, nationwide delivery</span>
        <span><ShieldCheck size={18} /> Every order checked by a person before you pay</span>
        <a href={`https://wa.me/${WHATSAPP}`} target="_blank" rel="noreferrer"><MessageCircle size={18} /> Questions? WhatsApp us</a>
      </section>
    </main>
  );
}
