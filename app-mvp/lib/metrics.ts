/**
 * What the business is actually doing, in numbers.
 *
 * SERVER ONLY, and read only. Nothing here writes.
 *
 * THIS FILE IS THE ONLY PLACE A FIGURE ON THE OVERVIEW SCREEN COMES FROM, and
 * that is deliberate. The AI note on that screen is written by a model, which
 * means a model could write "you took four hundred thousand this month" and be
 * wrong. It cannot reach a tile, because a tile reads what is computed here and
 * the model is handed the same numbers as input. Language from the model,
 * arithmetic from Postgres. The same rule the wall preview follows, where the
 * model returns coordinates and the compositor draws the real piece.
 *
 * EVERY AMOUNT IS KOBO. Integers, never floats. Postgres returns bigint sums as
 * strings over the wire, so every one of them goes through `num` rather than
 * being trusted, which is how "8500000" quietly became a string concatenation
 * the first time this was written by hand.
 */

import { db } from '@/lib/db';

type Row = Record<string, unknown>;

const num = (value: unknown) => (typeof value === 'number' ? value : Number(value ?? 0) || 0);
const str = (value: unknown, fallback = '') => (typeof value === 'string' ? value : fallback);

/** A closed period, as YYYY-MM-DD. Both ends inclusive of the days named. */
export type Period = { from: string; to: string };

