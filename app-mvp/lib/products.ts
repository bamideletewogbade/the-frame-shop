/**
 * The catalogue, read from and written to Postgres.
 *
 * SERVER ONLY. The browser gets products from the page that rendered it (the
 * shop layout hands the live list to CatalogueProvider) or from the admin API.
 *
 * CACHED FOR A FEW SECONDS PER ISOLATE. Every shop page needs the catalogue,
 * and a round trip to Neon on each one is latency a customer on a phone pays
 * for nothing. Twenty seconds is short enough that a price Ope changes is on
 * the shop before she has finished checking it, and a write clears the cache
 * in the isolate that made it at once. Other isolates catch up within the
 * twenty seconds; that is the honest cost of not having a shared cache, and it
 * is written here so nobody goes looking for a bug.
 *
 * NEVER A BLANK SHOP. If the database cannot be reached, the last list that
 * was read is served, and before anything has been read the seed catalogue is.
 * A frame shop that shows no frames because Neon had a bad minute loses the
 * sale; one that shows yesterday's prices for a minute does not.
 */

import { db } from '@/lib/db';
import { SEED_PRODUCTS, categories, type Product, type ProductStatus } from '@/data/catalogue';
import type { Dims } from '@/lib/stage';

type Row = Record<string, unknown>;

const TTL_MS = 20_000;
let cache: { at: number; all: Product[] } | null = null;

const str = (value: unknown, fallback = '') => (typeof value === 'string' ? value : fallback);
const num = (value: unknown) => (typeof value === 'number' ? value : Number(value ?? 0) || 0);

/** Today in Lagos as YYYY-MM-DD, the day a sale's end date is compared with. */
const lagosToday = () => new Date(Date.now() + 3_600_000).toISOString().slice(0, 10);


function toProduct(row: Row): Product {
  const dims = (typeof row.dims === 'string' ? JSON.parse(row.dims) : row.dims) as Dims;
  // A sale runs while its price is set, below the regular one, and its last
  // day has not passed. Worked out on every read, so it ends by itself.
  const regular = num(row.price_minor);
  const sale = row.sale_price_minor === null || row.sale_price_minor === undefined ? null : num(row.sale_price_minor);
  // Read as text (to_char), never as a Date: a JS Date at midnight Lagos is the
  // previous day in UTC, which would end every sale a day early.
  const endsOn = str(row.sale_ends_text) || null;
  const onSale = sale !== null && sale > 0 && sale < regular && (!endsOn || endsOn >= lagosToday());
  return {
    id: str(row.id),
    brandId: str(row.brand_id, 'tfs'),
    categoryId: str(row.category_id),
    slug: str(row.slug),
    name: str(row.name),
    priceMinor: onSale ? sale : regular,
    wasMinor: onSale ? regular : null,
    salePriceMinor: sale,
    saleEndsOn: endsOn,
    sizeLabel: str(row.size_label),
    dims,
    finish: str(row.finish),
    image: str(row.image),
    blurb: str(row.blurb),
    madeToOrder: Boolean(row.made_to_order),
    leadTimeDays: row.lead_time_days === null || row.lead_time_days === undefined ? null : num(row.lead_time_days),
    featured: Boolean(row.featured),
    previewable: Boolean(row.previewable),
    status: str(row.status, 'live') as ProductStatus,
    stock: row.stock_qty === null || row.stock_qty === undefined ? null : num(row.stock_qty),
  };
}

export function forget() {
  cache = null;
}

/** Every product, whatever its status, in shop order. */
export async function allProducts(): Promise<Product[]> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.all;
  try {
    const sql = db();
    // Stock rides along, so "sold out" is decided from the same read as the price.
    const rows = await sql`
      select p.*, s.qty as stock_qty, to_char(p.sale_ends_on, 'YYYY-MM-DD') as sale_ends_text
      from products p left join stock s on s.product_slug = p.slug
      order by p.sort, p.created_at
    ` as Row[];
    cache = { at: Date.now(), all: rows.map(toProduct) };
    return cache.all;
  } catch (error) {
    console.error('[products] read failed, serving', cache ? 'the last good list' : 'the seed', error instanceof Error ? error.message : error);
    return cache?.all ?? SEED_PRODUCTS.map((product) => ({ ...product, status: 'live' as const }));
  }
}

