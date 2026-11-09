import { setStock } from '@/lib/repo';
import { dbError } from '@/lib/db';
import { allProducts } from '@/lib/products';

/**
 * How many of a piece the shop has.
 *
 * The slug is checked against the catalogue rather than written straight
 * through, so a typo cannot create a stock row for a product that does not
 * exist and then sit in the table forever looking like a real shortage.
 */
export async function PATCH(request: Request) {
  let input: unknown;
  try { input = await request.json(); } catch { return Response.json({ error: 'Send a count.' }, { status: 400 }); }
  const patch = (input ?? {}) as Record<string, unknown>;

  const productSlug = String(patch.productSlug ?? '');
  if (!(await allProducts()).some((product) => product.slug === productSlug)) {
    return Response.json({ error: 'That piece is not in the catalogue.' }, { status: 400 });
  }

  // Null or blank stops counting the piece; any number counts it, zero is sold out.
  const qty = patch.qty === null || patch.qty === '' ? null : Math.max(0, Math.min(9999, Math.round(Number(patch.qty) || 0)));

  try {
    await setStock(productSlug, qty);
    return Response.json({ productSlug, qty }, { headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    console.error('[admin/stock PATCH]', error instanceof Error ? error.message : error);
    const { status, message } = dbError(error);
    return Response.json({ error: message }, { status });
  }
}
