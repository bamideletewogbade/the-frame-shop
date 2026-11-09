import { json, withCustomer } from '@/lib/api';
import { db } from '@/lib/db';

/**
 * A customer's own orders.
 *
 * SCOPED IN THE QUERY, not filtered afterwards. `where customer_id = ...` is
 * the whole security model here: there is no code path that fetches every order
 * and then narrows it, so there is nothing to forget.
 */
type Row = Record<string, unknown>;
const str = (value: unknown, fallback = '') => (typeof value === 'string' ? value : fallback);
const num = (value: unknown) => (typeof value === 'number' ? value : Number(value ?? 0) || 0);

export const GET = withCustomer('account/orders', async (_request, customer) => {
  const sql = db();

  const [orders, items] = await Promise.all([
    sql`
      select id, reference, status, payment, delivery_minor, paid_minor, area,
             to_char(due_date, 'YYYY-MM-DD') as due_date,
             to_char(created_at, 'YYYY-MM-DD') as created_at
      from orders where customer_id = ${customer.id}
      order by created_at desc, reference desc
    ` as Promise<Row[]>,
    sql`
      select i.order_id, i.product_slug, i.name, i.size_label, i.finish, i.qty, i.unit_minor
      from order_items i
      join orders o on o.id = i.order_id
      where o.customer_id = ${customer.id}
      order by i.id
    ` as Promise<Row[]>,
  ]);

  const byOrder = new Map<string, Row[]>();
  for (const row of items) {
    const key = str(row.order_id);
    byOrder.set(key, [...(byOrder.get(key) ?? []), row]);
  }

  return json({
    orders: orders.map((row) => {
      const lines = byOrder.get(str(row.id)) ?? [];
      const itemsMinor = lines.reduce((sum, line) => sum + num(line.unit_minor) * num(line.qty), 0);
      return {
        // The id is what the pay page is addressed by. It is the customer's own
        // order, scoped to them in the query above.
        id: str(row.id),
        reference: str(row.reference),
        status: str(row.status),
        payment: str(row.payment),
        area: str(row.area),
        dueDate: str(row.due_date),
        createdAt: str(row.created_at),
        totalMinor: itemsMinor + num(row.delivery_minor),
        paidMinor: num(row.paid_minor),
        items: lines.map((line) => ({
          slug: str(line.product_slug),
          name: str(line.name),
          sizeLabel: str(line.size_label),
          finish: str(line.finish),
          qty: num(line.qty),
          unitMinor: num(line.unit_minor),
        })),
      };
    }),
  });
});