/** What the shop shows. Drafts and hidden pieces never reach a customer. */
export async function liveProducts(): Promise<Product[]> {
  return (await allProducts()).filter((product) => product.status === 'live' && Boolean(product.image?.trim()));
}

export async function liveProduct(slug: string) {
  return (await liveProducts()).find((product) => product.slug === slug);
}

/* ---- writing ------------------------------------------------------------ */

export type ProductInput = {
  name: string;
  categoryId: string;
  priceMinor: number;
  sizeLabel: string;
  dims: Dims;
  finish: string;
  image: string;
  blurb: string;
  madeToOrder: boolean;
  leadTimeDays: number | null;
  featured: boolean;
  previewable: boolean;
  status: ProductStatus;
  /** What it costs the shop to make. Null is "not entered", never zero. Admin only. */
  costMinor: number | null;
  /** The sale price, or null for no sale. Always below priceMinor. */
  salePriceMinor: number | null;
  /** Last day of the sale, YYYY-MM-DD, or null for no end date. */
  saleEndsOn: string | null;
};

const STATUSES: ProductStatus[] = ['live', 'draft', 'hidden'];

/**
 * Checks and tidies what the back office sent. Everything arrives as JSON from
 * a browser, so nothing is trusted: numbers are bounded, text is trimmed and
 * capped, and the image must be one of the two kinds `artworkUrl` understands.
 */
export function cleanInput(raw: Record<string, unknown>): { ok: true; value: ProductInput } | { ok: false; error: string } {
  const text = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
  const inches = (value: unknown) => {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 && n <= 400 ? Math.round(n * 10) / 10 : 0;
  };

  const name = text(raw.name, 120);
  if (!name) return { ok: false, error: 'Give the piece a name.' };

  const categoryId = text(raw.categoryId, 40);
  if (!categories.some((category) => category.id === categoryId)) return { ok: false, error: 'Choose a category.' };

  const naira = Number(raw.priceNaira);
  if (!Number.isFinite(naira) || naira < 0 || naira > 100_000_000) return { ok: false, error: 'That price does not look right.' };

  const rawDims = (raw.dims ?? {}) as Record<string, unknown>;
  const width = inches(rawDims.width);
  const height = inches(rawDims.height);
  const unmeasuredDecor = categories.find(category => category.id === categoryId)?.aisle === 'decor'
    && !raw.previewable && [rawDims.width, rawDims.height].every(value => value === '' || value === null || value === undefined || value === 0 || value === '0');
  if ((!width || !height) && !unmeasuredDecor) return { ok: false, error: 'Enter the width and height in inches. Decor without a space preview can leave both measurements blank.' };
  const pieces = Math.max(1, Math.min(24, Math.round(Number(rawDims.pieces) || 1)));
  const layout = rawDims.layout === 'grid' ? 'grid' : 'row';
  const shape = rawDims.shape === 'round' || rawDims.shape === 'arch' ? rawDims.shape : 'rect';
  const dims: Dims = { width, height, ...(pieces > 1 ? { pieces, layout } : {}), ...(shape !== 'rect' ? { shape } : {}) };

  const image = text(raw.image, 200);
  if (image && !/^\/api\/images\/[a-z0-9-]{8,64}$/.test(image) && !/^[a-z0-9][a-z0-9._-]{0,80}\.(jpe?g|png|webp)$/i.test(image)) {
    return { ok: false, error: 'That picture is not one this shop can serve.' };
  }

  const status = STATUSES.includes(raw.status as ProductStatus) ? (raw.status as ProductStatus) : 'draft';

  // A minus sign is refused rather than stripped: "-5" silently becoming five
  // naira is a wrong number nobody would notice until the margin looked odd.
  if (typeof raw.costNaira === 'string' && raw.costNaira.includes('-')) return { ok: false, error: 'A cost cannot be below zero.' };
  const costText = typeof raw.costNaira === 'string' ? raw.costNaira.replace(/[^\d.]/g, '') : raw.costNaira;
  const cost = costText === '' || costText === null || costText === undefined ? null : Number(costText);
  if (cost !== null && (!Number.isFinite(cost) || cost < 0 || cost > 100_000_000)) return { ok: false, error: 'That cost does not look right.' };
  const lead = raw.leadTimeDays === '' || raw.leadTimeDays === null || raw.leadTimeDays === undefined
    ? null : Math.max(0, Math.min(365, Math.round(Number(raw.leadTimeDays) || 0)));

  // The sale. Empty means no sale; anything else must be a real discount.
  const saleText = typeof raw.salePriceNaira === 'string' ? raw.salePriceNaira.replace(/[^\d.]/g, '') : raw.salePriceNaira;
  const saleNaira = saleText === '' || saleText === null || saleText === undefined ? null : Number(saleText);
  if (saleNaira !== null && (!Number.isFinite(saleNaira) || saleNaira <= 0)) return { ok: false, error: 'That sale price does not look right.' };
  if (saleNaira !== null && saleNaira >= naira) return { ok: false, error: 'The sale price has to be lower than the regular price.' };
  const saleEnds = text(raw.saleEndsOn, 10);
  if (saleEnds && !/^\d{4}-\d{2}-\d{2}$/.test(saleEnds)) return { ok: false, error: 'The sale end date should be a date.' };

  return {
    ok: true,
    value: {
      name,
      categoryId,
      priceMinor: Math.round(naira * 100),
      sizeLabel: text(raw.sizeLabel, 80) || (unmeasuredDecor ? 'Dimensions on request' : `${width} x ${height} in${pieces > 1 ? `, ${pieces} pieces` : ''}`),
      dims,
      finish: text(raw.finish, 80),
      image,
      blurb: text(raw.blurb, 600),
      madeToOrder: Boolean(raw.madeToOrder),
      leadTimeDays: lead,
      featured: Boolean(raw.featured),
      // Only meaningful with a clean picture of the artwork itself; the wall
      // preview hangs this image in a frame on a customer's wall.
      previewable: Boolean(raw.previewable) && Boolean(image),
      status,
      costMinor: cost === null ? null : Math.round(cost * 100),
      salePriceMinor: saleNaira === null ? null : Math.round(saleNaira * 100),
      saleEndsOn: saleNaira === null ? null : saleEnds || null,
    },
  };
}

