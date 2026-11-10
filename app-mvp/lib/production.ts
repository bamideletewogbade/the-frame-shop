/**
 * The workshop: job cards for what has to be made, and the order status that
 * follows from them.
 *
 * SERVER ONLY. Reached through /api/admin/production, behind the passcode.
 *
 * THE ORDER STATUS FOLLOWS THE JOBS, not the other way round. Nobody has to
 * remember to mark an order "being made" or "ready": the first job to leave
 * Waiting does the first, the last job to reach Done does the second. The
 * status can still be set by hand on the Orders screen, for orders with nothing
 * to make.
 */

import { db } from '@/lib/db';
import type { Job, JobStage, OrderStatus, Unscheduled } from '@/data/admin-store';

type Row = Record<string, unknown>;

const str = (value: unknown, fallback = '') => (typeof value === 'string' ? value : fallback);
const num = (value: unknown) => (typeof value === 'number' ? value : Number(value ?? 0) || 0);

/**
 * Gives every line that needs making a job card, once.
 *
 * Run when the workshop screen loads rather than hooked into every path that
 * can confirm an order (the orders screen, a quote being accepted, the agent),
 * because a hook would have to be remembered in each of them and this cannot
 * be forgotten. The unique index on item_id makes it safe to run as often as
 * the screen is opened.
 */
export async function ensureJobs(): Promise<void> {
  await db()`
    insert into production_jobs (order_id, item_id)
    select i.order_id, i.id
    from order_items i
    join orders o on o.id = i.order_id
    left join products p on p.slug = i.product_slug
    where o.status in ('confirmed', 'in_production')
      and (p.made_to_order or i.product_slug in ('custom', 'custom-frame'))
    on conflict (item_id) do nothing
  `;
}

export async function loadProduction(): Promise<{ jobs: Job[]; unscheduled: Unscheduled[] }> {
  await ensureJobs();
  const sql = db();

  // Finished jobs stay on the board for three days, so the workshop sees what
  // it got done this week, then drop off. Anything on a delivered or cancelled
  // order is gone at once: it is not the workshop's problem any more.
  const [jobRows, looseRows] = await Promise.all([
    sql`
      select o.approved_design, j.id, j.order_id, o.reference, o.customer_name, o.status as order_status,
             to_char(o.due_date, 'YYYY-MM-DD') as due_date,
             i.product_slug, i.name, i.size_label, i.finish, i.qty, j.stage, j.assignee, j.note,
             o.note as order_note
      from production_jobs j
      join orders o on o.id = j.order_id
      join order_items i on i.id = j.item_id
      where o.status not in ('delivered', 'cancelled')
        and (j.stage <> 'done' or j.done_at > now() - interval '3 days')
      order by o.due_date, o.reference, j.id
    ` as Promise<Row[]>,
    sql`
      select i.id, i.order_id, o.reference, o.customer_name, i.name, i.size_label, i.qty
      from order_items i
      join orders o on o.id = i.order_id
      left join production_jobs j on j.item_id = i.id
      where o.status in ('confirmed', 'in_production') and j.id is null and i.product_slug <> 'service'
      order by o.due_date, o.reference, i.id
    ` as Promise<Row[]>,
  ]);

  return {
    jobs: jobRows.map((row) => ({
      approvedDesign: row.approved_design as Job['approvedDesign'],
      id: num(row.id),
      orderId: str(row.order_id),
      orderReference: str(row.reference),
      customerName: str(row.customer_name),
      orderStatus: str(row.order_status) as OrderStatus,
      dueDate: str(row.due_date),
      productSlug: str(row.product_slug),
      name: str(row.name),
      sizeLabel: str(row.size_label),
      finish: str(row.finish),
      qty: num(row.qty),
      stage: str(row.stage, 'waiting') as JobStage,
      assignee: str(row.assignee),
      note: str(row.note),
      orderNote: str(row.order_note),
    })),
    unscheduled: looseRows.map((row) => ({
      itemId: num(row.id),
      orderId: str(row.order_id),
      orderReference: str(row.reference),
      customerName: str(row.customer_name),
      name: str(row.name),
      sizeLabel: str(row.size_label),
      qty: num(row.qty),
    })),
  };
}

/** Sends a ready made line to the workshop anyway: it needs a new mount, a repair, a different frame. */
export async function addJob(itemId: number): Promise<void> {
  await db()`
    insert into production_jobs (order_id, item_id)
    select order_id, id from order_items where id = ${itemId}
    on conflict (item_id) do nothing
  `;
}

/**
 * Moves a job, then lets the order catch up.
 *
 * Returns the order's status afterwards so the screen can say "TFS-1044 is
 * ready" at the moment it happens, which is when somebody needs to message the
 * customer.
 */
export async function updateJob(id: number, patch: { stage?: JobStage; assignee?: string; note?: string }): Promise<{ orderStatus: OrderStatus } | null> {
  const sql = db();
  const stage = patch.stage ?? null;

  const rows = await sql`
    update production_jobs set
      stage      = coalesce(${stage}, stage),
      assignee   = coalesce(${patch.assignee ?? null}, assignee),
      note       = coalesce(${patch.note ?? null}, note),
      started_at = case when ${stage}::text is not null and ${stage}::text <> 'waiting'
                        then coalesce(started_at, now()) else started_at end,
      done_at    = case when ${stage}::text = 'done' then coalesce(done_at, now())
                        when ${stage}::text is not null then null
                        else done_at end,
      updated_at = now()
    where id = ${id}
    returning order_id
  ` as Row[];
  if (!rows.length) return null;

  const orderId = str(rows[0].order_id);

  // Only orders the workshop owns move. A cancelled order stays cancelled, and
  // an order already out with the driver is not pulled back into production
  // because somebody tidied up an old card.
  const moved = await sql`
    with j as (
      select count(*) as total,
             count(*) filter (where stage = 'done') as done,
             count(*) filter (where stage <> 'waiting') as started
      from production_jobs where order_id = ${orderId}
    )
    update orders set status = case
      when (select total from j) > 0 and (select done from j) = (select total from j) then 'ready'
      when (select started from j) > 0 then 'in_production'
      when status = 'ready' then 'confirmed'
      else status end
    where id = ${orderId} and status in ('confirmed', 'in_production', 'ready')
    returning status
  ` as Row[];

  if (moved.length) return { orderStatus: str(moved[0].status) as OrderStatus };
  const now = await sql`select status from orders where id = ${orderId}` as Row[];
  return { orderStatus: str(now[0]?.status) as OrderStatus };
}
