/**
 * Every database read and write the back office does, in one place.
 *
 * SERVER ONLY. Import this from route handlers, never from a component. The
 * screens reach it through /api/admin/*, which is what the passcode gate in
 * proxy.ts sits in front of.
 *
 * The functions here return the SAME shapes the screens already used when this
 * data lived in localStorage, which is why moving to Postgres changed the
 * admin pages so little. Rows come out of Postgres in snake_case and are mapped
 * to the app's camelCase here, at the boundary, so nothing above this file ever
 * has to know which column a field came from.
 *
 * DATES ARE FORMATTED IN SQL, not in JavaScript. `to_char` rather than letting
 * the driver hand back a Date: `<input type="date">` wants exactly YYYY-MM-DD,
 * and a Date object serialised through JSON arrives as a full ISO timestamp
 * that the input silently refuses to display.
 */

import { db } from '@/lib/db';
import { phoneKey } from '@/lib/phone';
import type { Customer, Enquiry, Order, OrderItem, OrderStatus, PaymentStatus, Store } from '@/data/admin-store';

type Row = Record<string, unknown>;

const str = (value: unknown, fallback = '') => (typeof value === 'string' ? value : fallback);
const num = (value: unknown) => (typeof value === 'number' ? value : Number(value ?? 0) || 0);

const ORDER_COLUMNS = `
  id, reference, customer_id, customer_name, phone, area, channel,
  delivery_minor, status, payment, paid_minor, note,
  to_char(due_date, 'YYYY-MM-DD') as due_date,
  to_char(created_at, 'YYYY-MM-DD') as created_at,
  fulfilment, address, install, driver,
  coalesce(to_char(delivery_on, 'YYYY-MM-DD'), '') as delivery_on,
  coalesce(to_char(delivered_at at time zone 'Africa/Lagos', 'YYYY-MM-DD HH24:MI'), '') as delivered_at
`;

function toOrder(row: Row, items: OrderItem[]): Order {
  return {
    id: str(row.id),
    reference: str(row.reference),
    customerName: str(row.customer_name),
    phone: str(row.phone),
    area: str(row.area),
    channel: str(row.channel, 'shop') as Order['channel'],
    items,
    deliveryMinor: num(row.delivery_minor),
    status: str(row.status, 'new') as OrderStatus,
    payment: str(row.payment, 'unpaid') as PaymentStatus,
    paidMinor: num(row.paid_minor),
    note: str(row.note),
    dueDate: str(row.due_date),
    createdAt: str(row.created_at),
    fulfilment: str(row.fulfilment, 'delivery') as Order['fulfilment'],
    address: str(row.address),
    install: row.install === true,
    deliveryOn: str(row.delivery_on),
    driver: str(row.driver),
    deliveredAt: str(row.delivered_at),
  };
}

function toEnquiry(row: Row): Enquiry {
  return {
    id: str(row.id),
    name: str(row.name),
    phone: str(row.phone),
    channel: str(row.channel, 'website') as Enquiry['channel'],
    message: str(row.message),
    stage: str(row.stage, 'new') as Enquiry['stage'],
    createdAt: str(row.created_at),
    interest: typeof row.interest === 'string' ? row.interest : undefined,
    transcript: typeof row.transcript === 'string' ? row.transcript : undefined,
    capturedByAssistant: row.captured_by_assistant === true,
  };
}

/**
 * The whole back office in one call.
 *
 * Four queries, issued together rather than awaited one at a time. Over the
 * HTTP driver each query is its own round trip to Neon, so doing these in
 * sequence would cost four times the latency for no reason. The line items come
 * back as one flat query and are grouped here, because asking Postgres for them
 * per order would be one round trip per order on the page.
 */
