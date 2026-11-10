import { guestClaim } from '@/lib/guest-claims';
import { body, caught, fail, json, text, withMaybeCustomer } from '@/lib/api';
import { guard, tooMany } from '@/lib/guard';
import { createOrder, findOrder } from '@/lib/repo';
import { db } from '@/lib/db';
import { getSettings } from '@/lib/settings';
import { isCustomerNumber } from '@/lib/phone';
import { money } from '@/data/catalogue';
import { customLabel, priceCustom } from '@/data/custom-frame';

/**
 * Custom frames.
 *
 *   GET    the rates, so the page can price live as the customer types
 *   POST   place a custom frame order (signed in, like checkout)
 *
 * THE PRICE IS COMPUTED HERE, from the stored rates, with the same function the
 * page uses. Whatever the browser displayed, the order carries this number.
 *
 * Like checkout, an order is not a charge. Ope confirms it, checks the photo is
 * good enough to print, and sends payment details; nothing is made before that.
 */

export async function GET() {
  try {
    const { custom } = await getSettings();
    return json({ pricing: custom });
  } catch (error) {
    return caught('custom GET', error);
  }
}

export const POST = withMaybeCustomer('custom', async (request, customer) => {
  const verdict = guard(request, { bucket: 'custom-order', limit: 10, windowMs: 10 * 60_000, spends: false });
  if (!verdict.ok) return tooMany({ ...verdict, message: 'That is a lot of orders at once. Give it a minute.' });

  const input = await body(request);
  const { custom } = await getSettings();
  if (!custom.enabled) return fail('Custom framing is taken on WhatsApp at the moment.');

  const choice = {
    width: Number(input.width),
    height: Number(input.height),
    finishId: text(input.finishId, 30),
    print: input.print !== false,
    qty: Number(input.qty) || 1,
  };
  const price = priceCustom(custom, choice);
  if (!price.ok) return fail(price.error);

  // Guests order too, the same as the cart: a name and a phone number is all
  // the shop needs to confirm the photo and deliver.
  if (text(input.website, 200)) return fail('That order could not be placed. Please try again.');
  const name = customer?.name || text(input.name, 80);
  if (!name) return fail('What name should we put on the order?');

  const phone = text(input.phone, 24) || customer?.phone || '';
  if (!phone) return fail('We need a phone number to confirm the order.');
  if (!isCustomerNumber(phone)) return fail('That phone number does not look right.');
  const area = text(input.area, 120);
  if (!area) return fail('Which area should we deliver to?');

  // The photo is optional at this point: plenty of people would rather send it
  // on WhatsApp. When it was uploaded, check it exists before pointing at it.
  const photoId = choice.print ? text(input.photoId, 60) : ''; 
  let photo = '';
  if (photoId) {
    const rows = await db()`select id from wall_images where id = ${photoId}` as Array<{ id: string }>;
    if (rows.length) photo = photoId;
  }

  const qty = Math.min(20, Math.max(1, Math.round(choice.qty) || 1));
  const sizeLabel = customLabel(choice);
  const due = new Date(Date.now() + (custom.leadDays + 2) * 86_400_000).toISOString().slice(0, 10);
  const note = [
    'CUSTOM FRAME.',
    !choice.print ? 'Customer has physical artwork: arrange drop-off or pickup and confirm measurements.' : photo ? `Customer photo: /api/admin/wall-images?id=${photo}` : 'No photo uploaded yet: ask for it on WhatsApp.',
    text(input.note, 400),
  ].filter(Boolean).join('\n');

  try {
    const order = await createOrder({
      customerName: name,
      phone,
      area,
      channel: 'shop',
      items: [{
        productSlug: 'custom-frame',
        name: 'Custom frame',
        sizeLabel,
        finish: price.finish.name,
        qty,
        unitMinor: price.unitMinor,
      }],
      deliveryMinor: 0,
      dueDate: due,
      note,
    });
    if (customer) await db()`update orders set customer_id = ${customer.id} where id = ${order.id}`;
    const saved = await findOrder(order.id);

    return json({
      order: saved ?? order,
    claimToken: customer ? undefined : await guestClaim(order.id),
      whatsapp: `Hello! I have ordered a custom frame on the website, order ${order.reference}.\n\n`
        + `${qty} x ${sizeLabel}, ${price.finish.name}\n`
        + `Price before delivery: ${money(price.unitMinor * qty)}\n`
        + (!choice.print ? 'I have physical artwork. Please confirm drop-off or pickup.\n' : photo ? 'I uploaded my photo with the order.\n' : 'I will send my photo here.\n')
        + `Deliver to: ${area}\nName: ${name}`,
    }, { status: 201 });
  } catch (error) {
    return caught('custom POST', error);
  }
});
