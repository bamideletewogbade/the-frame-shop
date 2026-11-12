/**
 * Searching and filtering the catalogue: pure rules, shared by the header's
 * search panel and the shop page, so "gold" finds the same pieces in both.
 *
 * Inert, like data/catalogue.ts: no server imports, so it runs in the browser
 * where the filtering is instant.
 */

import { aisleOf, categoryById, soldOut, type Aisle, type Product } from '@/data/catalogue';

/* ---- search ------------------------------------------------------------- */

/** Everything a customer might type to find a piece. */
const haystack = (product: Product) => [
  product.name, product.finish, product.sizeLabel, product.blurb,
  categoryById(product.categoryId)?.name ?? '', aisleOf(product),
].join(' ').toLowerCase();

/** Words that carry no meaning in a frame shop search ("frame", "a", "for"). */
const NOISE = new Set(['a', 'an', 'the', 'and', 'for', 'of', 'in', 'with', 'frame', 'frames', 'framed', 'art', 'wall', 'piece', 'pieces']);

export const searchWords = (query: string) =>
  query.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 1 && !NOISE.has(word));

/**
 * Every meaningful word must appear somewhere. A word that is only noise ("a
 * frame") matches everything, so nobody gets "no results" for being vague.
 */
export function matches(product: Product, query: string) {
  const words = searchWords(query);
  if (!words.length) return true;
  const text = haystack(product);
  // Plurals: "mirrors" finds "mirror", "vases" finds "vase".
  return words.every((word) => text.includes(word) || (word.endsWith('s') && text.includes(word.slice(0, -1))));
}

/** Name hits first, then everything else, in catalogue order. */
export function search(products: Product[], query: string) {
  const words = searchWords(query);
  return products
    .filter((product) => matches(product, query))
    .map((product, index) => ({ product, score: words.filter((word) => product.name.toLowerCase().includes(word)).length * 10 - index * 0.001 - (soldOut(product) ? 5 : 0) }))
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.product);
}

/* ---- filters ------------------------------------------------------------ */

export type PriceBand = 'u50' | '50-100' | '100-150' | 'o150';
export const PRICE_BANDS: Array<{ id: PriceBand; label: string; min: number; max: number }> = [
  { id: 'u50', label: 'Under ₦50,000', min: 0, max: 5_000_000 },
  { id: '50-100', label: '₦50,000 to ₦100,000', min: 5_000_000, max: 10_000_000 },
  { id: '100-150', label: '₦100,000 to ₦150,000', min: 10_000_000, max: 15_000_000 },
  { id: 'o150', label: 'Over ₦150,000', min: 15_000_000, max: Number.POSITIVE_INFINITY },
];

export type SizeBand = 'small' | 'medium' | 'large';
export const SIZE_BANDS: Array<{ id: SizeBand; label: string; hint: string }> = [
  { id: 'small', label: 'Small', hint: 'up to 24 in' },
  { id: 'medium', label: 'Medium', hint: '25 to 40 in' },
  { id: 'large', label: 'Large', hint: 'over 40 in' },
];

/** By the longest side of the whole piece as hung, panels and sets included. */
export function sizeBand(product: Product): SizeBand {
  const { width, height, pieces = 1, layout } = product.dims;
  const across = layout === 'row' ? width * pieces : layout === 'grid' ? width * Math.ceil(Math.sqrt(pieces)) : width;
  const down = layout === 'grid' ? height * Math.ceil(pieces / Math.ceil(Math.sqrt(pieces))) : height;
  const longest = Math.max(across, down);
  return longest <= 24 ? 'small' : longest <= 40 ? 'medium' : 'large';
}

/** The colours people shop frames by, read out of the finish ("Black oak" is black and wood). */
export const FINISHES: Array<{ id: string; label: string; swatch: string; words: string[] }> = [
  { id: 'black', label: 'Black', swatch: '#1C1A17', words: ['black'] },
  { id: 'gold', label: 'Gold', swatch: '#B38B45', words: ['gold', 'brass'] },
  { id: 'wood', label: 'Wood', swatch: '#6B4A2E', words: ['walnut', 'oak', 'wood', 'teak'] },
  { id: 'white', label: 'White', swatch: '#F4F1EA', words: ['white', 'ivory', 'cream'] },
  { id: 'silver', label: 'Silver', swatch: '#B9BCC0', words: ['silver', 'chrome'] },
];

export const finishTags = (product: Product) => {
  const text = product.finish.toLowerCase();
  return FINISHES.filter((finish) => finish.words.some((word) => text.includes(word))).map((finish) => finish.id);
};