/** Everything but the catalogue, which lib/products.ts owns; the data route joins the two. */
export async function loadStore(): Promise<Omit<Store, 'products'>> {
  const sql = db();

  // `sql.query`, not `sql(...)`. Version 1 of the driver made the bare call a
  // hard error: the tagged template form is the only one that escapes values,
  // so a plain call is now refused rather than quietly accepted.
  const [orderRows, itemRows, enquiryRows, customerRows, stockRows] = await Promise.all([
    sql.query(`select ${ORDER_COLUMNS} from orders order by created_at desc, reference desc`) as Promise<Row[]>,
    sql.query(`select order_id, product_slug, name, size_label, finish, qty, unit_minor
               from order_items order by id`) as Promise<Row[]>,
    sql.query(`select id, name, phone, channel, message, stage, interest, transcript,
                      captured_by_assistant,
                      to_char(created_at, 'YYYY-MM-DD"T"HH24:MI:SS') as created_at
               from enquiries order by created_at desc`) as Promise<Row[]>,
    sql.query(`select id, name, phone, area, note from customers order by name`) as Promise<Row[]>,
    sql.query(`select product_slug, qty from stock`) as Promise<Row[]>,
  ]);

  const byOrder = new Map<string, OrderItem[]>();
  for (const row of itemRows) {
    const key = str(row.order_id);
    const list = byOrder.get(key) ?? [];
    list.push({
      productSlug: str(row.product_slug),
      name: str(row.name),
      sizeLabel: str(row.size_label),
      finish: str(row.finish),
      qty: num(row.qty),
      unitMinor: num(row.unit_minor),
    });
    byOrder.set(key, list);
  }

  const stock: Record<string, number> = {};
  for (const row of stockRows) stock[str(row.product_slug)] = num(row.qty);

  return {
    orders: orderRows.map((row) => toOrder(row, byOrder.get(str(row.id)) ?? [])),
    enquiries: enquiryRows.map(toEnquiry),
    customers: customerRows.map((row) => ({
      id: str(row.id),
      name: str(row.name),
      phone: str(row.phone),
      area: str(row.area),
      note: str(row.note),
    })) as Customer[],
    stock,
  };
}

/**
 * Update one order.
 *
 * `coalesce(param, column)` rather than building the SET clause from whichever
 * keys happen to be present: the column list is then fixed and visible, an
 * unknown key in the request body cannot reach SQL at all, and an empty string
 * or a zero still writes because only null means "leave this alone".
 */
export async function updateOrder(id: string, patch: {
  status?: OrderStatus;
  payment?: PaymentStatus;
  paidMinor?: number;
  dueDate?: string;
  note?: string;
  area?: string;
  fulfilment?: Order['fulfilment'];
  address?: string;
  install?: boolean;
  /** An empty string clears the planned day. */
  deliveryOn?: string;
  driver?: string;
}): Promise<Order | null> {
  const sql = db();
  const status = patch.status ?? null;

  // delivered_at follows the status rather than being sent, so "when did it
  // actually arrive" cannot disagree with "has it arrived". Moving an order
  // back out of delivered clears it.
  const rows = await sql`
    update orders set
      status       = coalesce(${status}, status),
      payment      = coalesce(${patch.payment ?? null}, payment),
      paid_minor   = coalesce(${patch.paidMinor ?? null}::bigint, paid_minor),
      due_date     = coalesce(${patch.dueDate ?? null}::date, due_date),
      note         = coalesce(${patch.note ?? null}, note),
      area         = coalesce(${patch.area ?? null}, area),
      fulfilment   = coalesce(${patch.fulfilment ?? null}, fulfilment),
      address      = coalesce(${patch.address ?? null}, address),
      install      = coalesce(${patch.install ?? null}::boolean, install),
      driver       = coalesce(${patch.driver ?? null}, driver),
      delivery_on  = case when ${patch.deliveryOn ?? null}::text is null then delivery_on
                          else nullif(${patch.deliveryOn ?? null}::text, '')::date end,
      delivered_at = case when ${status}::text = 'delivered' then coalesce(delivered_at, now())
                          when ${status}::text is not null then null
                          else delivered_at end
    where id = ${id}
    returning id
  ` as Row[];

  if (!rows.length) return null;
  return findOrder(id);
}

