import { dbError } from '@/lib/db';
import { guard, tooMany } from '@/lib/guard';
import { acceptQuote, findQuoteByToken } from '@/lib/quotes';
import { quoteTotals, type Quote } from '@/data/admin-store';

/**
 * The customer's side of a quote: read it, and accept it.
 *
 * OPEN, not behind the passcode, because the person holding the link has no
 * account and should not need one to say yes. The token in the link is the
 * only key. It is 18 random bytes, and the rate limit makes guessing one a
 * matter of centuries.
 *
 * POST for both, with the token in the body, so it never sits in a URL that a
 * server or a proxy writes to a log. The page reads it from the link's
 * fragment, which never leaves the browser.
 *
 * WHAT THE CUSTOMER SEES is a copy made here, not the stored quote: no ids,
 * no link back to the enquiry, nothing the shop keeps for itself.
 */

function forCustomer(quote: Quote) {
  return {
    reference: quote.reference,
    customerName: quote.customerName,
    area: quote.area,
    title: quote.title,
    rooms: quote.rooms,
    items: quote.items.map(({ name, sizeLabel, finish, qty, unitMinor }) => ({ name, sizeLabel, finish, qty, unitMinor })),
    deliveryMinor: quote.deliveryMinor,
    depositPct: quote.depositPct,
    leadDays: quote.leadDays,
    validUntil: quote.validUntil,
    note: quote.note,
    status: quote.status,
    orderReference: quote.orderReference,
    totals: quoteTotals(quote),
  };
}

export async function POST(request: Request) {
  const verdict = guard(request, { bucket: 'quote', limit: 30, windowMs: 60_000, spends: false });
  if (!verdict.ok) return tooMany(verdict);

  let input: Record<string, unknown>;
  try { input = (await request.json()) as Record<string, unknown>; } catch { return Response.json({ error: 'This link is incomplete.' }, { status: 400 }); }
  const token = typeof input.token === 'string' ? input.token : '';

  try {
    const quote = await findQuoteByToken(token);
    if (!quote) return Response.json({ error: 'We could not find this quote. Ask the shop to send the link again.' }, { status: 404 });

    if (input.action !== 'accept') return Response.json({ quote: forCustomer(quote) }, { headers: { 'cache-control': 'no-store' } });

    const result = await acceptQuote(quote.id, 'customer');
    if (!result.ok) {
      const why = {
        missing: 'We could not find this quote. Ask the shop to send the link again.',
        expired: 'This quote has passed its date. Message the shop and they will confirm the price.',
        declined: 'This quote was closed. Message the shop if you would like a new one.',
        empty: 'This quote has nothing on it yet. Message the shop.',
      };
      return Response.json({ error: why[result.reason], quote: result.quote ? forCustomer(result.quote) : undefined }, { status: 409 });
    }
    return Response.json({ quote: forCustomer(result.quote) }, { headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    console.error('[quote]', error instanceof Error ? error.message : error);
    const { status } = dbError(error);
    return Response.json({ error: 'The shop could not be reached. Try again in a moment.' }, { status });
  }
}
