/**
 * The catalogue's shapes, its brands and categories, and the helpers that
 * read a list of products.
 *
 * PRODUCTS NO LONGER LIVE HERE. They are in the `products` table and the shop
 * edits them in the back office; lib/products.ts reads them. `SEED_PRODUCTS`
 * below is the catalogue as it was when that move happened: it filled the
 * table once (scripts/seed-products.mjs) and is the fallback if the database
 * cannot be reached before anything has been cached. It is not where a price
 * is changed any more.
 *
 * This file stays free of server imports, so the browser can use the types,
 * `money`, the categories and the helpers too.
 *
 * ADDING A SECOND BUSINESS: append to `brands`, give its products that
 * brandId, and it appears.
 */

import type { Dims } from '@/lib/stage';

export type Brand = {
  id: string;
  name: string;
  tagline: string;
  instagram: string;
  live: boolean;
};

/**
 * The two aisles of the one shop. Ope sells frames and decor under one name,
 * so a customer browses both from the same page, one cart, one checkout.
 * Custom framing is the third door, but it is a builder, not an aisle.
 */
export type Aisle = 'frames' | 'decor';

export const AISLES: { id: Aisle; name: string; blurb: string }[] = [
  { id: 'frames', name: 'Frames', blurb: 'Wall art, ready to hang. Sizes are the finished frame.' },
  { id: 'decor', name: 'Decor', blurb: 'Mirrors, vases, ornaments and the finishing touches.' },
];

export type Category = {
  id: string;
  brandId: string;
  aisle: Aisle;
  name: string;
  blurb: string;
};

export type Product = {
  id: string;
  brandId: string;
  categoryId: string;
  slug: string;
  name: string;
  /**
   * Kobo, never naira. Integers only, so no floating point touches money.
   * WHAT THE CUSTOMER PAYS TODAY: the sale price while a sale is on, so the
   * cart, checkout and orders all charge it without knowing about sales.
   */
  priceMinor: number;
  /** The regular price, set only while the piece is on sale: shown struck through. */
  wasMinor?: number | null;
  /** The sale as entered in the back office, whether or not it is running. */
  salePriceMinor?: number | null;
  /** Last day of the sale (YYYY-MM-DD, Lagos), or null for "until I end it". */
  saleEndsOn?: string | null;
  sizeLabel: string;
  /**
   * The real geometry, in inches, and the authority for anything drawn to
   * scale. `sizeLabel` above is for people to read and may say things like
   * "3 frames per room" that carry no measurements at all, so the wall preview
   * reads this instead. See lib/stage.ts.
   */
  dims: Dims;
  finish: string;
  /**
   * File under /artwork, or empty while the photograph is still to come.
   *
   * EMPTY RATHER THAN A FILENAME THAT IS NOT THERE. Six pieces used to name a
   * file that had never been shot. The component caught it and drew a
   * placeholder, so the page looked right, but the browser still requested
   * every one of them and collected six 404s on every page load. That is six
   * wasted round trips on a phone connection and, worse, six red lines in the
   * console hiding the errors that matter.
   *
   * The intended filename is kept as a comment on each one. Drop the photograph
   * into /public/artwork and set this field to its name.
   */
  image: string;
  blurb: string;
  madeToOrder: boolean;
  featured: boolean;
  /**
   * True only when `image` is the ARTWORK itself, cropped clean, rather than a
   * photograph of the piece in the shop.
   *
   * The wall preview hangs this image inside a frame on a customer's wall, so a
   * scene photograph put a picture of the shop floor on their living room wall.
   * Only pieces with real artwork are offered there. Everything else still
   * shows normally in the catalogue, where a photograph of the piece in situ is
   * exactly right.
   *
   * Delete this flag the day a proper product shoot lands and every piece has
   * clean artwork.
   */
  previewable?: boolean;
  /** live is on the shop; draft is being prepared; hidden has been taken down. */
  status?: ProductStatus;
  /** Working days to make, for made to order pieces. Null when not stated. */
  leadTimeDays?: number | null;
  /**
   * How many the shop has. Null or missing means the piece is not counted and
   * is always available; a number means it is counted, and zero is sold out.
   * Orders take from it automatically (lib/repo.ts takeStock).
   */
  stock?: number | null;
};

/** Percent off, rounded, while on sale; 0 otherwise. */
export const percentOff = (product: Pick<Product, 'priceMinor' | 'wasMinor'>) =>
  product.wasMinor && product.wasMinor > product.priceMinor
    ? Math.round(((product.wasMinor - product.priceMinor) / product.wasMinor) * 100) : 0;

