import { guestClaim } from '@/lib/guest-claims';
import { body, fail, json, text, withMaybeCustomer } from '@/lib/api';
import { guard, tooMany } from '@/lib/guard';
import { createOrder, findOrder, OutOfStock } from '@/lib/repo';
import { db } from '@/lib/db';
import { money } from '@/data/catalogue';
import { liveProducts } from '@/lib/products';
import { isCustomerNumber } from '@/lib/phone';
import { getSettings } from '@/lib/settings';
import { matchZone } from '@/data/settings';
import type { OrderItem } from '@/data/admin-store';

export const POST = withMaybeCustomer('checkout', async (request, customer) => {
  const verdict = guard(request, { bucket: 'checkout', limit: 10, windowMs: 10 * 60_000, spends: false });
  if (!verdict.ok) return tooMany({ ...verdict, message: 'That is a lot of orders at once. Give it a minute.' });

  const input = await body(request);

  if (text(input.website, 200)) return fail('That order could not be placed. Please try again.');

  const name = customer?.name || text(input.name, 80);
  if (!name) return fail('Please enter your name.');

  const phone = text(input.phone, 24) || customer?.phone || '';
  if (!phone) return fail('Please enter a phone number so we can confirm delivery.');
  if (!isCustomerNumber(phone)) return fail('That phone number does not look right.');

  const fulfilment = input.fulfilment === 'collection' ? 'collection' : 'delivery';
  const rawArea = text(input.area, 120);
  if (fulfilment === 'delivery' && !rawArea) return fail('Please enter your area for delivery.');
  const area = fulfilment === 'collection' ? (rawArea || 'Studio pickup') : rawArea!;
  const address = fulfilment === 'collection' ? '' : (text(input.address, 300) ?? '');

  const items: OrderItem[] = [];
  const raw = Array.isArray(input.items) ? input.items.slice(0, 40) : [];
  const [products, settings] = await Promise.all([liveProducts(), getSettings()]);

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

  const matchedZone = fulfilment === 'delivery' ? matchZone(`${area} ${address}`, settings.zones) : null;
  const deliveryMinor = matchedZone ? matchedZone.feeMinor : 0;

  let order;
  try {
    order = await createOrder({
      stock: 'strict',
      customerName: name,
      phone,
      area,
      fulfilment,
      address,
      channel: 'shop',
      items,
      deliveryMinor,
      note: text(input.note, 400),
    });
  } catch (error) {
    if (error instanceof OutOfStock) return fail(error.message, 409);
    throw error;
  }

  if (customer) await db()`update orders set customer_id = ${customer.id} where id = ${order.id}`;

  const saved = await findOrder(order.id);
  const subtotal = items.reduce((sum, item) => sum + item.unitMinor * item.qty, 0);
  const total = subtotal + deliveryMinor;

  return json({
    order: saved ?? order,
    claimToken: customer ? undefined : await guestClaim(order.id),
    whatsapp: `Hello! I have placed order ${order.reference} on the website.\n\n`
      + items.map((item) => `${item.qty} x ${item.name}, ${item.sizeLabel}, ${item.finish}`).join('\n')
      + `\n\nTotal: ${money(total)}${fulfilment === 'collection' ? ' (Studio pickup)' : deliveryMinor > 0 ? ` (includes ${money(deliveryMinor)} delivery)` : ' (before delivery)'}`
      + `\n${fulfilment === 'collection' ? 'Fulfilment: Studio pickup' : `Deliver to: ${[address, area].filter(Boolean).join(', ')}`}`
      + `\nName: ${name}`,
  }, { status: 201 });
});