/** "Ashford Gold 36x70" becomes "ashford-gold-36x70", made unique with a suffix if taken. */
async function freeSlug(name: string) {
  const base = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'piece';
  const sql = db();
  const taken = new Set(((await sql`select slug from products where slug = ${base} or slug like ${`${base}-%`}`) as Row[]).map((row) => str(row.slug)));
  if (!taken.has(base)) return base;
  for (let n = 2; n < 500; n += 1) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
  return `${base}-${crypto.randomUUID().slice(0, 6)}`;
}

export async function createProduct(input: ProductInput) {
  const sql = db();
  const id = `p-${crypto.randomUUID().slice(0, 12)}`;
  const slug = await freeSlug(input.name);
  const [{ next }] = await sql`select coalesce(max(sort), 0) + 10 as next from products` as Row[];

  await sql.transaction([
    sql`insert into products (id, brand_id, category_id, slug, name, price_minor, size_label, dims, finish, image, blurb,
                              made_to_order, lead_time_days, featured, previewable, status, sort, cost_minor,
                              sale_price_minor, sale_ends_on)
        values (${id}, 'tfs', ${input.categoryId}, ${slug}, ${input.name}, ${input.priceMinor}, ${input.sizeLabel},
                ${JSON.stringify(input.dims)}::jsonb, ${input.finish}, ${input.image}, ${input.blurb},
                ${input.madeToOrder}, ${input.leadTimeDays}, ${input.featured}, ${input.previewable}, ${input.status}, ${num(next)},
                ${input.costMinor}::bigint, ${input.salePriceMinor}::bigint, ${input.saleEndsOn}::date)`,
    sql`insert into product_prices (product_id, price_minor) values (${id}, ${input.priceMinor})`,
  ]);
  forget();
  return { id, slug };
}

