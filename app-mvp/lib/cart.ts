/**
 * The cart, server side.
 *
 * SERVER ONLY. The website reaches it through /api/cart; the WhatsApp agent
 * will call these functions directly as tools. That is the point of putting it
 * here rather than in the route: one cart, several front doors, no second
 * implementation to drift.
 *
 * QUANTITIES ARE CLAMPED HERE, not at the edge, for the same reason. A route
 * can forget; a function every caller goes through cannot.
 *
 * Prices are not stored. A cart holds slugs and quantities and nothing else,
 * and every total is computed from the catalogue at the moment it is asked for.
 * Storing a price in a cart means a piece that was repriced last week still
 * shows last week's number to somebody who left the tab open.
 */

import { db } from '@/lib/db';
import { liveProducts } from '@/lib/products';
import { soldOut } from '@/data/catalogue';

export type CartLine = { slug: string; qty: number };

type Row = Record<string, unknown>;
const str = (value: unknown, fallback = '') => (typeof value === 'string' ? value : fallback);
const num = (value: unknown) => (typeof value === 'number' ? value : Number(value ?? 0) || 0);

const MAX_QTY = 99;
const MAX_LINES = 40;

const clamp = (qty: number) => Math.min(MAX_QTY, Math.max(1, Math.round(qty) || 1));
// Live pieces only. A hidden or draft piece cannot be added, and one that was
// taken down while it sat in a cart drops out on the next read.
const known = async (slug: string) => (await liveProducts()).some((product) => product.slug === slug);

/** Sold out pieces cannot be added; counted pieces cap at what is left. */
async function available(slug: string, qty: number) {
  const product = (await liveProducts()).find((entry) => entry.slug === slug);
  if (!product) throw new Error(`Unknown piece: ${slug}`);
  if (soldOut(product)) throw new Error(`Sold out: ${product.name} has sold out.`);
  return typeof product.stock === 'number' && !product.madeToOrder ? Math.min(qty, product.stock) : qty;
}

export async function readCart(customerId: string): Promise<CartLine[]> {
  const sql = db();
  const rows = await sql`
    select product_slug, qty from cart_items
    where customer_id = ${customerId}
    order by updated_at
  ` as Row[];

  // A slug that has left the catalogue is dropped rather than returned. The
  // alternative is a line the customer cannot price, remove or order.
  const live = new Set((await liveProducts()).map((product) => product.slug));
  return rows
    .map((row) => ({ slug: str(row.product_slug), qty: num(row.qty) }))
    .filter((line) => live.has(line.slug));
}

/** Adds to whatever is already there. The verb people mean by "add". */
export async function addToCart(customerId: string, slug: string, qty = 1): Promise<CartLine[]> {
  const most = await available(slug, MAX_QTY);
  const sql = db();

  await sql`
    insert into cart_items (customer_id, product_slug, qty)
    values (${customerId}, ${slug}, ${Math.min(most, clamp(qty))})
    on conflict (customer_id, product_slug) do update
      set qty = least(${most}, cart_items.qty + ${clamp(qty)}), updated_at = now()
  `;

  return readCart(customerId);
}

/** Sets an exact quantity. Zero or less removes the line. */
export async function setCartQty(customerId: string, slug: string, qty: number): Promise<CartLine[]> {
  if (!await known(slug)) throw new Error(`Unknown piece: ${slug}`);
  const sql = db();

  if (qty <= 0) {
    await sql`delete from cart_items where customer_id = ${customerId} and product_slug = ${slug}`;
    return readCart(customerId);
  }

  const capped = await available(slug, clamp(qty));
  await sql`
    insert into cart_items (customer_id, product_slug, qty)
    values (${customerId}, ${slug}, ${capped})
    on conflict (customer_id, product_slug) do update
      set qty = ${capped}, updated_at = now()
  `;

  return readCart(customerId);
}

export async function clearCart(customerId: string): Promise<void> {
  const sql = db();
  await sql`delete from cart_items where customer_id = ${customerId}`;
}

/**
 * Folds a browser's cart into the account's, on sign in.
 *
 * THE LARGER QUANTITY WINS, it is not a sum. Somebody who put two Ashfords in
 * the cart on their phone and two on their laptop wants two, not four: it is
 * one intention expressed twice, and summing turns signing in into a surprise
 * that costs money. Taking the larger is also the one rule that can be
 * explained in a sentence, which matters when a customer asks why their cart
 * changed.
 */
export async function mergeCart(customerId: string, incoming: CartLine[]): Promise<CartLine[]> {
  const live = new Set((await liveProducts()).map((product) => product.slug));
  const usable = incoming
    .filter((line) => line && live.has(line.slug))
    .slice(0, MAX_LINES);

  if (!usable.length) return readCart(customerId);

  const sql = db();
  for (const line of usable) {
    await sql`
      insert into cart_items (customer_id, product_slug, qty)
      values (${customerId}, ${line.slug}, ${clamp(line.qty)})
      on conflict (customer_id, product_slug) do update
        set qty = greatest(cart_items.qty, ${clamp(line.qty)}), updated_at = now()
    `;
  }

  return readCart(customerId);
}

/**
 * A cart priced up, for anything that needs to show or reason about a total.
 *
 * Used by the website and, shortly, by the agent's `quote_cart` tool. Both get
 * the same numbers from the same place, which is the only way they stay in
 * agreement.
 */
export async function priceCart(lines: CartLine[]) {
  const products = await liveProducts();
  const priced = lines.flatMap((line) => {
    const product = products.find((candidate) => candidate.slug === line.slug);
    if (!product) return [];
    return [{
      slug: product.slug,
      name: product.name,
      sizeLabel: product.sizeLabel,
      finish: product.finish,
      qty: line.qty,
      unitMinor: product.priceMinor,
      lineMinor: product.priceMinor * line.qty,
    }];
  });

  return {
    lines: priced,
    count: priced.reduce((sum, line) => sum + line.qty, 0),
    // Pieces only. Delivery is quoted by a person once the area is known, which
    // is what the shop has always done and what every screen already says.
    itemsMinor: priced.reduce((sum, line) => sum + line.lineMinor, 0),
  };
}