export type Sort = 'popular' | 'low' | 'high' | 'new';
export const SORTS: Array<{ id: Sort; label: string }> = [
  { id: 'popular', label: 'Popular' },
  { id: 'low', label: 'Price: low to high' },
  { id: 'high', label: 'Price: high to low' },
  { id: 'new', label: 'Newest' },
];

export type Filters = {
  q: string;
  aisle: Aisle | '';
  cats: string[];
  price: PriceBand[];
  size: SizeBand[];
  finish: string[];
  ready: boolean;
  /** Only pieces on sale right now. */
  sale: boolean;
  sort: Sort;
};

export const NO_FILTERS: Filters = { q: '', aisle: '', cats: [], price: [], size: [], finish: [], ready: false, sale: false, sort: 'popular' };

/** Each group is "any of" within, "all of" across, the way every shop filter works. */
export function applyFilters(products: Product[], filters: Filters) {
  const list = products.filter((product) =>
    (!filters.aisle || aisleOf(product) === filters.aisle)
    && (!filters.cats.length || filters.cats.includes(product.categoryId))
    && (!filters.price.length || filters.price.some((id) => {
      const band = PRICE_BANDS.find((entry) => entry.id === id)!;
      return product.priceMinor >= band.min && product.priceMinor < band.max;
    }))
    && (!filters.size.length || (product.dims.width > 0 && product.dims.height > 0 && filters.size.includes(sizeBand(product))))
    && (!filters.finish.length || finishTags(product).some((tag) => filters.finish.includes(tag)))
    && (!filters.ready || (!product.madeToOrder && !soldOut(product)))
    && (!filters.sale || Boolean(product.wasMinor))
    && matches(product, filters.q));

  const order = new Map(products.map((product, index) => [product.id, index]));
  return list.sort((a, b) => {
    // Sold out last whatever the order, so the first row can always be bought.
    const out = Number(soldOut(a)) - Number(soldOut(b));
    if (out) return out;
    if (filters.sort === 'low') return a.priceMinor - b.priceMinor;
    if (filters.sort === 'high') return b.priceMinor - a.priceMinor;
    if (filters.sort === 'new') return (order.get(b.id) ?? 0) - (order.get(a.id) ?? 0);
    return Number(Boolean(b.featured)) - Number(Boolean(a.featured)) || (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0);
  });
}

/* ---- the address bar ---------------------------------------------------- */

const list = (value: string | null) => (value ? value.split(',').filter(Boolean) : []);

export function filtersFromParams(params: URLSearchParams): Filters {
  const aisle = params.get('aisle');
  const category = params.get('c');
  const cats = [...list(params.get('cats')), ...(category ? [category] : [])];
  const fromCategory = cats.length ? categoryById(cats[0])?.aisle : undefined;
  const sort = params.get('sort');
  return {
    q: (params.get('q') ?? '').slice(0, 60),
    aisle: aisle === 'frames' || aisle === 'decor' ? aisle : fromCategory ?? '',
    cats,
    price: list(params.get('price')).filter((id): id is PriceBand => PRICE_BANDS.some((band) => band.id === id)),
    size: list(params.get('size')).filter((id): id is SizeBand => SIZE_BANDS.some((band) => band.id === id)),
    finish: list(params.get('finish')).filter((id) => FINISHES.some((finish) => finish.id === id)),
    ready: params.get('ready') === '1',
    sale: params.get('sale') === '1',
    sort: sort === 'low' || sort === 'high' || sort === 'new' ? sort : 'popular',
  };
}

export function filtersToQuery(filters: Filters) {
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.aisle) params.set('aisle', filters.aisle);
  if (filters.cats.length) params.set('cats', filters.cats.join(','));
  if (filters.price.length) params.set('price', filters.price.join(','));
  if (filters.size.length) params.set('size', filters.size.join(','));
  if (filters.finish.length) params.set('finish', filters.finish.join(','));
  if (filters.ready) params.set('ready', '1');
  if (filters.sale) params.set('sale', '1');
  if (filters.sort !== 'popular') params.set('sort', filters.sort);
  const text = params.toString();
  return text ? `?${text}` : '';
}

/** How many filters are on, for the "Filters (3)" button. Search and sort are not filters. */
export const activeCount = (filters: Filters) =>
  filters.cats.length + filters.price.length + filters.size.length + filters.finish.length + (filters.ready ? 1 : 0) + (filters.sale ? 1 : 0);