export async function findOrder(id: string): Promise<Order | null> {
  const sql = db();
  const [orderRows, itemRows] = await Promise.all([
    sql.query(`select ${ORDER_COLUMNS} from orders where id = $1`, [id]) as Promise<Row[]>,
    sql.query(`select product_slug, name, size_label, finish, qty, unit_minor
               from order_items where order_id = $1 order by id`, [id]) as Promise<Row[]>,
  ]);
  if (!orderRows.length) return null;

  const items: OrderItem[] = itemRows.map((row) => ({
    productSlug: str(row.product_slug),
    name: str(row.name),
    sizeLabel: str(row.size_label),
    finish: str(row.finish),
    qty: num(row.qty),
    unitMinor: num(row.unit_minor),
  }));

  return toOrder(orderRows[0], items);
}

/**
 * The next order reference.
 *
 * Read from the highest reference in the table rather than from how many orders
 * exist. Counting rows was fine while nothing could ever be deleted; the moment
 * one cancelled order is removed, a count starts handing out a reference that
 * is already printed on somebody's receipt.
 */
async function nextReference(): Promise<string> {
  const sql = db();
  const rows = await sql`
    select coalesce(max(nullif(regexp_replace(reference, '\\D', '', 'g'), '')::bigint), 1042) as top
    from orders
  ` as Row[];
  return `TFS-${num(rows[0]?.top) + 1}`;
}

export async function createOrder(draft: {
  customerName: string;
  phone: string;
  area: string;
  channel: Order['channel'];
  items: OrderItem[];
  note?: string;
  deliveryMinor?: number;
  dueDate?: string;
  install?: boolean;
}): Promise<Order> {
  const sql = db();

  const id = crypto.randomUUID();
  const reference = await nextReference();
  const dueDate = draft.dueDate || new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
  const customerId = await upsertCustomer({ name: draft.customerName, phone: draft.phone, area: draft.area });

  await sql`
    insert into orders (id, reference, customer_id, customer_name, phone, area, channel,
                        delivery_minor, status, payment, paid_minor, note, due_date, install)
    values (${id}, ${reference}, ${customerId}, ${draft.customerName || 'Unnamed customer'},
            ${draft.phone || ''}, ${draft.area || ''}, ${draft.channel},
            ${draft.deliveryMinor ?? 0}::bigint, 'new', 'unpaid', 0, ${draft.note ?? ''}, ${dueDate}::date,
            ${draft.install ?? false})
  `;

  // One statement for every line rather than a loop of inserts, because each
  // round trip over the HTTP driver costs about as much as the whole request.
  //
  // The cost is copied at the moment of sale, the same as the price: the one
  // the line brought with it (a quoted custom job), or else the catalogue's.
  // Done here because every way an order is made (the shop, the website, the
  // assistant, an accepted quote) comes through this function.
  for (const item of draft.items) {
    await sql`
      insert into order_items (order_id, product_slug, name, size_label, finish, qty, unit_minor, cost_minor)
      values (${id}, ${item.productSlug}, ${item.name}, ${item.sizeLabel}, ${item.finish},
              ${item.qty}, ${item.unitMinor}::bigint,
              coalesce(${item.costMinor ?? null}::bigint,
                       (select cost_minor from products where slug = ${item.productSlug})))
    `;
  }

  const created = await findOrder(id);
  if (!created) throw new Error('The order was written but could not be read back.');
  return created;
}

/**
 * A customer record, created or refreshed.
 *
 * Keyed on the phone number, not the name. People give a different spelling of
 * their name every time and never a different number. A customer with no usable
 * number gets no record at all rather than a row keyed on an empty string,
 * which would make every anonymous walk-in the same person.
 */
