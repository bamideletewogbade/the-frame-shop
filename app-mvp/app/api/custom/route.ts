import { guestClaim } from '@/lib/guest-claims';
import { body, caught, fail, json, text, withMaybeCustomer } from '@/lib/api';
import { guard, tooMany } from '@/lib/guard';
import { createOrder, findOrder } from '@/lib/repo';
import { db } from '@/lib/db';
import { getSettings } from '@/lib/settings';
import { isCustomerNumber } from '@/lib/phone';
import { money } from '@/data/catalogue';
import { matchZone, PAY_IN_STORE_NOTE, VAN_INCHES } from '@/data/settings';
import { defaultFramingCarrier, framingDeliveryFee, framingDeliveryMethods, customLabel, priceCustom, sizeName } from '@/data/custom-frame';
import { printsSharp, sharpLimit } from '@/data/gallery';
import { orderableGalleryImage } from '@/lib/gallery';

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
  const { custom, zones } = await getSettings();
  if (!custom.enabled) return fail('Custom framing is taken on WhatsApp at the moment.');

  const choice = {
    width: Number(input.width),
    height: Number(input.height),
    // The website sells two things: print & frame, or print only. We always print.
    finishId: text(input.finishId, 30) || undefined,
    print: true,
    canvas: input.canvas === true,
    qty: Number(input.qty) || 1,
  };
  const canvas = choice.canvas;
  const price = priceCustom(custom, choice);
  if (!price.ok) return fail(price.error);

  // A picture from the shop's collection replaces the customer's photo. It must
  // still be published, and big enough to print sharply at this size.
  const galleryId = text(input.galleryId, 64);
  const picture = galleryId ? await orderableGalleryImage(galleryId) : null;
  if (galleryId && !picture) return fail('That picture is no longer in our collection. Choose another one.');
  if (picture && !printsSharp(picture, choice.width, choice.height)) {
    const limit = sharpLimit(picture);
    return fail(`"${picture.title}" prints sharply up to ${limit.width} x ${limit.height} inches. Choose a smaller size.`);
  }

  if (text(input.website, 200)) return fail('That order could not be placed. Please try again.');
  const name = customer?.name || text(input.name, 80);
  if (!name) return fail('Please enter your name.');

  const phone = text(input.phone, 24) || customer?.phone || '';
  if (!phone) return fail('Please enter a phone number so we can confirm your order.');
  if (!isCustomerNumber(phone)) return fail('That phone number does not look right.');

  const fulfilment = input.fulfilment === 'collection' ? 'collection' : 'delivery';
  const rawArea = text(input.area, 120);
  if (fulfilment === 'delivery' && !rawArea) return fail('Please enter your area for delivery.');
  const area = fulfilment === 'collection' ? (rawArea || 'Studio pickup') : rawArea!;
  const address = fulfilment === 'collection' ? '' : (text(input.address, 300) ?? '');
  if (fulfilment === 'delivery' && !address) return fail('Please enter your street address or a landmark for delivery.');
  // Pay at the studio is for pickup only: the shop confirms it on WhatsApp before making it.
  const payInStore = fulfilment === 'collection' && input.payAt === 'store';

  const photoId = picture ? '' : text(input.photoId, 60);
  let photo = '';
  if (photoId) {
    const rows = await db()`select id from wall_images where id = ${photoId}` as Array<{ id: string }>;
    if (rows.length) photo = photoId;
  }

  const qty = Math.min(20, Math.max(1, Math.round(choice.qty) || 1));
  const sizeLabel = customLabel(choice);
  const due = new Date(Date.now() + (custom.leadDays + 2) * 86_400_000).toISOString().slice(0, 10);
  const baseName = canvas ? 'Print only, on canvas (no frame)' : 'Custom frame & print';
  const lineName = picture ? `${baseName}: ${picture.title}` : baseName;
  const userNote = text(input.note, 400);

  const matchedZone = fulfilment === 'delivery' ? matchZone(`${area} ${address}`, zones) : null;
  const carrier = price.size ? price.size.carrier : defaultFramingCarrier(custom, Math.max(choice.width, choice.height) >= VAN_INCHES);
  const method = framingDeliveryMethods(custom).find(entry => entry.id === carrier);
  if (!method) return fail('This size has an unavailable delivery method. Please contact the shop.');
  const deliveryMinor = framingDeliveryFee(matchedZone, carrier, custom);

  const note = [
    payInStore ? PAY_IN_STORE_NOTE : '',
    fulfilment === 'delivery' && !matchedZone ? `Delivery fee not set for "${area}": quote it on WhatsApp before dispatch.` : '',
    canvas ? 'PRINT ONLY. Print on canvas; do not frame or mount.' : choice.finishId ? `Frame colour: ${price.finish.name}.` : 'Frame colour was not chosen online. Confirm it with the customer.',
    picture?.sample ? `SAMPLE picture: "${picture.title}" (${picture.originalUrl}). A test picture, not a print-quality file.` : '',
    picture && !picture.sample ? `Collection picture: "${picture.title}" (${picture.widthPx} x ${picture.heightPx} px). Original: Admin, Image collection, download.` : '',
    canvas && !picture ? (photo ? 'Print customer photo on canvas (keep full picture visible).' : 'Canvas print: customer will send photo on WhatsApp.') : '',
    canvas || picture ? '' : (photo ? 'Print customer photo (keep full picture visible).' : 'Print my photo — customer will send photo on WhatsApp.'),
    price.size && price.upsized ? `Priced as the ${sizeName(price.size)} in list size; make it to ${customLabel(choice).split(',')[0]}.` : '',
    fulfilment === 'delivery' ? `Delivery method: ${method.name}.` : '',
    userNote ? `Note: ${userNote}` : '',
    photo ? `Customer photo: /api/admin/wall-images?id=${photo}` : '',
  ].filter(Boolean).join('\n');

  try {
    const order = await createOrder({
      customerName: name,
      phone,
      area,
      fulfilment,
      address,
      channel: 'shop',
      items: [{
        productSlug: 'custom-frame',
        name: lineName,
        sizeLabel,
        finish: canvas || choice.finishId ? price.finish.name : 'Colour to confirm',
        qty,
        unitMinor: price.unitMinor,
      }],
      deliveryMinor,
      dueDate: due,
      note,
    });
    if (customer) await db()`update orders set customer_id = ${customer.id} where id = ${order.id}`;
    const saved = await findOrder(order.id);
    const total = price.unitMinor * qty + deliveryMinor;

    return json({
      order: saved ?? order,
      claimToken: customer ? undefined : await guestClaim(order.id),
      whatsapp: `Hello! I have ordered a ${canvas ? 'print' : 'custom frame'} on the website, order ${order.reference}.\n\n`
        + `${qty} x ${lineName} — ${sizeLabel}${!canvas && choice.finishId ? `, ${price.finish.name} frame` : ''}\n`
        + `Total: ${money(total)}${fulfilment === 'collection' ? ' (Studio pickup)' : deliveryMinor > 0 ? ` (includes ${money(deliveryMinor)} delivery)` : ' (before delivery)'}\n`
        + (picture ? `Picture: "${picture.title}" from your collection.\n` : photo ? 'I uploaded my photo with the order.\n' : 'I will send my photo here.\n')
        + `${fulfilment === 'collection' ? `Fulfilment: Studio pickup${payInStore ? ', paying at the studio' : ''}` : `Deliver to: ${[address, area].filter(Boolean).join(', ')}`}\nName: ${name}`,
    }, { status: 201 });
  } catch (error) {
    return caught('custom POST', error);
  }
});
