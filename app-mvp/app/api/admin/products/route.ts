import { body, caught, fail, json, text } from '@/lib/api';
import {
  allProducts, cleanInput, createProduct, deleteProduct, productFacts, setStatus, updateProduct,
} from '@/lib/products';
import type { ProductStatus } from '@/data/catalogue';

/**
 * The catalogue, managed from the back office.
 *
 *   GET                                  every piece, with units sold and price history
 *   POST   { ...fields }                 a new piece
 *   PATCH  { id, ...fields }             edit a piece (the slug never changes)
 *   PATCH  { id, status }                publish, unpublish or hide, on its own
 *   DELETE ?id=...                       remove a piece that has never been sold
 *
 * Behind the passcode like everything under /api/admin (proxy.ts). Every field
 * is checked by `cleanInput` in lib/products.ts, which is the one place that
 * decides what a valid product is, so this file stays about HTTP.
 */

export async function GET() {
  try {
    const [products, facts] = await Promise.all([allProducts(), productFacts()]);
    return json({ products, ...facts });
  } catch (error) {
    return caught('admin/products GET', error);
  }
}

export async function POST(request: Request) {
  const checked = cleanInput(await body(request));
  if (!checked.ok) return fail(checked.error);
  try {
    const created = await createProduct(checked.value);
    return json(created, { status: 201 });
  } catch (error) {
    return caught('admin/products POST', error);
  }
}

const STATUSES = new Set<ProductStatus>(['live', 'draft', 'hidden']);

export async function PATCH(request: Request) {
  const input = await body(request);
  const id = text(input.id, 40);
  if (!id) return fail('Which piece?');

  try {
    // A status change on its own, from the list, without resending the piece.
    if (Object.keys(input).every((key) => key === 'id' || key === 'status')) {
      const status = input.status as ProductStatus;
      if (!STATUSES.has(status)) return fail('Unknown status.');
      return (await setStatus(id, status)) ? json({ ok: true }) : fail('That piece is not here any more.', 404);
    }

    const checked = cleanInput(input);
    if (!checked.ok) return fail(checked.error);
    return (await updateProduct(id, checked.value)) ? json({ ok: true }) : fail('That piece is not here any more.', 404);
  } catch (error) {
    return caught('admin/products PATCH', error);
  }
}

export async function DELETE(request: Request) {
  const id = new URL(request.url).searchParams.get('id')?.slice(0, 40) ?? '';
  if (!id) return fail('Which piece?');
  try {
    const result = await deleteProduct(id);
    if (result === 'missing') return fail('That piece is not here any more.', 404);
    if (result === 'sold') {
      return fail('This piece has been sold, so it is kept for your records. Hide it instead and it leaves the website.', 409);
    }
    return json({ ok: true });
  } catch (error) {
    return caught('admin/products DELETE', error);
  }
}
