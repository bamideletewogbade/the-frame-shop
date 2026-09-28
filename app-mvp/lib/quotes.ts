/**
 * Quotes: written by the shop, opened by the customer from a link, and turned
 * into an order when somebody says yes.
 *
 * SERVER ONLY, like lib/repo.ts. The admin reaches this through
 * /api/admin/quotes, behind the passcode. The customer reaches exactly two
 * things, reading one quote and accepting it, through /api/quote, and only
 * with the token from their link.
 *
 * AN ORDER IS WRITTEN FROM THE QUOTE IN THE DATABASE, never from anything the
 * customer's browser sends. Accepting takes a token and nothing else, so the
 * worst a tampered request can do is accept the quote the shop already wrote.
 */

import { db } from '@/lib/db';
import { createOrder } from '@/lib/repo';
import { lagosToday, type Order, type Quote, type QuoteItem } from '@/data/admin-store';

type Row = Record<string, unknown>;

const str = (value: unknown, fallback = '') => (typeof value === 'string' ? value : fallback);
const num = (value: unknown) => (typeof value === 'number' ? value : Number(value ?? 0) || 0);

const QUOTE_COLUMNS = `
  q.id, q.reference, q.token, q.enquiry_id, q.customer_name, q.phone, q.area, q.channel,
  q.title, q.rooms, q.delivery_minor, q.deposit_pct, q.lead_days, q.note, q.status, q.order_id,
  to_char(q.valid_until, 'YYYY-MM-DD') as valid_until,
  coalesce(to_char(q.sent_at at time zone 'Africa/Lagos', 'YYYY-MM-DD'), '') as sent_at,
  coalesce(to_char(q.accepted_at at time zone 'Africa/Lagos', 'YYYY-MM-DD'), '') as accepted_at,
  to_char(q.created_at at time zone 'Africa/Lagos', 'YYYY-MM-DD') as created_at,
  coalesce(o.reference, '') as order_reference
`;

function toQuote(row: Row, items: QuoteItem[]): Quote {
  const stored = str(row.status, 'draft') as Quote['status'];
  const validUntil = str(row.valid_until);
  // Expired is read, not stored: see the note on the quotes table.
  const expired = (stored === 'draft' || stored === 'sent') && validUntil < lagosToday();
  return {
    id: str(row.id),
    reference: str(row.reference),
    token: str(row.token),
    enquiryId: typeof row.enquiry_id === 'string' ? row.enquiry_id : null,
    customerName: str(row.customer_name),
    phone: str(row.phone),
    area: str(row.area),
    channel: str(row.channel, 'whatsapp') as Order['channel'],
    title: str(row.title),
    rooms: num(row.rooms) || 1,
    items,
    deliveryMinor: num(row.delivery_minor),
    depositPct: num(row.deposit_pct),
    leadDays: num(row.lead_days),
    validUntil,
    note: str(row.note),
    status: expired ? 'expired' : stored,
    sentAt: str(row.sent_at),
    acceptedAt: str(row.accepted_at),
    orderId: typeof row.order_id === 'string' ? row.order_id : null,
    orderReference: str(row.order_reference),
    createdAt: str(row.created_at),
  };
}

function toItem(row: Row): QuoteItem {
  return {
    productSlug: str(row.product_slug, 'custom'),
    name: str(row.name),
    sizeLabel: str(row.size_label),
    finish: str(row.finish),
    qty: num(row.qty) || 1,
    unitMinor: num(row.unit_minor),
    costMinor: row.cost_minor === null || row.cost_minor === undefined ? null : num(row.cost_minor),
  };
}

async function itemsFor(ids: string[]): Promise<Map<string, QuoteItem[]>> {
  const map = new Map<string, QuoteItem[]>();
  if (!ids.length) return map;
  const rows = await db().query(
    `select quote_id, product_slug, name, size_label, finish, qty, unit_minor, cost_minor
     from quote_items where quote_id = any($1) order by id`, [ids],
  ) as Row[];
  for (const row of rows) {
    const key = str(row.quote_id);
    map.set(key, [...(map.get(key) ?? []), toItem(row)]);
  }
  return map;
}

