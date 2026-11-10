import { db } from '@/lib/db';
import { designImageIds } from '@/data/wall-design';
import { wallImage } from '@/lib/wall-design';
import { dbError } from '@/lib/db';
import { guard, tooMany } from '@/lib/guard';
import { acceptQuote, findQuoteByToken } from '@/lib/quotes';
import { quoteTotals, type Quote } from '@/data/admin-store';
import { getSettings } from '@/lib/settings';
import type { Business } from '@/data/settings';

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

/**
 * The bank details go out only once the quote is accepted. Before that there
 * is nothing to pay for, and a page that shows an account number to anyone
 * holding a link is a page that can be screenshotted into someone else's scam.
 */
function forCustomer(quote: Quote, business: Business) {
  const accepted = quote.status === 'accepted';
  return {
    shop: {
      name: business.name,
      whatsapp: business.whatsapp,
      pay: accepted && business.accountNumber
        ? { bankName: business.bankName, accountName: business.accountName, accountNumber: business.accountNumber }
        : null,
    },
    revision: quote.revision,
    design: quote.design ? {
      ...quote.design, budget: '',
      options: quote.design.options.map((option) => ({ ...option,
        items: option.items.map(({ name, productSlug, sizeLabel, finish, qty, unitMinor }) => ({ name, productSlug, sizeLabel, finish, qty, unitMinor })),
      })),
    } : null,
    reference: quote.reference,
    customerName: quote.customerName,
    area: quote.area,
    title: quote.title,
    rooms: quote.rooms,
    items: quote.items.map(({ name, sizeLabel, finish, qty, unitMinor, productSlug }) => ({ productSlug, name, sizeLabel, finish, qty, unitMinor })),
    deliveryMinor: quote.deliveryMinor,
    depositPct: quote.depositPct,
    leadDays: quote.leadDays,
    validUntil: quote.validUntil,
    note: quote.note,
    status: quote.status,
    orderId: accepted ? quote.orderId : null,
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
    const [quote, { business }] = await Promise.all([findQuoteByToken(token), getSettings()]);
    if (!quote) return Response.json({ error: 'We could not find this quote. Ask the shop to send the link again.' }, { status: 404 });

    if (input.action === 'image') {
      if (typeof input.imageId !== 'string' || !designImageIds(quote.design).includes(input.imageId)) return Response.json({ error: 'Image not found.' }, { status: 404 });
      return wallImage(input.imageId);
    }
    if (input.action === 'request-change') {
      const message = typeof input.message === 'string' ? input.message.trim().slice(0, 1000) : '';
      if (!message || !quote.design) return Response.json({ error: 'Tell us what you would like changed.' }, { status: 400 });
      const sql = db();
      const results = await sql.transaction([
        sql`select id from quotes where id = ${quote.id} for update`,
        sql`insert into quote_revisions (quote_id, revision, snapshot)
          select q.id, q.revision, to_jsonb(q) || jsonb_build_object('items',
            coalesce((select jsonb_agg(to_jsonb(i)) from quote_items i where i.quote_id = q.id), '[]'::jsonb))
          from quotes q where q.id = ${quote.id} and revision = ${Number(input.revision)} and status in ('draft','sent')
          on conflict do nothing`,
        sql`update quotes set design = jsonb_set(design, '{changeRequest}', ${JSON.stringify(message)}::jsonb),
          revision = revision + 1, updated_at = now()
          where id = ${quote.id} and revision = ${Number(input.revision)} and status in ('draft','sent') returning id`,
      ]) as Record<string, unknown>[][];
      const changed = results[2];
      if (!changed.length) return Response.json({ error: 'This quote changed or was accepted. Reload it first.' }, { status: 409 });
      const next = await findQuoteByToken(token);
      return Response.json({ quote: forCustomer(next!, business) }, { headers: { 'cache-control': 'no-store' } });
    }
    if (input.action !== 'accept') return Response.json({ quote: forCustomer(quote, business) }, { headers: { 'cache-control': 'no-store' } });

    const result = await acceptQuote(quote.id, 'customer', Number(input.revision), typeof input.optionId === 'string' ? input.optionId : undefined);
    if (!result.ok) {
      const why = {
        changed: 'The shop revised this quote. Review the updated design and price before accepting.',
        design: 'Choose a design first. The shop must confirm measurements and resolve requested changes before you can accept.',
        missing: 'We could not find this quote. Ask the shop to send the link again.',
        expired: 'This quote has passed its date. Message the shop and they will confirm the price.',
        declined: 'This quote was closed. Message the shop if you would like a new one.',
        empty: 'This quote has nothing on it yet. Message the shop.',
      };
      return Response.json({ error: why[result.reason], quote: result.quote ? forCustomer(result.quote, business) : undefined }, { status: 409 });
    }
    return Response.json({ quote: forCustomer(result.quote, business) }, { headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    console.error('[quote]', error instanceof Error ? error.message : error);
    const { status } = dbError(error);
    return Response.json({ error: 'The shop could not be reached. Try again in a moment.' }, { status });
  }
}