/** Counted, not made to order, and none left. */
export const soldOut = (product: Pick<Product, 'madeToOrder' | 'stock'>) =>
  !product.madeToOrder && typeof product.stock === 'number' && product.stock <= 0;

/** "Only 2 left": counted and down to the last few. */
export const fewLeft = (product: Pick<Product, 'madeToOrder' | 'stock'>) =>
  !product.madeToOrder && typeof product.stock === 'number' && product.stock > 0 && product.stock <= 3
    ? product.stock : 0;

export type ProductStatus = 'live' | 'draft' | 'hidden';

/**
 * Where a product's picture is served from.
 *
 * Two kinds of `image`: a file name from the original shoot, served from
 * /public/artwork, or an absolute path to one uploaded in the back office,
 * served from the database by /api/images/<id>. Every place that draws a
 * product picture goes through this, so neither kind can be half supported.
 */
export const artworkUrl = (image: string) => (image.startsWith('/') ? image : `/artwork/${image}`);

export const brands: Brand[] = [
  {
    id: 'tfs',
    name: 'The Frame Shop',
    tagline: 'Wall frames for elegant homes and hotels',
    instagram: 'theframe_shop',
    live: true,
  },
  // Ready for package two. Flip `live` and add products to bring them online.
  // Her Instagram now calls this the "Interior page": full interiors, not only
  // decor. The footer shows this line, so it has to say that.
  { id: 'decors', name: 'Decors Store', tagline: 'Interiors and home decor', instagram: 'decors_store', live: false },
  { id: 'gallery', name: 'TFS Gallery', tagline: 'Bespoke wall decor', instagram: 'tfs_gallery', live: false },
];

export const categories: Category[] = [
  { id: 'gallery-walls', brandId: 'tfs', aisle: 'frames', name: 'Gallery walls', blurb: 'Sets that fill a wall properly, hung as one piece.' },
  { id: 'statement', brandId: 'tfs', aisle: 'frames', name: 'Statement pieces', blurb: 'One large frame that carries the whole room.' },
  { id: 'panels', brandId: 'tfs', aisle: 'frames', name: 'Split panels', blurb: 'One artwork across two or three frames, hung almost touching.' },
  { id: 'portraits', brandId: 'tfs', aisle: 'frames', name: 'Portraits', blurb: 'Your own photographs, framed to last.' },
  { id: 'words', brandId: 'tfs', aisle: 'frames', name: 'Words and scripture', blurb: 'Text pieces for hallways, bedrooms and offices.' },
  // Decor. Same brand, same cart: the decor pieces are added in the back
  // office under these categories and appear in the Decor aisle.
  { id: 'mirrors', brandId: 'tfs', aisle: 'decor', name: 'Mirrors', blurb: 'Wall and floor mirrors that open a room up.' },
  { id: 'vases', brandId: 'tfs', aisle: 'decor', name: 'Vases and bowls', blurb: 'For a console, a shelf or the centre of a table.' },
  { id: 'ornaments', brandId: 'tfs', aisle: 'decor', name: 'Ornaments and sculpture', blurb: 'Small pieces that finish a surface.' },
  { id: 'candles', brandId: 'tfs', aisle: 'decor', name: 'Candles and lighting', blurb: 'Holders, lanterns and warm light.' },
];

/**
 * SHAPES. Every entry carries `dims` in inches, and between them they cover the
 * formats actually on her Instagram grid: a single portrait, a single
 * landscape, a two panel split, a three panel split, balanced grids of six and
 * nine, and a per room specification whose own label carries no measurements.
 * If a new format appears, give it dims and the wall preview handles it.
 */