export async function upsertCustomer(person: { name: string; phone: string; area?: string }): Promise<string | null> {
  const key = phoneKey(person.phone);
  if (!key) return null;

  const sql = db();
  const rows = await sql`
    insert into customers (id, name, phone, phone_key, area)
    values (${crypto.randomUUID()}, ${person.name || 'Unnamed customer'}, ${person.phone}, ${key}, ${person.area ?? ''})
    on conflict (phone_key) do update set
      name = case when excluded.name = 'Unnamed customer' then customers.name else excluded.name end,
      area = case when excluded.area = '' then customers.area else excluded.area end
    returning id
  ` as Row[];

  return str(rows[0]?.id) || null;
}

export async function setEnquiryStage(id: string, stage: Enquiry['stage']): Promise<Enquiry | null> {
  const sql = db();
  const rows = await sql`
    update enquiries set stage = ${stage}, updated_at = now()
    where id = ${id}
    returning id, name, phone, channel, message, stage, interest, transcript,
              captured_by_assistant,
              to_char(created_at, 'YYYY-MM-DD"T"HH24:MI:SS') as created_at
  ` as Row[];
  return rows.length ? toEnquiry(rows[0]) : null;
}

/**
 * Records a lead, from the assistant or from a person typing one in.
 *
 * The same person coming back is not a new lead, so this is an upsert on the
 * phone key. A returning customer updates the message and the transcript, and a
 * lead previously marked lost comes back to new, because someone who writes in
 * again has stopped being lost.
 */
export async function captureLead(lead: {
  name: string;
  phone: string;
  channel: Enquiry['channel'];
  message: string;
  interest?: string;
  transcript?: string;
  capturedByAssistant?: boolean;
}): Promise<Enquiry> {
  const sql = db();
  const key = phoneKey(lead.phone) || null;

  const rows = await sql`
    insert into enquiries (id, name, phone, phone_key, channel, message, stage,
                           interest, transcript, captured_by_assistant)
    values (${crypto.randomUUID()}, ${lead.name || 'Name not given'}, ${lead.phone}, ${key},
            ${lead.channel}, ${lead.message}, 'new',
            ${lead.interest ?? null}, ${lead.transcript ?? null}, ${lead.capturedByAssistant ?? false})
    on conflict (phone_key) where phone_key is not null do update set
      name       = case when excluded.name = 'Name not given' then enquiries.name else excluded.name end,
      message    = coalesce(nullif(excluded.message, ''), enquiries.message),
      interest   = coalesce(excluded.interest, enquiries.interest),
      transcript = coalesce(excluded.transcript, enquiries.transcript),
      stage      = case when enquiries.stage = 'lost' then 'new' else enquiries.stage end,
      updated_at = now()
    returning id, name, phone, channel, message, stage, interest, transcript,
              captured_by_assistant,
              to_char(created_at, 'YYYY-MM-DD"T"HH24:MI:SS') as created_at
  ` as Row[];

  // Also worth a customer record: someone who left a number is someone the shop
  // can sell to again, whether or not this enquiry ever becomes an order.
  await upsertCustomer({ name: lead.name, phone: lead.phone });

  return toEnquiry(rows[0]);
}

/**
 * Records money arriving against an order.
 *
 * TWO WRITES, ONE TRANSACTION. The payment goes into `payments`, which is the
 * history and the only thing that knows WHEN money arrived, and the order's
 * cached `paid_minor` and `payment` status are recomputed from that history.
 * If only the first landed, the order would show a balance it no longer owes;
 * if only the second, the month's takings would be wrong forever. Neon's HTTP
 * driver has no interactive transactions, but `sql.transaction` submits a batch
 * as one non-interactive transaction, which is exactly what this needs.
 *
 * THE STATUS IS DERIVED, NEVER TYPED IN. Before this existed, the Orders screen
 * set `payment` from a dropdown and `paid_minor` to the whole total or zero,
 * so a part payment could be described but not recorded, and the status could
 * disagree with the arithmetic. Now the money decides the status.
 *
 * A negative amount is a refund. It is recorded rather than deducted from a
 * total, so the month it happened in still adds up.
 */