export async function listQuotes(): Promise<Quote[]> {
  const rows = await db().query(
    `select ${QUOTE_COLUMNS} from quotes q left join orders o on o.id = q.order_id
     order by q.created_at desc, q.reference desc limit 300`,
  ) as Row[];
  const items = await itemsFor(rows.map((row) => str(row.id)));
  return rows.map((row) => toQuote(row, items.get(str(row.id)) ?? []));
}

export async function findQuote(id: string): Promise<Quote | null> {
  const rows = await db().query(
    `select ${QUOTE_COLUMNS} from quotes q left join orders o on o.id = q.order_id where q.id = $1`, [id],
  ) as Row[];
  if (!rows.length) return null;
  const items = await itemsFor([id]);
  return toQuote(rows[0], items.get(id) ?? []);
}

export async function findQuoteByToken(token: string): Promise<Quote | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const rows = await db().query(`select id from quotes where token = $1`, [token]) as Row[];
  return rows.length ? findQuote(str(rows[0].id)) : null;
}

/** 18 random bytes, url safe: long enough that nobody finds a quote by guessing. */
function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Same reasoning as the order reference in lib/repo.ts: the highest, not a count. */
async function nextReference(): Promise<string> {
  const rows = await db()`
    select coalesce(max(nullif(regexp_replace(reference, '\\D', '', 'g'), '')::bigint), 1000) as top
    from quotes
  ` as Row[];
  return `Q-${num(rows[0]?.top) + 1}`;
}

export type QuoteDraft = {
  enquiryId: string | null;
  customerName: string;
  phone: string;
  area: string;
  channel: Order['channel'];
  title: string;
  rooms: number;
  items: QuoteItem[];
  deliveryMinor: number;
  depositPct: number;
  leadDays: number;
  validUntil: string;
  note: string;
};

/**
 * Creates a quote, or rewrites one that has not been accepted.
 *
 * A rewrite replaces every line rather than patching them one by one. A quote
 * is revised as a whole ("make it walnut, and drop the hallway"), and the
 * lines have no identity worth keeping between versions.
 *
 * One transaction, so a quote can never be read with half its lines.
 */
export async function saveQuote(draft: QuoteDraft, id?: string): Promise<Quote | null> {
  const sql = db();

  if (id) {
    const current = await sql`select status from quotes where id = ${id}` as Row[];
    if (!current.length) return null;
    if (current[0].status === 'accepted') throw new QuoteLocked();
  }

  const quoteId = id ?? crypto.randomUUID();
  const head = id
    ? sql`
        update quotes set
          enquiry_id = ${draft.enquiryId}, customer_name = ${draft.customerName}, phone = ${draft.phone},
          area = ${draft.area}, channel = ${draft.channel}, title = ${draft.title}, rooms = ${draft.rooms},
          delivery_minor = ${draft.deliveryMinor}::bigint, deposit_pct = ${draft.depositPct},
          lead_days = ${draft.leadDays}, valid_until = ${draft.validUntil}::date, note = ${draft.note},
          status = case when status = 'declined' then 'draft' else status end,
          updated_at = now()
        where id = ${quoteId}
      `
    : sql`
        insert into quotes (id, reference, token, enquiry_id, customer_name, phone, area, channel, title,
                            rooms, delivery_minor, deposit_pct, lead_days, valid_until, note)
        values (${quoteId}, ${await nextReference()}, ${newToken()}, ${draft.enquiryId}, ${draft.customerName},
                ${draft.phone}, ${draft.area}, ${draft.channel}, ${draft.title}, ${draft.rooms},
                ${draft.deliveryMinor}::bigint, ${draft.depositPct}, ${draft.leadDays},
                ${draft.validUntil}::date, ${draft.note})
      `;

  await sql.transaction([
    head,
    sql`delete from quote_items where quote_id = ${quoteId}`,
    ...draft.items.map((item) => sql`
      insert into quote_items (quote_id, product_slug, name, size_label, finish, qty, unit_minor, cost_minor)
      values (${quoteId}, ${item.productSlug}, ${item.name}, ${item.sizeLabel}, ${item.finish},
              ${item.qty}, ${item.unitMinor}::bigint, ${item.costMinor ?? null}::bigint)
    `),
  ]);

  return findQuote(quoteId);
}

