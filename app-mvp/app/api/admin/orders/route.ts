import { createOrder, updateOrder } from '@/lib/repo';
import { dbError } from '@/lib/db';
import { ORDER_STATUS, PAYMENT_LABEL, type OrderItem, type OrderStatus, type PaymentStatus } from '@/data/admin-store';
import type { Product } from '@/data/catalogue';
import { allProducts } from '@/lib/products';

/**
 * Orders: create one, or change one.
 *
 * EVERY FIELD IS CHECKED HERE, not trusted. The screens are the only thing
 * calling this today, but "the only caller is our own UI" stops being true the
 * first time someone opens the network tab, and the database has CHECK
 * constraints that would turn a bad status into a 500 rather than a 400.
 *
 * Line items are the sharp edge: a request that could name its own prices would
 * let anyone with the passcode write an order for a hundred thousand naira of
 * frames at one naira each. The client sends slugs and quantities; the price,
 * the name, the size and the finish are read from the catalogue on this side.
 */

const STATUSES = new Set(ORDER_STATUS.map((entry) => entry.id));
const PAYMENTS = new Set(Object.keys(PAYMENT_LABEL));

function body(input: unknown) {
  return (input ?? {}) as Record<string, unknown>;
}

const text = (value: unknown, max: number) =>
  typeof value === 'string' ? value.trim().slice(0, max) : undefined;

/** Resolves what the client asked for against the real catalogue (plus custom frame lines). */
function resolveItems(raw: unknown, products: Product[]): OrderItem[] {
  if (!Array.isArray(raw)) return [];
  const items: OrderItem[] = [];

  for (const entry of raw.slice(0, 40)) {
    const line = body(entry);
    const slug = String(line.productSlug ?? '');
    const qty = Math.min(99, Math.max(1, Math.round(Number(line.qty ?? 1)) || 1));

    if (slug === 'custom-frame' || slug === 'custom') {
      const unitMinor = Math.max(0, Math.round(Number(line.unitMinor ?? 0)) || 0);
      if (unitMinor <= 0) continue;
      items.push({
        productSlug: 'custom-frame',
        name: text(line.name, 80) || 'Custom frame',
        sizeLabel: text(line.sizeLabel, 40) || 'Custom size',
        finish: text(line.finish, 40) || 'Matte Black',
        qty,
        unitMinor,
      });
      continue;
    }

    const product = products.find((candidate) => candidate.slug === slug);
    if (!product) continue;

    items.push({
      productSlug: product.slug,
      name: product.name,
      sizeLabel: product.sizeLabel,
      finish: product.finish,
      qty,
      unitMinor: product.priceMinor,
    });
  }

  return items;
}

const CHANNELS = new Set(['shop', 'whatsapp', 'instagram', 'walk_in']);

export async function POST(request: Request) {
  let input: unknown;
  try { input = await request.json(); } catch { return Response.json({ error: 'Send an order.' }, { status: 400 }); }
  const draft = body(input);

  // Any piece, not only live ones: the shop can take an order for something it
  // is still preparing, or for a piece it has taken off the website.
  const items = resolveItems(draft.items, await allProducts());
  if (!items.length) {
    return Response.json({ error: 'Add at least one piece or custom frame to the order.' }, { status: 400 });
  }

  const channel = text(draft.channel, 16) ?? 'whatsapp';
  if (!CHANNELS.has(channel)) {
    return Response.json({ error: `Unknown channel: ${channel}` }, { status: 400 });
  }

  const dueDate = text(draft.dueDate, 10);
  if (dueDate !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
    return Response.json({ error: 'A promised date is needed, as YYYY-MM-DD.' }, { status: 400 });
  }

  const deliveryMinor = draft.deliveryMinor === undefined
    ? 0
    : Math.max(0, Math.round(Number(draft.deliveryMinor) || 0));

  const fulfilment = text(draft.fulfilment, 16) ?? 'delivery';
  if (fulfilment !== 'delivery' && fulfilment !== 'collection') {
    return Response.json({ error: `Unknown fulfilment: ${fulfilment}` }, { status: 400 });
  }

  try {
    const order = await createOrder({
      fulfilment: fulfilment as 'delivery' | 'collection',
      address: fulfilment === 'collection' ? '' : text(draft.address, 300) ?? '',
      install: fulfilment === 'delivery' && draft.install === true,
      customerName: text(draft.customerName, 120) || 'Unnamed customer',
      phone: text(draft.phone, 24) ?? '',
      area: text(draft.area, 120) ?? '',
      channel: channel as 'shop' | 'whatsapp' | 'instagram' | 'walk_in',
      items,
      note: text(draft.note, 500) ?? '',
      deliveryMinor,
      dueDate,
      handedOver: draft.handedOver === true,
    });
    return Response.json({ order }, { status: 201, headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    console.error('[admin/orders POST]', error instanceof Error ? error.message : error);
    const { status, message } = dbError(error);
    return Response.json({ error: message }, { status });
  }
}

export async function PATCH(request: Request) {
  let input: unknown;
  try { input = await request.json(); } catch { return Response.json({ error: 'Send a change.' }, { status: 400 }); }
  const patch = body(input);

  const id = text(patch.id, 64);
  if (!id) return Response.json({ error: 'Which order?' }, { status: 400 });

  const status = text(patch.status, 32);
  if (status && !STATUSES.has(status as OrderStatus)) {
    return Response.json({ error: `Unknown status: ${status}` }, { status: 400 });
  }

  const payment = text(patch.payment, 32);
  if (payment && !PAYMENTS.has(payment)) {
    return Response.json({ error: `Unknown payment state: ${payment}` }, { status: 400 });
  }

  const dueDate = text(patch.dueDate, 10);
  if (dueDate !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
    return Response.json({ error: 'A promised date is needed, as YYYY-MM-DD.' }, { status: 400 });
  }

  const paidRaw = patch.paidMinor;
  const paidMinor = paidRaw === undefined ? undefined : Math.max(0, Math.round(Number(paidRaw) || 0));

  const deliveryRaw = patch.deliveryMinor;
  const deliveryMinor = deliveryRaw === undefined ? undefined : Math.max(0, Math.round(Number(deliveryRaw) || 0));

  const fulfilment = text(patch.fulfilment, 16);
  if (fulfilment && fulfilment !== 'delivery' && fulfilment !== 'collection') {
    return Response.json({ error: `Unknown fulfilment: ${fulfilment}` }, { status: 400 });
  }

  const deliveryOn = text(patch.deliveryOn, 10);
  if (deliveryOn && !/^\d{4}-\d{2}-\d{2}$/.test(deliveryOn)) {
    return Response.json({ error: 'The delivery day should be YYYY-MM-DD.' }, { status: 400 });
  }

  try {
    const order = await updateOrder(id, {
      status: status as OrderStatus | undefined,
      payment: payment as PaymentStatus | undefined,
      paidMinor,
      deliveryMinor,
      dueDate,
      note: text(patch.note, 500),
      area: text(patch.area, 120),
      fulfilment: fulfilment as 'delivery' | 'collection' | undefined,
      address: text(patch.address, 300),
      install: typeof patch.install === 'boolean' ? patch.install : undefined,
      deliveryOn,
      driver: text(patch.driver, 60),
    });
    if (!order) return Response.json({ error: 'That order is not here any more.' }, { status: 404 });
    return Response.json({ order }, { headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    console.error('[admin/orders PATCH]', error instanceof Error ? error.message : error);
    const { status: code, message } = dbError(error);
    return Response.json({ error: message }, { status: code });
  }
}