export async function recordPayment(input: {
  orderId: string;
  amountMinor: number;
  method: 'transfer' | 'cash' | 'card' | 'pos' | 'other';
  receivedAt?: string;
  note?: string;
}): Promise<Order | null> {
  const sql = db();

  const exists = await sql`select id from orders where id = ${input.orderId}` as Row[];
  if (!exists.length) return null;

  const when = input.receivedAt || new Date().toISOString().slice(0, 10);

  await sql.transaction([
    sql`
      insert into payments (order_id, amount_minor, method, received_at, note)
      values (${input.orderId}, ${input.amountMinor}::bigint, ${input.method},
              ${when}::timestamptz, ${input.note ?? ''})
    `,
    sql`
      with paid as (
        select coalesce(sum(amount_minor), 0) as total
        from payments where order_id = ${input.orderId}
      ),
      owing as (
        select coalesce(sum(i.unit_minor * i.qty), 0) + o.delivery_minor as total
        from orders o
        left join order_items i on i.order_id = o.id
        where o.id = ${input.orderId}
        group by o.id
      )
      update orders set
        paid_minor = greatest(0, (select total from paid)),
        payment = case
          when (select total from paid) <= 0 then 'unpaid'
          when (select total from paid) >= (select total from owing) then 'paid'
          else 'part_paid'
        end
      where id = ${input.orderId}
    `,
  ]);

  return findOrder(input.orderId);
}

export async function recordExpense(input: {
  description: string;
  category: string;
  amountMinor: number;
  spentAt?: string;
  supplier?: string;
}): Promise<{ id: number }> {
  const sql = db();
  const when = input.spentAt || new Date().toISOString().slice(0, 10);

  const rows = await sql`
    insert into expenses (description, category, amount_minor, spent_at, supplier)
    values (${input.description}, ${input.category}, ${input.amountMinor}::bigint,
            ${when}::date, ${input.supplier ?? ''})
    returning id
  ` as Row[];

  return { id: num(rows[0]?.id) };
}

export async function deleteExpense(id: number): Promise<boolean> {
  const sql = db();
  const rows = await sql`delete from expenses where id = ${id} returning id` as Row[];
  return rows.length > 0;
}

/**
 * Removes a payment and puts the order back where it was.
 *
 * WHY DELETE EXISTS AT ALL. A payment typed as 5,000,000 instead of 50,000 is
 * one keystroke away and would wreck the month's takings, the order's balance
 * and the chase list at once. Without a way back the only remedy is somebody
 * editing the database by hand, which is not a remedy. Correcting a mistake has
 * to be as easy as making one.
 *
 * Same transaction shape as recording one, for the same reason: the row and the
 * order's cached total have to move together or the two disagree forever.
 */
export async function deletePayment(id: number): Promise<Order | null> {
  const sql = db();

  const found = await sql`select order_id from payments where id = ${id}` as Row[];
  if (!found.length) return null;
  const orderId = str(found[0].order_id);

  await sql.transaction([
    sql`delete from payments where id = ${id}`,
    sql`
      with paid as (
        select coalesce(sum(amount_minor), 0) as total
        from payments where order_id = ${orderId}
      ),
      owing as (
        select coalesce(sum(i.unit_minor * i.qty), 0) + o.delivery_minor as total
        from orders o
        left join order_items i on i.order_id = o.id
        where o.id = ${orderId}
        group by o.id
      )
      update orders set
        paid_minor = greatest(0, (select total from paid)),
        payment = case
          when (select total from paid) <= 0 then 'unpaid'
          when (select total from paid) >= (select total from owing) then 'paid'
          else 'part_paid'
        end
      where id = ${orderId}
    `,
  ]);

  return findOrder(orderId);
}

export async function setStock(productSlug: string, qty: number): Promise<void> {
  const sql = db();
  await sql`
    insert into stock (product_slug, qty) values (${productSlug}, ${Math.max(0, Math.round(qty))})
    on conflict (product_slug) do update set qty = excluded.qty, updated_at = now()
  `;
}
