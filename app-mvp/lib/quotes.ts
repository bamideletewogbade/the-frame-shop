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
import { phoneKey } from '@/lib/phone';
import { verifyDesignImages } from '@/lib/wall-design';
import type { WallDesign } from '@/data/wall-design';
import { lagosToday, type Order, type Quote, type QuoteItem } from '@/data/admin-store';

type Row = Record<string, unknown>;

const str = (value: unknown, fallback = '') => (typeof value === 'string' ? value : fallback);
const num = (value: unknown) => (typeof value === 'number' ? value : Number(value ?? 0) || 0);

const QUOTE_COLUMNS = `
  q.id, q.reference, q.token, q.enquiry_id, q.customer_name, q.phone, q.area, q.channel,
  q.design, q.revision, q.title, q.rooms, q.delivery_minor, q.deposit_pct, q.lead_days, q.note, q.status, q.order_id,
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
    items: (row.design as WallDesign | null)?.options.find((option) => option.id === (row.design as WallDesign).selectedOptionId)?.items ?? items,
    design: (row.design as WallDesign | null) ?? null,
    revision: num(row.revision) || 1,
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

export async function quoteHistory(id: string): Promise<Quote[]> {
 const rows = await db()`select snapshot from quote_revisions where quote_id = ${id} order by revision desc` as Row[];
 return rows.map((row) => {
  const snapshot = row.snapshot as Row;
  return toQuote(snapshot, ((snapshot.items || []) as Row[]).map(toItem));
 });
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
 const rows = await db()`select nextval('quote_reference_seq') as value` as Row[];
 return `Q-${num(rows[0]?.value)}`;
}

export type QuoteDraft = {
  revision?: number;
  design?: WallDesign | null;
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
 await verifyDesignImages(draft.design ?? null);
 const quoteId = id ?? crypto.randomUUID();
 const mutation = crypto.randomUUID();
 const design = draft.design ? { ...draft.design, selectedOptionId: null, changeRequest: '' } : null;
 const head = id ? sql`
  update quotes set enquiry_id = ${draft.enquiryId}, customer_name = ${draft.customerName},
   phone = ${draft.phone}, area = ${draft.area}, channel = ${draft.channel}, title = ${draft.title},
   rooms = ${draft.rooms}, delivery_minor = ${draft.deliveryMinor}, deposit_pct = ${draft.depositPct},
   lead_days = ${draft.leadDays}, valid_until = ${draft.validUntil}::date, note = ${draft.note},
   design = ${JSON.stringify(design)}::jsonb, revision = revision + 1,
   mutation_id = ${mutation}, status = 'draft', sent_at = null, updated_at = now()
  where id = ${quoteId} and status <> 'accepted' and revision = ${draft.revision ?? 0} returning id
 ` : sql`
  insert into quotes (id, reference, token, enquiry_id, customer_name, phone, area, channel, title,
   rooms, delivery_minor, deposit_pct, lead_days, valid_until, note, design, mutation_id)
  values (${quoteId}, ${await nextReference()}, ${newToken()}, ${draft.enquiryId}, ${draft.customerName},
   ${draft.phone}, ${draft.area}, ${draft.channel}, ${draft.title}, ${draft.rooms}, ${draft.deliveryMinor},
   ${draft.depositPct}, ${draft.leadDays}, ${draft.validUntil}::date, ${draft.note},
   ${JSON.stringify(design)}::jsonb, ${mutation}) returning id
 `;
 const results = await sql.transaction([
  sql`select id from quotes where id = ${quoteId} for update`,
  sql`insert into quote_revisions (quote_id, revision, snapshot)
   select q.id, q.revision, to_jsonb(q) || jsonb_build_object('items',
    coalesce((select jsonb_agg(to_jsonb(i)) from quote_items i where i.quote_id = q.id), '[]'::jsonb))
   from quotes q where q.id = ${quoteId} and q.status <> 'accepted' and q.revision = ${draft.revision ?? 0}
   on conflict do nothing`,
  head,
  sql`delete from quote_items where quote_id = ${quoteId}
   and exists (select 1 from quotes where id = ${quoteId} and mutation_id = ${mutation})`,
  ...draft.items.map((item) => sql`
   insert into quote_items (quote_id, product_slug, name, size_label, finish, qty, unit_minor, cost_minor)
   select ${quoteId}, ${item.productSlug}, ${item.name}, ${item.sizeLabel}, ${item.finish},
    ${item.qty}, ${item.unitMinor}, ${item.costMinor ?? null}
   where exists (select 1 from quotes where id = ${quoteId} and mutation_id = ${mutation})
  `),
 ]) as Row[][];
 if (!results[2].length) throw new QuoteLocked('This quote changed or was accepted. Reload it before editing.');
 return findQuote(quoteId);
}

export class QuoteLocked extends Error {
  constructor(message = 'This quote has been accepted and is now an order.') { super(message); }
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
 | { ok: false; reason: 'missing' | 'declined' | 'expired' | 'empty' | 'changed' | 'design'; quote?: Quote };

export async function acceptQuote(id: string, by: 'customer' | 'shop', revision?: number, optionId?: string): Promise<AcceptResult> {
 const sql = db();
 const quote = await findQuote(id);
 if (!quote) return { ok: false, reason: 'missing' };
 if (quote.status === 'accepted') {
  if (quote.revision !== revision || (quote.design && quote.design.selectedOptionId !== optionId)) return { ok: false, reason: 'changed', quote };
  return { ok: true, quote, orderReference: quote.orderReference };
 }
 if (quote.revision !== revision) return { ok: false, reason: 'changed', quote };
 if (quote.status === 'declined' || quote.status === 'expired') return { ok: false, reason: quote.status, quote };
 const chosen = quote.design?.options.find((option) => option.id === optionId);
 if (quote.design && (!chosen?.imageId || !chosen.specification || !quote.design.measurementsConfirmed || !quote.design.measurements || quote.design.changeRequest)) return { ok: false, reason: 'design', quote };
 const items = chosen?.items ?? quote.items;
 if (!items.length) return { ok: false, reason: 'empty', quote };
 const design = quote.design ? { ...quote.design, selectedOptionId: optionId! } : null;
 const snapshot = design ? { design, revision: quote.revision, reference: quote.reference, rooms: quote.rooms } : null;
 const orderId = crypto.randomUUID();
 const key = phoneKey(quote.phone);
 // One guarded statement: all writes commit or roll back together.
 const rows = await sql`
  with eligible as materialized (
   select * from quotes where id = ${id} and revision = ${revision!}
    and status in ('draft', 'sent') and valid_until >= (now() at time zone 'Africa/Lagos')::date
   for update
  ), customer as (
   insert into customers (id, name, phone, phone_key, area)
   select ${crypto.randomUUID()}, customer_name, phone, ${key}, area from eligible where ${key}::text is not null
   on conflict (phone_key) do update set name = excluded.name returning id
  ), made as (
   insert into orders (id, reference, customer_id, customer_name, phone, area, channel, delivery_minor,
    status, payment, paid_minor, note, due_date, install, approved_design)
   select ${orderId}, 'TFS-' || nextval('order_reference_seq'), (select id from customer),
    customer_name, phone, area, channel, delivery_minor, 'new', 'unpaid', 0,
    'From quote ' || reference || '. Accepted by ' || ${by} || '. Deposit ' || deposit_pct || '% before work starts.',
    case when deposit_pct = 0 then (now() at time zone 'Africa/Lagos')::date + lead_days else null end,
    ${items.some((item) => item.productSlug === 'service' && /instal|hang|mount/i.test(item.name))},
    ${JSON.stringify(snapshot)}::jsonb from eligible returning id, reference
  ), lines as (
   insert into order_items (order_id, product_slug, name, size_label, finish, qty, unit_minor, cost_minor)
   select made.id, line->>'productSlug', line->>'name', line->>'sizeLabel', line->>'finish',
    (line->>'qty')::integer * eligible.rooms, (line->>'unitMinor')::bigint,
    coalesce((line->>'costMinor')::bigint, (select cost_minor from products where slug = line->>'productSlug'))
   from made cross join eligible cross join jsonb_array_elements(${JSON.stringify(items)}::jsonb) line returning id
  ), won as (
   update quotes set status = 'accepted', accepted_at = now(), updated_at = now(), order_id = made.id,
    design = ${JSON.stringify(design)}::jsonb from made where quotes.id = ${id} returning enquiry_id
  ), enquiry as (
   update enquiries set stage = 'ordered', updated_at = now() where id in (select enquiry_id from won) returning id
  ) select reference from made
 ` as Row[];
 const done = await findQuote(id);
 if (!done) return { ok: false, reason: 'missing' };
 if (!rows.length && (done.status !== 'accepted' || done.revision !== revision || (done.design && done.design.selectedOptionId !== optionId))) return { ok: false, reason: 'changed', quote: done };
 return { ok: true, quote: done, orderReference: done.orderReference };
}