export const SEED_PRODUCTS: Product[] = [
  {
    id: 'p-ashford-3670', brandId: 'tfs', categoryId: 'statement', slug: 'ashford-36x70',
    name: 'Ashford', priceMinor: 8_500_000, sizeLabel: '36 x 70 in',
    dims: { width: 36, height: 70 }, finish: 'Black oak',
    image: 'ashford.jpg', madeToOrder: false, featured: true,
    blurb: 'Scale matters. On a large wall, a large frame is the only thing that reads. This is the size that stops a room looking half finished.',
  },
  {
    id: 'p-tree-landscape', brandId: 'tfs', categoryId: 'statement', slug: 'tree-of-life-landscape',
    name: 'Tree of Life', priceMinor: 11_000_000, sizeLabel: '60 x 40 in, landscape',
    // The one landscape piece. Worth having in the catalogue because the wall
    // above a sofa or a headboard is wider than it is tall, and every other
    // piece here fights that.
    dims: { width: 60, height: 40 }, finish: 'Brushed gold',
    image: 'art-tree-gold.jpg', madeToOrder: false, featured: true, previewable: true,
    blurb: 'Gold on a pale ground, and wider than it is tall, which is the shape most sofas actually want above them.',
  },
  {
    id: 'p-queen', brandId: 'tfs', categoryId: 'statement', slug: 'golden-bloom',
    name: 'Golden Bloom', priceMinor: 7_200_000, sizeLabel: '24 x 36 in',
    dims: { width: 24, height: 36 }, finish: 'Slim black',
    image: 'art-queen-gold.jpg', madeToOrder: false, featured: true, previewable: true,
    blurb: 'Gold leaf against deep shadow. The piece people walk over to look at properly.',
  },
  {
    id: 'p-tree-diptych', brandId: 'tfs', categoryId: 'panels', slug: 'tree-two-panel',
    name: 'Tree, two panels', priceMinor: 9_800_000, sizeLabel: '2 panels, 24 x 36 in each',
    // One artwork cut down the middle, so the panels hang almost touching.
    dims: { width: 24, height: 36, pieces: 2, layout: 'row' }, finish: 'Slim black',
    image: 'tree-diptych.jpg', madeToOrder: false, featured: true,
    blurb: 'One picture across two frames with a hairline between them. Hangs over a headboard better than a single piece of the same width.',
  },
  {
    id: 'p-triptych', brandId: 'tfs', categoryId: 'panels', slug: 'discipline-focus-execution',
    name: 'Discipline, Focus, Execution', priceMinor: 16_500_000, sizeLabel: '3 panels, 28 x 48 in each',
    dims: { width: 28, height: 48, pieces: 3, layout: 'row' }, finish: 'Slim black',
    image: 'triptych.jpg', madeToOrder: false, featured: false,
    blurb: 'Three tall panels hung as one. The piece that sells to offices and to anyone furnishing a study.',
  },
  {
    id: 'p-six-set', brandId: 'tfs', categoryId: 'gallery-walls', slug: 'six-piece-gallery-set',
    name: 'Six piece gallery set', priceMinor: 12_000_000, sizeLabel: '6 frames, 20 x 28 in',
    dims: { width: 20, height: 28, pieces: 6, layout: 'grid' }, finish: 'Black oak',
    image: '' /* awaiting six-set.jpg */, madeToOrder: false, featured: true,
    blurb: 'Hung as one composition with the spacing worked out for you, so it lands square on the wall the first time.',
  },
  {
    id: 'p-nine-set', brandId: 'tfs', categoryId: 'gallery-walls', slug: 'nine-piece-gallery-set',
    name: 'Nine piece gallery set', priceMinor: 17_500_000, sizeLabel: '9 frames, 16 x 20 in',
    dims: { width: 16, height: 20, pieces: 9, layout: 'grid' }, finish: 'Walnut',
    image: '' /* awaiting nine-set.jpg */, madeToOrder: false, featured: false,
    blurb: 'For a long wall or a stairwell. Comes with a paper template so the holes go in once.',
  },
  {
    id: 'p-portrait-24', brandId: 'tfs', categoryId: 'portraits', slug: 'family-portrait-24x36',
    name: 'Family portrait', priceMinor: 4_500_000, sizeLabel: '24 x 36 in',
    dims: { width: 24, height: 36 }, finish: 'Black, walnut or gold',
    image: 'portrait.jpg', madeToOrder: true, featured: true,
    blurb: 'Send the photograph, we handle the printing and the mount. Made to order in your choice of finish.',
  },
  {
    id: 'p-round', brandId: 'tfs', categoryId: 'statement', slug: 'round-mirror-frame',
    name: 'Round piece', priceMinor: 5_200_000, sizeLabel: '32 in across, round',
    // Square dims, round shape. The compositor draws the circle from `shape`,
    // so a round piece is a shape question and not a size one.
    dims: { width: 32, height: 32, shape: 'round' }, finish: 'Ornate gold',
    image: '' /* awaiting round.jpg */, madeToOrder: false, featured: false,
    blurb: 'Softens a wall of straight lines. Sits well between two tall pieces or alone over a console.',
  },
  {
    id: 'p-pray', brandId: 'tfs', categoryId: 'words', slug: 'pray-about-everything',
    name: 'Pray About Everything', priceMinor: 3_800_000, sizeLabel: '24 x 32 in',
    dims: { width: 24, height: 32 }, finish: 'Black oak',
    image: '' /* awaiting pray.jpg */, madeToOrder: false, featured: true,
    blurb: 'The piece people stop and read. Works in a hallway, a bedroom or behind a desk.',
  },
  {
    id: 'p-grateful', brandId: 'tfs', categoryId: 'words', slug: 'grateful-for-everything',
    name: 'Grateful For Everything', priceMinor: 3_800_000, sizeLabel: '24 x 32 in',
    dims: { width: 24, height: 32 }, finish: 'Walnut',
    image: '' /* awaiting grateful.jpg */, madeToOrder: false, featured: false,
    blurb: 'Quiet lettering on a warm ground. Pairs with the Ashford above a console table.',
  },
  {
    id: 'p-lion', brandId: 'tfs', categoryId: 'statement', slug: 'lion-in-gold',
    name: 'Lion', priceMinor: 9_500_000, sizeLabel: '40 x 60 in',
    dims: { width: 40, height: 60 }, finish: 'Ornate gold',
    image: 'art-lion.jpg', madeToOrder: false, featured: true, previewable: true,
    blurb: 'The ornate gold finish, in the size that suits a double height wall or a hotel lobby.',
  },
  {
    id: 'p-hotel-set', brandId: 'tfs', categoryId: 'gallery-walls', slug: 'hotel-room-set',
    name: 'Hotel room set', priceMinor: 6_400_000, sizeLabel: '3 frames per room',
    // The label deliberately carries no measurements, because the shop quotes
    // this per project. Before `dims` existed, that meant the wall preview drew
    // nothing at all for it.
    dims: { width: 20, height: 28, pieces: 3, layout: 'row' }, finish: 'Specified per project',
    image: '' /* awaiting hotel-set.jpg */, madeToOrder: true, featured: false,
    blurb: 'Priced per room and repeated across a floor. Installation quoted separately once we have seen the space.',
  },
];