export class QuoteLocked extends Error {
  constructor() { super('This quote has been accepted and is now an order. Change the order instead.'); }
}

/**
 * Marks a quote sent, and the enquiry it answers as quoted.
 *
 * Sending happens in WhatsApp, on the shop's phone, so this cannot know that
 * the message actually went. It records that the shop opened WhatsApp to send
 * it, which is the closest honest thing.
 */
export async function markSent(id: string): Promise<Quote | null> {
  const sql = db();
  const rows = await sql`
    update quotes set status = 'sent', sent_at = coalesce(sent_at, now()), updated_at = now()
    where id = ${id} and status in ('draft', 'sent')
    returning enquiry_id
  ` as Row[];
  if (rows.length && typeof rows[0].enquiry_id === 'string') {
    await sql`update enquiries set stage = 'quoted', updated_at = now()
              where id = ${rows[0].enquiry_id} and stage in ('new', 'answered')`;
  }
  return findQuote(id);
}

export async function markDeclined(id: string): Promise<Quote | null> {
  await db()`update quotes set status = 'declined', updated_at = now()
             where id = ${id} and status in ('draft', 'sent')`;
  return findQuote(id);
}

export type AcceptResult =
  | { ok: true; quote: Quote; orderReference: string }
  | { ok: false; reason: 'missing' | 'expired' | 'declined' | 'empty'; quote?: Quote };

/**
 * Turns a quote into an order.
 *
 * CLAIM FIRST, THEN WRITE. The quote is flipped to accepted by a single
 * conditional update before the order exists, so a double tap on the
 * customer's phone, or the customer and the shop accepting in the same minute,
 * produces one order and not two. If the order then fails to write, the claim
 * is released and the quote can be accepted again.
 *
 * The customer cannot accept a quote past its date. The shop can, because
 * "the price still stands" is the shop's call to make.
 */
export async function acceptQuote(id: string, by: 'customer' | 'shop'): Promise<AcceptResult> {
  const sql = db();
  const quote = await findQuote(id);
  if (!quote) return { ok: false, reason: 'missing' };
  if (quote.status === 'accepted') return { ok: true, quote, orderReference: quote.orderReference };
  if (quote.status === 'declined') return { ok: false, reason: 'declined', quote };
  if (quote.status === 'expired' && by === 'customer') return { ok: false, reason: 'expired', quote };
  if (!quote.items.length) return { ok: false, reason: 'empty', quote };

  const claimed = await sql`
    update quotes set status = 'accepted', accepted_at = now(), updated_at = now()
    where id = ${id} and status in ('draft', 'sent')
    returning status
  ` as Row[];
  if (!claimed.length) {
    // Somebody else got there in the same instant. Whatever they made stands.
    const now = await findQuote(id);
    return now?.status === 'accepted'
      ? { ok: true, quote: now, orderReference: now.orderReference }
      : { ok: false, reason: 'missing' };
  }

  try {
    const due = new Date(Date.parse(`${lagosToday()}T00:00:00Z`) + quote.leadDays * 86_400_000).toISOString().slice(0, 10);
    const order = await createOrder({
      customerName: quote.customerName,
      phone: quote.phone,
      area: quote.area,
      channel: quote.channel,
      items: quote.items.map((item) => ({ ...item, qty: item.qty * quote.rooms })),
      deliveryMinor: quote.deliveryMinor,
      dueDate: due,
      install: quote.items.some((item) => item.productSlug === 'service' && /instal|hang|mount/i.test(item.name)),
      note: `From quote ${quote.reference}${quote.title ? `, ${quote.title}` : ''}. `
        + `Deposit ${quote.depositPct}% before work starts. Accepted by the ${by}.`,
    });

    await sql`update quotes set order_id = ${order.id} where id = ${id}`;
    if (quote.enquiryId) {
      await sql`update enquiries set stage = 'ordered', updated_at = now() where id = ${quote.enquiryId}`;
    }
    const done = await findQuote(id);
    return { ok: true, quote: done ?? quote, orderReference: order.reference };
  } catch (error) {
    await sql`update quotes set status = ${quote.status === 'expired' ? 'sent' : quote.status},
                               accepted_at = null
              where id = ${id}`;
    throw error;
  }
}
