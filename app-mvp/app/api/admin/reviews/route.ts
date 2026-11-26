import { db, dbError } from '@/lib/db';
import { allReviews, deleteReview, inviteFor, setReviewStatus } from '@/lib/reviews';
import { shareableOrigin } from '@/lib/public-url';

/**
 * The back office's side of reviews. Behind the admin passcode (proxy.ts).
 *   GET     every review, waiting ones first
 *   POST    { orderId } -> the order's private review link
 *   PATCH   { id, status } approve or hide
 *   DELETE  ?id=        remove for good
 */

const fail = (error: unknown) => {
  console.error('[admin reviews]', error instanceof Error ? error.message : error);
  const { status, message } = dbError(error);
  return Response.json({ error: message }, { status });
};

export async function GET() {
  try {
    return Response.json({ reviews: await allReviews() }, { headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    return fail(error);
  }
}

export async function POST(request: Request) {
  const { orderId } = (await request.json().catch(() => ({}))) as { orderId?: string };
  if (!orderId) return Response.json({ error: 'Which order?' }, { status: 400 });
  try {
    const rows = (await db()`select status from orders where id = ${orderId}`) as Array<{ status: string }>;
    if (!rows[0]) return Response.json({ error: 'That order could not be found.' }, { status: 404 });
    if (rows[0].status === 'cancelled') return Response.json({ error: 'A cancelled order cannot be reviewed.' }, { status: 409 });
    const token = await inviteFor(orderId);
    // Never a localhost link: the customer scans this on their own phone.
    const base = shareableOrigin(process.env.PUBLIC_BASE_URL || new URL(request.url).origin);
    return Response.json({ token, url: `${base}/review/${token}` });
  } catch (error) {
    return fail(error);
  }
}

export async function PATCH(request: Request) {
  const { id, status } = (await request.json().catch(() => ({}))) as { id?: string; status?: string };
  if (!id || !['approved', 'hidden', 'pending'].includes(status ?? '')) {
    return Response.json({ error: 'Approve or hide which review?' }, { status: 400 });
  }
  try {
    if (!(await setReviewStatus(id, status as 'approved' | 'hidden' | 'pending'))) {
      return Response.json({ error: 'That review is gone.' }, { status: 404 });
    }
    return Response.json({ ok: true });
  } catch (error) {
    return fail(error);
  }
}

export async function DELETE(request: Request) {
  const id = new URL(request.url).searchParams.get('id');
  if (!id) return Response.json({ error: 'Remove which review?' }, { status: 400 });
  try {
    if (!(await deleteReview(id))) return Response.json({ error: 'That review is gone.' }, { status: 404 });
    return Response.json({ ok: true });
  } catch (error) {
    return fail(error);
  }
}
