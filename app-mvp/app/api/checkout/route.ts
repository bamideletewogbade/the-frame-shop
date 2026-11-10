import { guestClaim } from '@/lib/guest-claims';
import { body, fail, json, text, withMaybeCustomer } from '@/lib/api';
import { guard, tooMany } from '@/lib/guard';
import { createOrder, findOrder, OutOfStock } from '@/lib/repo';
import { db } from '@/lib/db';
import { money } from '@/data/catalogue';
import { liveProducts } from '@/lib/products';
import { isCustomerNumber } from '@/lib/phone';
import type { OrderItem } from '@/data/admin-store';

/**
 * Turning a cart into a real order.
 *
 * THIS IS WHY ACCOUNTS EARN THEIR PLACE. Before it existed the cart opened
 * WhatsApp with a written out list and nothing was recorded anywhere: Ope read
 * the message and typed the order in by hand, and a customer who never sent the
 * message left no trace at all. Now the order is written first, against the
 * signed in customer, and the WhatsApp message carries its reference. The shop
 * sees it whether or not the message is ever sent, and a returning customer has
 * a history rather than a series of unconnected conversations.
 *
 * PRICES ARE NOT SENT FROM THE BROWSER. The cart posts slugs and quantities.
 * Everything that costs money is read from the catalogue on this side, the same
 * rule the admin's order endpoint follows.
 */

export const POST = withMaybeCustomer('checkout', async (request, customer) => {
  // Public in the sense that anyone with an account can reach it, so it is
  // still worth a limit: an order is a database write and a reference number,
  // and a script with one account could otherwise consume both all afternoon.
  const verdict = guard(request, { bucket: 'checkout', limit: 10, windowMs: 10 * 60_000, spends: false });
  if (!verdict.ok) return tooMany({ ...verdict, message: 'That is a lot of orders at once. Give it a minute.' });

  const input = await body(request);

  // A field people never see. A bot filling every box fills this one too, and
  // gets a polite refusal rather than an order in the shop's books.
  if (text(input.website, 200)) return fail('That order could not be placed. Please try again.');

  // GUESTS ORDER TOO. Asking somebody to create an account before they can
  // pay is where small shops lose sales, so an account is a convenience
  // (history, saved details), never a gate. A guest gives a name and a phone
  // number, which is what the shop needs to confirm and deliver anyway.
  const name = customer?.name || text(input.name, 80);
  if (!name) return fail('What name should we put on the order?');

  const phone = text(input.phone, 24) || customer?.phone || '';
  if (!phone) return fail('We need a phone number to confirm delivery.');
  if (!isCustomerNumber(phone)) return fail('That phone number does not look right.');

  const area = text(input.area, 120);
  if (!area) return fail('Which area should we deliver to?');

  const items: OrderItem[] = [];
  const raw = Array.isArray(input.items) ? input.items.slice(0, 40) : [];
  // Live pieces only: a piece taken down while it sat in the cart cannot be
  // ordered, and it is priced at today's price, not the one in the browser.
  const products = await liveProducts();

  for (const entry of raw) {
    const line = (entry ?? {}) as Record<string, unknown>;
    const product = products.find((candidate) => candidate.slug === String(line.slug ?? line.productSlug ?? ''));
    if (!product) continue;
    items.push({
      productSlug: product.slug,
      name: product.name,
      sizeLabel: product.sizeLabel,
      finish: product.finish,
      qty: Math.min(99, Math.max(1, Math.round(Number(line.qty ?? 1)) || 1)),
      unitMinor: product.priceMinor,
    });
  }

  if (!items.length) return fail('Your cart is empty.');

  let order;
  try {
    order = await createOrder({
    stock: 'strict',
    customerName: name,
    phone,
    area,
    channel: 'shop',
    items,
    // Delivery is quoted by a person once they know the area, which the shop
    // has always done and the site has always said. Writing a guess here would
    // put a number on the order that nobody agreed to.
    deliveryMinor: 0,
    note: text(input.note, 400),
  });
  } catch (error) {
    // Somebody else bought the last one between the cart and this tap.
    if (error instanceof OutOfStock) return fail(error.message, 409);
    throw error;
  }

  // Ties the order to the ACCOUNT, not just to a matching phone number. The
  // repo already links a customer by phone, and that is the right behaviour for
  // an order typed in at the counter. Here we know exactly who placed it.
  if (customer) await db()`update orders set customer_id = ${customer.id} where id = ${order.id}`;

  const saved = await findOrder(order.id);
  const total = items.reduce((sum, item) => sum + item.unitMinor * item.qty, 0);

  return json({
    order: saved ?? order,
    claimToken: customer ? undefined : await guestClaim(order.id),
    /** Written here so the shop's own reference is in the first message. */
    whatsapp: `Hello! I have placed order ${order.reference} on the website.\n\n`
      + items.map((item) => `${item.qty} x ${item.name}, ${item.sizeLabel}, ${item.finish}`).join('\n')
      + `\n\nTotal before delivery: ${money(total)}\nDeliver to: ${area}\nName: ${name}`,
  }, { status: 201 });
});
