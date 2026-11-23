import { moneyScreen, monthAround, unpaidOrders, type Period } from '@/lib/metrics';
import { recordPayment, deletePayment } from '@/lib/repo';
import { dbError } from '@/lib/db';
import { lagosToday } from '@/data/admin-store';

/**
 * The money screen's figures, and the one action that puts money into the
 * system.
 *
 * Everything here is computed in Postgres. No model touches this route: the
 * overview can afford a language model writing a sentence about the numbers,
 * and a screen somebody reconciles payments on cannot.
 */

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const METHODS = new Set(['transfer', 'cash', 'card', 'pos', 'other']);

/** A period from the query string, defaulting to this month. */
function periodFrom(url: URL): Period {
  const from = url.searchParams.get('from');
  const to = url.searchParams.get('to');
  if (from && to && DATE.test(from) && DATE.test(to) && from <= to) return { from, to };
  return monthAround().current;
}

export async function GET(request: Request) {
  try {
    const period = periodFrom(new URL(request.url));
    const [data, unpaid] = await Promise.all([moneyScreen(period), unpaidOrders()]);
    return Response.json({ ...data, unpaid }, { headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    console.error('[admin/money GET]', error instanceof Error ? error.message : error);
    const { status, message } = dbError(error);
    return Response.json({ error: message }, { status });
  }
}

export async function POST(request: Request) {
  let input: unknown;
  try { input = await request.json(); } catch { return Response.json({ error: 'Send a payment.' }, { status: 400 }); }
  const body = (input ?? {}) as Record<string, unknown>;

  const orderId = typeof body.orderId === 'string' ? body.orderId.slice(0, 64) : '';
  if (!orderId) return Response.json({ error: 'Which order was this payment for?' }, { status: 400 });

  const amountMinor = Math.round(Number(body.amountMinor) || 0);
  if (!amountMinor) return Response.json({ error: 'Enter an amount.' }, { status: 400 });

  // A refund is allowed and is how a return is recorded, but a refund larger
  // than a hundred thousand naira typed by accident would silently reverse a
  // month. The ceiling is generous and exists only to catch a stray keystroke.
  if (Math.abs(amountMinor) > 100_000_000_00) {
    return Response.json({ error: 'That amount looks wrong. Check it and try again.' }, { status: 400 });
  }

  const method = String(body.method ?? 'transfer');
  if (!METHODS.has(method)) return Response.json({ error: `Unknown payment method: ${method}` }, { status: 400 });

  const receivedAt = typeof body.receivedAt === 'string' ? body.receivedAt.slice(0, 10) : undefined;
  if (receivedAt !== undefined && !DATE.test(receivedAt)) {
    return Response.json({ error: 'The date should be YYYY-MM-DD.' }, { status: 400 });
  }

  // A payment dated in the future would land in a month that has not happened,
  // and the first person to notice would be whoever is reconciling next month.
  if (receivedAt && receivedAt > lagosToday()) {
    return Response.json({ error: 'That date is in the future.' }, { status: 400 });
  }

  try {
    const order = await recordPayment({
      orderId,
      amountMinor,
      method: method as 'transfer' | 'cash' | 'card' | 'pos' | 'other',
      receivedAt,
      note: typeof body.note === 'string' ? body.note.trim().slice(0, 200) : '',
    });
    if (!order) return Response.json({ error: 'That order is not here any more.' }, { status: 404 });
    return Response.json({ order }, { status: 201, headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    console.error('[admin/money POST]', error instanceof Error ? error.message : error);
    const { status, message } = dbError(error);
    return Response.json({ error: message }, { status });
  }
}

/** Removes a payment recorded in error, and puts the order's balance back. */
export async function DELETE(request: Request) {
  const id = Number(new URL(request.url).searchParams.get('id'));
  if (!id) return Response.json({ error: 'Which payment?' }, { status: 400 });

  try {
    const order = await deletePayment(id);
    if (!order) return Response.json({ error: 'That payment is not here any more.' }, { status: 404 });
    return Response.json({ order }, { headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    console.error('[admin/money DELETE]', error instanceof Error ? error.message : error);
    const { status, message } = dbError(error);
    return Response.json({ error: message }, { status });
  }
}