export const money = (minor: number) =>
  new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', currencyDisplay: 'narrowSymbol', maximumFractionDigits: 0 }).format(minor / 100);

export const liveBrands = () => brands.filter((brand) => brand.live);
export const brandById = (id: string) => brands.find((brand) => brand.id === id);
export const categoriesFor = (brandId: string) => categories.filter((category) => category.brandId === brandId);
export const categoryById = (id: string) => categories.find((category) => category.id === id);
export const categoriesInAisle = (aisle: Aisle) => categories.filter((category) => category.aisle === aisle);
/** A product's aisle, from its category. Unknown categories count as frames. */
export const aisleOf = (product: Pick<Product, 'categoryId'>): Aisle => categoryById(product.categoryId)?.aisle ?? 'frames';

// Each helper takes the list it reads from. The list comes from the database
// now, so a helper that quietly read a module-level array would be reading the
// seed and disagreeing with the shop.
export const productsFor = (list: Product[], brandId: string) => list.filter((product) => product.brandId === brandId);
export const productBySlug = (list: Product[], slug: string) => list.find((product) => product.slug === slug);
export const featuredFor = (list: Product[], brandId: string) => productsFor(list, brandId).filter((product) => product.featured);
/**
 * "You might also like": the closest pieces, not only the same category.
 *
 * Same-category only left most pages with one suggestion or none (there is
 * one portrait). Now every live piece is scored: same category first, then the
 * same frame colour, a similar price (what this customer was ready to spend),
 * a similar size, the same aisle. On sale is a small nudge up; sold out goes
 * last, so the first card can always be bought.
 */
const FRAME_WORDS = ['black', 'gold', 'white', 'walnut', 'oak', 'wood', 'silver', 'brass'];
export function relatedTo(list: Product[], product: Product, limit = 4) {
  const words = (finish: string) => FRAME_WORDS.filter((word) => finish.toLowerCase().includes(word));
  const mine = words(product.finish);
  const longest = (item: Product) => Math.max(item.dims.width, item.dims.height);
  return productsFor(list, product.brandId)
    .filter((item) => item.id !== product.id)
    .map((item) => {
      let score = 0;
      if (item.categoryId === product.categoryId) score += 6;
      if (aisleOf(item) === aisleOf(product)) score += 2;
      if (words(item.finish).some((word) => mine.includes(word))) score += 2;
      const priceGap = Math.abs(item.priceMinor - product.priceMinor) / Math.max(product.priceMinor, 1);
      score += priceGap <= 0.2 ? 3 : priceGap <= 0.4 ? 1.5 : 0;
      const sizeGap = Math.abs(longest(item) - longest(product)) / Math.max(longest(product), 1);
      if (sizeGap <= 0.25) score += 1;
      if (item.wasMinor) score += 0.5;
      if (soldOut(item)) score -= 10;
      return { item, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.item);
}
