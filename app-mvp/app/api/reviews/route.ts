import { dbError } from '@/lib/db';
import { guard, tooMany } from '@/lib/guard';
import { orderForInvite, saveReview } from '@/lib/reviews';
import { cleanRating, REVIEW_TEXT_MAX } from '@/data/reviews';

/**
 * A customer sends their review from the private link the shop gave them.
 * Nothing goes on the site from here: every review waits for Ope's approval.
 */

const MAX_PHOTO = 2 * 1024 * 1024;

export async function POST(request: Request) {
  const verdict = guard(request, { bucket: 'review', limit: 10, windowMs: 10 * 60_000, spends: false });
  if (!verdict.ok) return tooMany(verdict);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: 'That did not send. Try again.' }, { status: 400 });
  }

  const text = (key: string) => String(form.get(key) ?? '').trim();
  const rating = cleanRating(text('rating'));
  const name = text('name').replace(/\s+/g, ' ').slice(0, 60);
  const body = text('body').slice(0, REVIEW_TEXT_MAX);
  if (!rating) return Response.json({ error: 'Choose a star rating for your order.' }, { status: 400 });
  if (!name) return Response.json({ error: 'Add the name to show with your review.' }, { status: 400 });

  let photo: { bytes: Uint8Array; mime: 'image/jpeg' | 'image/png' } | null = null;
  const file = form.get('photo');
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_PHOTO) return Response.json({ error: 'Use a photo under 2 MB.' }, { status: 413 });
    const bytes = new Uint8Array(await file.arrayBuffer());
    const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
    const png = [137, 80, 78, 71, 13, 10, 26, 10].every((n, i) => bytes[i] === n);
    if (!jpeg && !png) return Response.json({ error: 'Choose a JPEG or PNG photo.' }, { status: 400 });
    photo = { bytes, mime: jpeg ? 'image/jpeg' : 'image/png' };
  }

  try {
    const order = await orderForInvite(text('token'));
    if (!order) return Response.json({ error: 'This review link is not valid. Ask the shop for a new one.' }, { status: 404 });
    if (order.status === 'cancelled') return Response.json({ error: 'This order was cancelled, so it cannot be reviewed.' }, { status: 409 });
    if (order.status !== 'delivered') return Response.json({ error: 'You can review your order once it has reached you.' }, { status: 409 });

    await saveReview(order.orderId, {
      name, rating, body, photo,
      productRating: cleanRating(text('productRating')),
      deliveryRating: cleanRating(text('deliveryRating')),
      serviceRating: cleanRating(text('serviceRating')),
      keepPhoto: text('keepPhoto') === 'yes',
    });
    return Response.json({ ok: true }, { status: 201, headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    console.error('[reviews]', error instanceof Error ? error.message : error);
    const { status, message } = dbError(error);
    return Response.json({ error: message }, { status });
  }
}