/** The slug is deliberately not editable. See the note on the products table. */
export async function updateProduct(id: string, input: ProductInput) {
  const sql = db();
  const [before] = await sql`select price_minor from products where id = ${id}` as Row[];
  if (!before) return false;

  const queries = [
    sql`update products set
          category_id = ${input.categoryId}, name = ${input.name}, price_minor = ${input.priceMinor},
          size_label = ${input.sizeLabel}, dims = ${JSON.stringify(input.dims)}::jsonb, finish = ${input.finish},
          image = ${input.image}, blurb = ${input.blurb}, made_to_order = ${input.madeToOrder},
          lead_time_days = ${input.leadTimeDays}, featured = ${input.featured}, previewable = ${input.previewable},
          status = ${input.status}, cost_minor = ${input.costMinor}::bigint,
          sale_price_minor = ${input.salePriceMinor}::bigint, sale_ends_on = ${input.saleEndsOn}::date, updated_at = now()
        where id = ${id}`,
  ];
  if (num(before.price_minor) !== input.priceMinor) {
    queries.push(sql`insert into product_prices (product_id, price_minor) values (${id}, ${input.priceMinor})`);
  }
  await sql.transaction(queries);
  forget();
  return true;
}

export async function setStatus(id: string, status: ProductStatus) {
  const sql = db();
  const rows = await sql`update products set status = ${status}, updated_at = now() where id = ${id} returning id` as Row[];
  forget();
  return rows.length > 0;
}

/**
 * Removes a piece for good, but only one that has never been sold.
 *
 * A piece that appears on any order is refused and should be hidden instead:
 * its order lines keep their own copy of name and price, but the Money and
 * Overview screens group sales by slug, and "what sold" should still be able to
 * say what it was. The stock row and any carts holding it go with it.
 */
export async function deleteProduct(id: string): Promise<'deleted' | 'sold' | 'missing'> {
  const sql = db();
  const [row] = await sql`select slug from products where id = ${id}` as Row[];
  if (!row) return 'missing';
  const slug = str(row.slug);
  const [{ n }] = await sql`select count(*)::int as n from order_items where product_slug = ${slug}` as Row[];
  if (num(n) > 0) return 'sold';

  await sql.transaction([
    sql`delete from cart_items where product_slug = ${slug}`,
    sql`delete from stock where product_slug = ${slug}`,
    sql`delete from products where id = ${id}`,
  ]);
  forget();
  return 'deleted';
}

/** For the back office list: how many of each piece has sold, and the price history. */
export async function productFacts() {
  const sql = db();
  const [sold, prices, costRows] = await Promise.all([
    sql`select i.product_slug, sum(i.qty)::int as qty
        from order_items i join orders o on o.id = i.order_id
        where o.status <> 'cancelled' group by i.product_slug` as Promise<Row[]>,
    sql`select product_id, price_minor, to_char(changed_at, 'YYYY-MM-DD') as changed_at
        from product_prices order by changed_at` as Promise<Row[]>,
    // Read separately from the catalogue on purpose: the Product type goes to
    // customers' browsers, and the cost of a piece must never ride along.
    sql`select id, cost_minor from products` as Promise<Row[]>,
  ]);
  const soldBySlug: Record<string, number> = {};
  for (const row of sold) soldBySlug[str(row.product_slug)] = num(row.qty);
  const costs: Record<string, number | null> = {};
  for (const row of costRows) costs[str(row.id)] = row.cost_minor === null ? null : num(row.cost_minor);
  const history: Record<string, Array<{ priceMinor: number; changedAt: string }>> = {};
  for (const row of prices) {
    (history[str(row.product_id)] ??= []).push({ priceMinor: num(row.price_minor), changedAt: str(row.changed_at) });
  }
  return { soldBySlug, history, costs };
}

/* ---- pictures ----------------------------------------------------------- */

const MAX_IMAGE_BYTES = 1_500_000;

export async function saveImage(bytes: Uint8Array, mime: string, width?: number, height?: number) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) throw new Error('unsupported image type');
  if (bytes.length > MAX_IMAGE_BYTES) throw new Error('image too large');
  const id = crypto.randomUUID();
  const sql = db();
  // bytea as hex. The HTTP driver sends parameters as text, and '\x...' is the
  // text form Postgres parses back into the exact bytes.
  const hex = `\\x${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
  await sql`insert into product_images (id, mime, bytes, width, height)
            values (${id}, ${mime}, ${hex}::bytea, ${width ?? null}, ${height ?? null})`;
  return { id, url: `/api/images/${id}` };
}

export async function loadImage(id: string): Promise<{ mime: string; bytes: Uint8Array } | null> {
  const sql = db();
  const rows = await sql`select mime, encode(bytes, 'base64') as data from product_images where id = ${id}` as Row[];
  if (!rows.length) return null;
  const binary = atob(str(rows[0].data));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return { mime: str(rows[0].mime), bytes };
}
