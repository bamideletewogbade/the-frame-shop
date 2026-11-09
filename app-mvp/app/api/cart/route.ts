import { body, fail, json, text, withCustomer } from '@/lib/api';
import { addToCart, clearCart, mergeCart, priceCart, readCart, setCartQty, type CartLine } from '@/lib/cart';

/**
 * The signed in customer's cart.
 *
 * Anonymous visitors never reach this: their cart is in localStorage and stays
 * there, because requiring an account to put something in a basket is the
 * fastest way to lose the sale. `withCustomer` answers 401 and the client falls
 * back, which is the behaviour it wants anyway.
 *
 * Every response is the WHOLE cart, priced. A mutation endpoint that returns
 * only what changed makes the client responsible for keeping a second copy in
 * step, and the client is the thing most likely to be out of date.
 */

function lines(value: unknown): CartLine[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    const line = (entry ?? {}) as Record<string, unknown>;
    const slug = typeof line.slug === 'string' ? line.slug : '';
    return slug ? [{ slug, qty: Number(line.qty) || 1 }] : [];
  });
}

export const GET = withCustomer('cart', async (_request, customer) =>
  json(await priceCart(await readCart(customer.id))));

export const POST = withCustomer('cart', async (request, customer) => {
  const input = await body(request);
  const action = text(input.action, 20);
  const slug = text(input.slug, 120);

  try {
    switch (action) {
      case 'add':
        if (!slug) return fail('Which piece?');
        return json(await priceCart(await addToCart(customer.id, slug, Number(input.qty) || 1)));

      case 'set':
        if (!slug) return fail('Which piece?');
        return json(await priceCart(await setCartQty(customer.id, slug, Number(input.qty) || 0)));

      case 'clear':
        await clearCart(customer.id);
        return json(await priceCart([]));

      /**
       * Called once, when somebody signs in with things already in the browser.
       * The client sends what it has and then trusts what comes back, so there
       * is never a moment where two carts both believe they are authoritative.
       */
      case 'merge':
        return json(await priceCart(await mergeCart(customer.id, lines(input.lines))));

      default:
        return fail(`Unknown action: ${action}`);
    }
  } catch (error) {
    // A slug that is not in the catalogue throws from lib/cart. That is a bad
    // request, not a server fault, and saying so plainly is more use than a 500.
    if (error instanceof Error && error.message.startsWith('Unknown piece')) {
      return fail(error.message, 400);
    }
    if (error instanceof Error && error.message.startsWith('Sold out: ')) {
      return fail(error.message.slice('Sold out: '.length), 409);
    }
    throw error;
  }
});