/** The month a date falls in, and the one before it, for comparison. */
export function monthAround(today = new Date()): { current: Period; previous: Period; label: string } {
  const year = today.getUTCFullYear();
  const month = today.getUTCMonth();
  const first = (y: number, m: number) => new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
  const last = (y: number, m: number) => new Date(Date.UTC(y, m + 1, 0)).toISOString().slice(0, 10);

  return {
    current: { from: first(year, month), to: last(year, month) },
    previous: { from: first(year, month - 1), to: last(year, month - 1) },
    label: new Date(Date.UTC(year, month, 1)).toLocaleString('en-NG', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
  };
}

export type Sales = {
  orders: number;
  itemsMinor: number;
  deliveryMinor: number;
  totalMinor: number;
  /** Total divided by orders, or zero when there were none. */
  averageMinor: number;
};

/**
 * What was SOLD in a period, counted by when the order was placed.
 *
 * Not the same question as what was PAID, which is `paymentsBetween`. A shop
 * that sells on part payment has two different months in mind when it asks "how
 * did we do", and conflating them is how a good sales month looks like a cash
 * crisis. Cancelled orders are excluded: they were never a sale.
 */
export async function salesBetween(period: Period): Promise<Sales> {
  const sql = db();
  const rows = await sql`
    with sold as (
      select o.id, o.delivery_minor,
             coalesce(sum(i.unit_minor * i.qty), 0) as items_minor
      from orders o
      left join order_items i on i.order_id = o.id
      where o.status <> 'cancelled'
        and o.created_at >= ${period.from}::date
        and o.created_at < (${period.to}::date + 1)
      group by o.id
    )
    select count(*)                                  as orders,
           coalesce(sum(items_minor), 0)             as items_minor,
           coalesce(sum(delivery_minor), 0)          as delivery_minor,
           coalesce(sum(items_minor + delivery_minor), 0) as total_minor
    from sold
  ` as Row[];

  const orders = num(rows[0]?.orders);
  const totalMinor = num(rows[0]?.total_minor);

  return {
    orders,
    itemsMinor: num(rows[0]?.items_minor),
    deliveryMinor: num(rows[0]?.delivery_minor),
    totalMinor,
    averageMinor: orders ? Math.round(totalMinor / orders) : 0,
  };
}

/**
 * What actually landed in a period, by when the money arrived.
 *
 * Joined to orders, like `recentPayments` and `methodMix`, so all three agree.
 * This one used to sum the table on its own, and when a broken reset left
 * orphaned payment rows behind it reported ₦558,000 while the list of payments
 * underneath it showed ₦249,000. The join is cheap and a total that disagrees
 * with the rows it is a total of is the kind of bug nobody reports, they just
 * stop trusting the screen.
 */
export async function paymentsBetween(period: Period): Promise<{ count: number; totalMinor: number }> {
  const sql = db();
  const rows = await sql`
    select count(*) as count, coalesce(sum(p.amount_minor), 0) as total_minor
    from payments p
    join orders o on o.id = p.order_id
    where p.received_at >= ${period.from}::date
      and p.received_at < (${period.to}::date + 1)
  ` as Row[];
  return { count: num(rows[0]?.count), totalMinor: num(rows[0]?.total_minor) };
}

export type Owed = {
  totalMinor: number;
  orders: number;
  /** Age of the oldest unpaid order in days, which is the number that matters. */
  oldestDays: number;
};

/**
 * Money owed to the shop.
 *
 * Aged, because a total on its own is not actionable. Ninety thousand owed
 * across orders placed this week is normal trading; the same ninety thousand
 * where the oldest is sixty days old is a collection problem, and the screen
 * should be able to tell the difference.
 */
export async function owed(): Promise<Owed> {
  const sql = db();
  const rows = await sql`
    with balance as (
      select o.id, o.created_at,
             coalesce(sum(i.unit_minor * i.qty), 0) + o.delivery_minor - o.paid_minor as due_minor
      from orders o
      left join order_items i on i.order_id = o.id
      where o.status <> 'cancelled'
      group by o.id
    )
    select coalesce(sum(due_minor), 0) as total_minor,
           count(*)                    as orders,
           coalesce(max(extract(day from now() - created_at)), 0) as oldest_days
    from balance
    where due_minor > 0
  ` as Row[];

  return {
    totalMinor: num(rows[0]?.total_minor),
    orders: num(rows[0]?.orders),
    oldestDays: Math.round(num(rows[0]?.oldest_days)),
  };
}

export type Promise_ = {
  id: string;
  reference: string;
  customerName: string;
  phone: string;
  status: string;
  fulfilment: string;
  area: string;
  dueDate: string;
  daysLate: number;
  totalMinor: number;
  dueMinor: number;
  itemsSummary: string;
};

/**
 * Orders past their promised date, and orders due within `withinDays`.
 *
 * One query for both, because they are the same question asked at two points on
 * a calendar, and the screen shows them together as "promises you have made".
 */
export async function promises(withinDays = 3): Promise<{ late: Promise_[]; soon: Promise_[] }> {
  const sql = db();
  const rows = await sql`
    select o.id, o.reference, o.customer_name, o.phone, o.status, o.fulfilment, o.area, o.paid_minor,
           to_char(o.due_date, 'YYYY-MM-DD') as due_date,
           (current_date - o.due_date)       as days_late,
           coalesce(sum(i.unit_minor * i.qty), 0) + o.delivery_minor as total_minor,
           coalesce(string_agg(i.name || case when i.qty > 1 then ' ×' || i.qty else '' end, ', ' order by i.id), '') as items_summary
    from orders o
    left join order_items i on i.order_id = o.id
    where o.status not in ('delivered', 'cancelled')
      and o.due_date <= current_date + ${withinDays}::int
    group by o.id
    order by o.due_date
  ` as Row[];

  const all = rows.map((row) => {
    const totalMinor = num(row.total_minor);
    const dueMinor = Math.max(0, totalMinor - num(row.paid_minor));
    return {
      id: str(row.id),
      reference: str(row.reference),
      customerName: str(row.customer_name),
      phone: str(row.phone),
      status: str(row.status),
      fulfilment: str(row.fulfilment, 'delivery'),
      area: str(row.area),
      dueDate: str(row.due_date),
      daysLate: num(row.days_late),
      totalMinor,
      dueMinor,
      itemsSummary: str(row.items_summary),
    };
  });

  return {
    late: all.filter((entry) => entry.daysLate > 0),
    soon: all.filter((entry) => entry.daysLate <= 0),
  };
}

/** Customers who have written in and not been answered, oldest first. */
export async function waiting(): Promise<Array<{ id: string; name: string; phone: string; channel: string; message: string; interest: string; hours: number }>> {
  const sql = db();
  const rows = await sql`
    select id, name, phone, channel, message, coalesce(interest, '') as interest,
           extract(epoch from (now() - created_at)) / 3600 as hours
    from enquiries
    where stage = 'new'
    order by created_at
  ` as Row[];

  return rows.map((row) => ({
    id: str(row.id),
    name: str(row.name),
    phone: str(row.phone),
    channel: str(row.channel),
    message: str(row.message),
    interest: str(row.interest),
    hours: Math.round(num(row.hours)),
  }));
}

/** What sold, best first. The answer to "what should I make more of". */
export async function topProducts(period: Period, limit = 5) {
  const sql = db();
  const rows = await sql`
    select i.product_slug, i.name,
           sum(i.qty)                    as qty,
           sum(i.unit_minor * i.qty)     as revenue_minor
    from order_items i
    join orders o on o.id = i.order_id
    where o.status <> 'cancelled'
      and o.created_at >= ${period.from}::date
      and o.created_at < (${period.to}::date + 1)
    group by i.product_slug, i.name
    order by revenue_minor desc
    limit ${limit}
  ` as Row[];

  return rows.map((row) => ({
    slug: str(row.product_slug),
    name: str(row.name),
    qty: num(row.qty),
    revenueMinor: num(row.revenue_minor),
  }));
}

/**
 * Which front door actually produces orders.
 *
 * She runs three Instagram accounts, a WhatsApp line and now a website, and has
 * no way of knowing which of them is worth her time. This is the number that
 * answers it, and it is the reason `channel` travels with every enquiry and
 * every order.
 */
export async function channelMix(period: Period) {
  const sql = db();
  // Totalled per ORDER first, then per channel. Grouping straight off the
  // join counted an order once per line item, so a two piece walk in order was
  // "2 orders", the channels added up to six while the month had five, and
  // delivery was charged once per line on anything with more than one piece.
  const rows = await sql`
    with per_order as (
      select o.id, o.channel,
             o.delivery_minor + coalesce(sum(i.unit_minor * i.qty), 0) as total_minor
      from orders o
      left join order_items i on i.order_id = o.id
      where o.status <> 'cancelled'
        and o.created_at >= ${period.from}::date
        and o.created_at < (${period.to}::date + 1)
      group by o.id
    )
    select channel, count(*) as orders, coalesce(sum(total_minor), 0) as revenue_minor
    from per_order
    group by channel
    order by revenue_minor desc
  ` as Row[];

  return rows.map((row) => ({
    channel: str(row.channel),
    orders: num(row.orders),
    revenueMinor: num(row.revenue_minor),
  }));
}

/** How many people who wrote in ended up ordering. */
export async function enquiryConversion(period: Period) {
  const sql = db();
  const rows = await sql`
    select count(*) filter (where true)             as enquiries,
           count(*) filter (where stage = 'ordered') as ordered,
           count(*) filter (where stage = 'lost')    as lost
    from enquiries
    where created_at >= ${period.from}::date
      and created_at < (${period.to}::date + 1)
  ` as Row[];

  return {
    enquiries: num(rows[0]?.enquiries),
    ordered: num(rows[0]?.ordered),
    lost: num(rows[0]?.lost),
  };
}

export type AgedDebt = {
  orderId: string;
  reference: string;
  customerName: string;
  phone: string;
  dueMinor: number;
  totalMinor: number;
  dueDate: string;
  /** Days past the promised date. Negative means it is not due yet. */
  daysOverdue: number;
};

/**
 * Who owes what, and for how long.
 *
 * AGED, BECAUSE A TOTAL IS NOT A TASK. "Ninety four thousand owed" tells her
 * nothing she can act on. The same amount split as "one order not due yet" and
 * "one order forty days late" is two completely different mornings, and only
 * the second one is a phone call. Ordered by how late, so the top of the list
 * is always the next call to make.
 */
export async function agedDebt(): Promise<AgedDebt[]> {
  const sql = db();
  const rows = await sql`
    select o.id, o.reference, o.customer_name, o.phone,
           to_char(o.due_date, 'YYYY-MM-DD') as due_date,
           (current_date - o.due_date)       as days_overdue,
           coalesce(sum(i.unit_minor * i.qty), 0) + o.delivery_minor as total_minor,
           coalesce(sum(i.unit_minor * i.qty), 0) + o.delivery_minor - o.paid_minor as due_minor
    from orders o
    left join order_items i on i.order_id = o.id
    where o.status <> 'cancelled'
    group by o.id
    having coalesce(sum(i.unit_minor * i.qty), 0) + o.delivery_minor - o.paid_minor > 0
    order by o.due_date
  ` as Row[];

  return rows.map((row) => ({
    orderId: str(row.id),
    reference: str(row.reference),
    customerName: str(row.customer_name),
    phone: str(row.phone),
    dueMinor: num(row.due_minor),
    totalMinor: num(row.total_minor),
    dueDate: str(row.due_date),
    daysOverdue: num(row.days_overdue),
  }));
}

/**
 * Money owed, split by how late it is.
 *
 * The boundaries are a business judgement, so they live here in words rather
 * than in a CASE expression: thirty days is the point where a Lagos shop stops
 * expecting a transfer and starts making a phone call. The Money screen and the
 * overview both read this, so the two can never disagree about who is late.
 */
export function ageDebts(debts: AgedDebt[]) {
  const sum = (list: AgedDebt[]) => list.reduce((total, debt) => total + debt.dueMinor, 0);
  const notYetDue = debts.filter((debt) => debt.daysOverdue <= 0);
  const upToAWeek = debts.filter((debt) => debt.daysOverdue > 0 && debt.daysOverdue <= 7);
  const upToAMonth = debts.filter((debt) => debt.daysOverdue > 7 && debt.daysOverdue <= 30);
  const overAMonth = debts.filter((debt) => debt.daysOverdue > 30);
  return {
    totalMinor: sum(debts),
    orders: debts.length,
    notYetDueMinor: sum(notYetDue),
    upToAWeekMinor: sum(upToAWeek),
    upToAMonthMinor: sum(upToAMonth),
    overAMonthMinor: sum(overAMonth),
  };
}

export type Week = { start: string; soldMinor: number; orders: number; receivedMinor: number; spentMinor: number };

/**
 * The last `weeks` weeks, oldest first: sold, received and spent per week.
 *
 * WEEKS, NOT MONTHS, while the shop is new to the system. A six month chart
 * with one month of history is five empty columns and one full one, which says
 * nothing. Twelve weeks shows a direction as soon as there are a few weeks of
 * orders. Every week is present even when nothing happened in it, because a
 * missing week and a quiet week are different facts and a chart that skips the
 * gap draws a trend that did not happen.
 *
 * Sold is totalled per order before it is totalled per week, for the same
 * reason as channelMix: straight off the join, delivery is counted once per
 * line item.
 */
export async function weeklyTrend(weeks = 12): Promise<Week[]> {
  const sql = db();
  const rows = await sql`
    with span as (
      select generate_series(
        date_trunc('week', current_date) - (${weeks - 1}::int * interval '1 week'),
        date_trunc('week', current_date),
        interval '1 week'
      )::date as start
    ),
    per_order as (
      select o.id, date_trunc('week', o.created_at)::date as start,
             o.delivery_minor + coalesce(sum(i.unit_minor * i.qty), 0) as total_minor
      from orders o
      left join order_items i on i.order_id = o.id
      where o.status <> 'cancelled'
      group by o.id
    ),
    sold as (select start, sum(total_minor) as minor, count(*) as orders from per_order group by start),
    received as (
      select date_trunc('week', p.received_at)::date as start, sum(p.amount_minor) as minor
      from payments p join orders o on o.id = p.order_id
      group by 1
    ),
    spent as (
      select date_trunc('week', spent_at)::date as start, sum(amount_minor) as minor
      from expenses group by 1
    )
    select to_char(span.start, 'YYYY-MM-DD') as start,
           coalesce(sold.minor, 0) as sold_minor, coalesce(sold.orders, 0) as orders,
           coalesce(received.minor, 0) as received_minor, coalesce(spent.minor, 0) as spent_minor
    from span
    left join sold on sold.start = span.start
    left join received on received.start = span.start
    left join spent on spent.start = span.start
    order by span.start
  ` as Row[];

  return rows.map((row) => ({
    start: str(row.start),
    soldMinor: num(row.sold_minor),
    orders: num(row.orders),
    receivedMinor: num(row.received_minor),
    spentMinor: num(row.spent_minor),
  }));
}

/** Money in, most recent first, for a period. */
export async function recentPayments(period: Period, limit = 25) {
  const sql = db();
  const rows = await sql`
    select p.id, p.amount_minor, p.method, p.note,
           to_char(p.received_at, 'YYYY-MM-DD') as received_at,
           o.reference, o.customer_name
    from payments p
    join orders o on o.id = p.order_id
    where p.received_at >= ${period.from}::date
      and p.received_at < (${period.to}::date + 1)
    order by p.received_at desc, p.id desc
    limit ${limit}
  ` as Row[];

  return rows.map((row) => ({
    id: num(row.id),
    amountMinor: num(row.amount_minor),
    method: str(row.method),
    note: str(row.note),
    receivedAt: str(row.received_at),
    reference: str(row.reference),
    customerName: str(row.customer_name),
  }));
}

/** How the money came in. Tells her whether online payment is worth the fees. */
export async function methodMix(period: Period) {
  const sql = db();
  const rows = await sql`
    select p.method, count(*) as count, coalesce(sum(p.amount_minor), 0) as total_minor
    from payments p
    join orders o on o.id = p.order_id
    where p.received_at >= ${period.from}::date
      and p.received_at < (${period.to}::date + 1)
    group by p.method
    order by total_minor desc
  ` as Row[];

  return rows.map((row) => ({
    method: str(row.method),
    count: num(row.count),
    totalMinor: num(row.total_minor),
  }));
}

/** Orders that still owe something, for the "record a payment" picker. */
export async function unpaidOrders() {
  const debts = await agedDebt();
  return debts.map((debt) => ({
    id: debt.orderId,
    reference: debt.reference,
    customerName: debt.customerName,
    dueMinor: debt.dueMinor,
    totalMinor: debt.totalMinor,
  }));
}

export const EXPENSE_CATEGORIES = [
  { id: 'materials', label: 'Frames, glass and materials' },
  { id: 'workshop', label: 'Workshop and labour' },
  { id: 'delivery', label: 'Delivery and transport' },
  { id: 'rent', label: 'Rent' },
  { id: 'power', label: 'Power and diesel' },
  { id: 'data', label: 'Phone and internet' },
  { id: 'ads', label: 'Adverts and promotion' },
  { id: 'fees', label: 'Bank and payment fees' },
  { id: 'other', label: 'Something else' },
] as const;

/** Money out in a period. */
export async function expensesBetween(period: Period): Promise<{ count: number; totalMinor: number }> {
  const sql = db();
  const rows = await sql`
    select count(*) as count, coalesce(sum(amount_minor), 0) as total_minor
    from expenses
    where spent_at >= ${period.from}::date and spent_at <= ${period.to}::date
  ` as Row[];
  return { count: num(rows[0]?.count), totalMinor: num(rows[0]?.total_minor) };
}

export async function recentExpenses(period: Period, limit = 40) {
  const sql = db();
  const rows = await sql`
    select id, description, category, amount_minor, supplier,
           to_char(spent_at, 'YYYY-MM-DD') as spent_at
    from expenses
    where spent_at >= ${period.from}::date and spent_at <= ${period.to}::date
    order by spent_at desc, id desc
    limit ${limit}
  ` as Row[];

  return rows.map((row) => ({
    id: num(row.id),
    description: str(row.description),
    category: str(row.category),
    amountMinor: num(row.amount_minor),
    supplier: str(row.supplier),
    spentAt: str(row.spent_at),
  }));
}

/** Where the money went, biggest first. */
export async function spendByCategory(period: Period) {
  const sql = db();
  const rows = await sql`
    select category, count(*) as count, coalesce(sum(amount_minor), 0) as total_minor
    from expenses
    where spent_at >= ${period.from}::date and spent_at <= ${period.to}::date
    group by category
    order by total_minor desc
  ` as Row[];

  return rows.map((row) => ({
    category: str(row.category),
    count: num(row.count),
    totalMinor: num(row.total_minor),
  }));
}

/**
 * What each piece EARNS, not what it takes in: price minus the cost to make,
 * on what was sold in the period.
 *
 * ONLY LINES WITH A COST COUNT TOWARD THE MARGIN. A line sold before its cost
 * was entered has no cost, and treating that as zero would report its whole
 * price as profit. Those lines are left out of the margin and their takings
 * are reported separately, so the screen can say "this covers 60% of sales"
 * instead of quietly overstating.
 *
 * Custom jobs and services are grouped under one name each, because every
 * custom line has its own description and a table of fifty one-off rows says
 * nothing about which kind of work pays.
 */
export async function marginBetween(period: Period) {
  const sql = db();
  const rows = await sql`
    select
      i.product_slug as slug,
      case when i.product_slug = 'custom' then 'Custom framing'
           when i.product_slug = 'service' then 'Installation and services'
           else min(i.name) end as name,
      sum(i.qty) as qty,
      coalesce(sum(i.qty) filter (where i.cost_minor is not null), 0) as costed_qty,
      sum(i.unit_minor * i.qty) as revenue,
      coalesce(sum(i.unit_minor * i.qty) filter (where i.cost_minor is not null), 0) as costed_revenue,
      coalesce(sum(i.cost_minor * i.qty) filter (where i.cost_minor is not null), 0) as cost
    from order_items i
    join orders o on o.id = i.order_id
    where o.status <> 'cancelled'
      and o.created_at >= ${period.from}::date
      and o.created_at < (${period.to}::date + 1)
    group by i.product_slug
    order by revenue desc
  ` as Row[];

  const lines = rows.map((row) => {
    const revenueMinor = num(row.revenue);
    const costedRevenueMinor = num(row.costed_revenue);
    const costMinor = num(row.cost);
    const marginMinor = costedRevenueMinor - costMinor;
    return {
      slug: str(row.slug),
      name: str(row.name),
      qty: num(row.qty),
      /** How many of `qty` had a cost, so a partly costed line can say so. */
      costedQty: num(row.costed_qty),
      revenueMinor,
      costedRevenueMinor,
      costMinor,
      marginMinor,
      /** Null when nothing sold had a cost, so "no data" never reads as 0%. */
      marginPct: costedRevenueMinor > 0 ? Math.round((marginMinor / costedRevenueMinor) * 100) : null,
    };
  });

  const revenueMinor = lines.reduce((sum, line) => sum + line.revenueMinor, 0);
  const costedRevenueMinor = lines.reduce((sum, line) => sum + line.costedRevenueMinor, 0);
  const costMinor = lines.reduce((sum, line) => sum + line.costMinor, 0);
  return {
    lines,
    revenueMinor,
    costedRevenueMinor,
    costMinor,
    marginMinor: costedRevenueMinor - costMinor,
    marginPct: costedRevenueMinor > 0 ? Math.round(((costedRevenueMinor - costMinor) / costedRevenueMinor) * 100) : null,
    /** Share of sales the margin figure covers, 0 to 100. */
    coveredPct: revenueMinor > 0 ? Math.round((costedRevenueMinor / revenueMinor) * 100) : 0,
  };
}

export type MonthPoint = { start: string; receivedMinor: number; spentMinor: number; soldMinor: number };

/**
 * The last `months` calendar months, oldest first: money in, money out and
 * sales per month, for the Financials trend chart. Every month is present even
 * when nothing happened, for the same reason as weeklyTrend.
 */
export async function monthlyTrend(months = 6): Promise<MonthPoint[]> {
  const sql = db();
  const rows = await sql`
    with span as (
      select generate_series(
        date_trunc('month', current_date) - (${months - 1}::int * interval '1 month'),
        date_trunc('month', current_date),
        interval '1 month'
      )::date as start
    ),
    per_order as (
      select o.id, date_trunc('month', o.created_at)::date as start,
             o.delivery_minor + coalesce(sum(i.unit_minor * i.qty), 0) as total_minor
      from orders o
      left join order_items i on i.order_id = o.id
      where o.status <> 'cancelled'
      group by o.id
    ),
    sold as (select start, sum(total_minor) as minor from per_order group by start),
    received as (
      select date_trunc('month', p.received_at)::date as start, sum(p.amount_minor) as minor
      from payments p join orders o on o.id = p.order_id
      group by 1
    ),
    spent as (
      select date_trunc('month', spent_at)::date as start, sum(amount_minor) as minor
      from expenses group by 1
    )
    select to_char(span.start, 'YYYY-MM-DD') as start,
           coalesce(sold.minor, 0) as sold_minor,
           coalesce(received.minor, 0) as received_minor, coalesce(spent.minor, 0) as spent_minor
    from span
    left join sold on sold.start = span.start
    left join received on received.start = span.start
    left join spent on spent.start = span.start
    order by span.start
  ` as Row[];
  return rows.map((row) => ({
    start: str(row.start),
    soldMinor: num(row.sold_minor),
    receivedMinor: num(row.received_minor),
    spentMinor: num(row.spent_minor),
  }));
}

export type Money = Awaited<ReturnType<typeof moneyScreen>>;

export async function moneyScreen(period: Period) {
  const [received, sold, debts, payments, methods, spent, expenses, categories, margin, months] = await Promise.all([
    paymentsBetween(period),
    salesBetween(period),
    agedDebt(),
    recentPayments(period),
    methodMix(period),
    expensesBetween(period),
    recentExpenses(period),
    spendByCategory(period),
    marginBetween(period),
    monthlyTrend(6),
  ]);

  return {
    period,
    months,
    margin,
    received,
    sold,
    debts,
    payments,
    methods,
    spent,
    expenses,
    categories,
    /**
     * Money in minus money out, for the period. CASH, not accounting profit.
     *
     * The difference matters and the screen says so: buying two hundred
     * thousand naira of moulding in one month that gets sold across the next
     * three makes this month look like a disaster and the next two look
     * brilliant. It is still the number she actually asks for, because it is
     * the one that decides whether she can pay the rent.
     */
    kept: received.totalMinor - spent.totalMinor,
    owed: ageDebts(debts),
  };
}

export type Overview = Awaited<ReturnType<typeof overview>>;

export type NewOrderItem = {
  id: string;
  reference: string;
  customerName: string;
  phone: string;
  channel: string;
  area: string;
  fulfilment: string;
  dueDate: string;
  createdAt: string;
  totalMinor: number;
  dueMinor: number;
  itemsSummary: string;
};

/** New unconfirmed orders — confirming them moves custom/made-to-order pieces into the workshop. */
export async function newOrders(): Promise<NewOrderItem[]> {
  const sql = db();
  const rows = await sql`
    select o.id, o.reference, o.customer_name, o.phone, o.channel, o.area, o.fulfilment, o.paid_minor,
           coalesce(to_char(o.due_date, 'YYYY-MM-DD'), '') as due_date,
           to_char(o.created_at at time zone 'Africa/Lagos', 'YYYY-MM-DD HH24:MI') as created_at,
           coalesce(sum(i.unit_minor * i.qty), 0) + o.delivery_minor as total_minor,
           coalesce(string_agg(i.name || case when i.qty > 1 then ' ×' || i.qty else '' end, ', ' order by i.id), '') as items_summary
    from orders o
    left join order_items i on i.order_id = o.id
    where o.status = 'new'
    group by o.id
    order by o.created_at, o.reference
  ` as Row[];

  return rows.map((row) => {
    const totalMinor = num(row.total_minor);
    return {
      id: str(row.id),
      reference: str(row.reference),
      customerName: str(row.customer_name),
      phone: str(row.phone),
      channel: str(row.channel),
      area: str(row.area),
      fulfilment: str(row.fulfilment, 'delivery'),
      dueDate: str(row.due_date),
      createdAt: str(row.created_at),
      totalMinor,
      dueMinor: Math.max(0, totalMinor - num(row.paid_minor)),
      itemsSummary: str(row.items_summary),
    };
  });
}

export type HandoverOrder = {
  id: string;
  reference: string;
  customerName: string;
  phone: string;
  status: string;
  fulfilment: string;
  area: string;
  address: string;
  install: boolean;
  deliveryOn: string;
  driver: string;
  totalMinor: number;
  dueMinor: number;
  itemsSummary: string;
};

/** Orders finished and waiting to leave, and orders out with a rider now. */
export async function handoverOrders(): Promise<HandoverOrder[]> {
  const sql = db();
  const rows = await sql`
    select o.id, o.reference, o.customer_name, o.phone, o.status, o.fulfilment, o.area, o.address,
           o.install, coalesce(to_char(o.delivery_on, 'YYYY-MM-DD'), '') as delivery_on, o.driver, o.paid_minor,
           coalesce(sum(i.unit_minor * i.qty), 0) + o.delivery_minor as total_minor,
           coalesce(string_agg(i.name || case when i.qty > 1 then ' ×' || i.qty else '' end, ', ' order by i.id), '') as items_summary
    from orders o
    left join order_items i on i.order_id = o.id
    where o.status in ('ready', 'out_for_delivery')
    group by o.id
    order by case when o.status = 'out_for_delivery' then 0 else 1 end, o.delivery_on nulls last, o.due_date nulls last, o.created_at
  ` as Row[];

  return rows.map((row) => {
    const totalMinor = num(row.total_minor);
    return {
      id: str(row.id),
      reference: str(row.reference),
      customerName: str(row.customer_name),
      phone: str(row.phone),
      status: str(row.status),
      fulfilment: str(row.fulfilment, 'delivery'),
      area: str(row.area),
      address: str(row.address),
      install: row.install === true,
      deliveryOn: str(row.delivery_on),
      driver: str(row.driver),
      totalMinor,
      dueMinor: Math.max(0, totalMinor - num(row.paid_minor)),
      itemsSummary: str(row.items_summary),
    };
  });
}

/** Active workshop job counts for Today's studio pulse. */
export async function workshopPulse(): Promise<{ active: number; waiting: number; overdue: number }> {
  try {
    const rows = await db()`
      select count(*)                                              as active,
             count(*) filter (where j.stage = 'waiting')           as waiting,
             count(*) filter (where o.due_date < current_date)     as overdue
      from production_jobs j
      join orders o on o.id = j.order_id
      where o.status not in ('delivered', 'cancelled')
        and j.stage <> 'done'
    ` as Row[];
    return {
      active: num(rows[0]?.active),
      waiting: num(rows[0]?.waiting),
      overdue: num(rows[0]?.overdue),
    };
  } catch {
    return { active: 0, waiting: 0, overdue: 0 };
  }
}

export type PendingReview = { id: string; name: string; rating: number; body: string; hasPhoto: boolean; items: string[] };

/** Customer reviews waiting for approval. Empty if the review tables are not on this database yet. */
export async function pendingReviews(limit = 4): Promise<PendingReview[]> {
  try {
    const rows = await db()`
      select r.id, r.name, r.rating, r.body, (r.photo is not null) as has_photo,
             coalesce(array_agg(distinct i.name) filter (where i.name is not null), '{}') as items
      from reviews r
      left join order_items i on i.order_id = r.order_id
      where r.status = 'pending'
      group by r.id
      order by r.created_at desc
      limit ${limit}
    ` as Row[];
    return rows.map((row) => ({
      id: str(row.id),
      name: str(row.name),
      rating: num(row.rating),
      body: str(row.body),
      hasPhoto: Boolean(row.has_photo),
      items: Array.isArray(row.items) ? (row.items as string[]).filter(Boolean) : [],
    }));
  } catch {
    return [];
  }
}

/** Live catalogue pieces that currently read Sold out (stock = 0). */
export async function soldOutLive(): Promise<Array<{ slug: string; name: string }>> {
  try {
    const rows = await db()`
      select p.slug, p.name
      from products p
      join stock s on s.product_slug = p.slug
      where p.status = 'live' and s.qty = 0
      order by p.sort, p.name
      limit 8
    ` as Row[];
    return rows.map((row) => ({ slug: str(row.slug), name: str(row.name) }));
  } catch {
    return [];
  }
}

/** What happened today in Lagos time: orders placed and cash received. */
export async function todayPulse(): Promise<{ orders: number; soldMinor: number; receivedMinor: number }> {
  const sql = db();
  const [salesRows, payRows] = await Promise.all([
    sql`
      with per_order as (
        select o.id, o.delivery_minor + coalesce(sum(i.unit_minor * i.qty), 0) as total_minor
        from orders o
        left join order_items i on i.order_id = o.id
        where o.status <> 'cancelled'
          and (o.created_at at time zone 'Africa/Lagos')::date = (now() at time zone 'Africa/Lagos')::date
        group by o.id
      )
      select count(*) as orders, coalesce(sum(total_minor), 0) as total_minor from per_order
    ` as Promise<Row[]>,
    sql`
      select coalesce(sum(p.amount_minor), 0) as received_minor
      from payments p
      join orders o on o.id = p.order_id
      where (p.received_at at time zone 'Africa/Lagos')::date = (now() at time zone 'Africa/Lagos')::date
    ` as Promise<Row[]>,
  ]);
  return {
    orders: num(salesRows[0]?.orders),
    soldMinor: num(salesRows[0]?.total_minor),
    receivedMinor: num(payRows[0]?.received_minor),
  };
}

/** Customer reviews waiting for approval. 0 if the review tables are not on this database yet. */
export async function reviewsWaiting(): Promise<number> {
  try {
    const rows = await db()`select count(*) as waiting from reviews where status = 'pending'` as Row[];
    return num(rows[0]?.waiting);
  } catch {
    return 0;
  }
}

/**
 * Everything the overview screen needs, in one pass.
 *
 * Issued together rather than awaited one at a time: over the HTTP driver each
 * query is its own round trip to Neon, and nine of them in sequence is nine
 * times the latency for no reason.
 */
/** Matches the Products screen's attention filter, counting each live piece once. */
export async function productsNeedingAttention(): Promise<number | null> {
  try {
    const rows = await db()`
      select count(*) as attention from products p
      where p.status = 'live' and (
        coalesce(p.image, '') = '' or (
          not p.made_to_order and exists (
            select 1 from stock s where s.product_slug = p.slug and s.qty = 0
          )
        )
      )
    ` as Row[];
    return num(rows[0]?.attention);
  } catch (error) {
    console.error('[product attention]', error instanceof Error ? error.message : error);
    return null;
  }
}

export async function overview(today = new Date(), options: { forNote?: boolean } = {}) {
  const { current, previous, label } = monthAround(today);

  // Fetch only what Today shows, including the catalogue attention count.
  // Dropped: today's pulse, workshop and sold-out lists, review previews and
  // last month's money in and out, none of which the page displays. Enquiry
  // conversion is only fetched for the AI note (options.forNote).
  const [
    salesNow, salesBefore, paidNow, spentNow,
    owing, due, unanswered, unconfirmed, handoverList, top, channels,
    reviewsCount, debts, weeks, conversion, productAttention,
  ] = await Promise.all([
    salesBetween(current),
    salesBetween(previous),
    paymentsBetween(current),
    expensesBetween(current),
    owed(),
    promises(),
    waiting(),
    newOrders(),
    handoverOrders(),
    topProducts(current),
    channelMix(current),
    reviewsWaiting(),
    agedDebt(),
    weeklyTrend(12),
    options.forNote ? enquiryConversion(current) : Promise.resolve({ enquiries: 0, ordered: 0 }),
    productsNeedingAttention(),
  ]);

  const handover = {
    ready: handoverList.filter((entry) => entry.status === 'ready').length,
    out: handoverList.filter((entry) => entry.status === 'out_for_delivery').length,
  };

  return {
    month: { label, ...current },
    sales: { current: salesNow, previous: salesBefore },
    received: { current: paidNow },
    spent: { current: spentNow },
    kept: { current: paidNow.totalMinor - spentNow.totalMinor },
    owed: owing,
    late: due.late,
    dueSoon: due.soon,
    waiting: unanswered,
    newOrders: unconfirmed,
    topProducts: top,
    channels,
    conversion,
    handover,
    reviewsWaiting: reviewsCount,
    productsNeedingAttention: productAttention,
    ageing: ageDebts(debts),
    weeks,
    /**
     * Honest about what is still not here. Money in minus money out is now
     * answerable and is what `kept` holds. What remains impossible is margin
     * per piece, which needs a cost price on the product.
     */
    missing: ['cost price per piece, so no margin'],
  };
}
