import { body, caught, fail, json, text, withCustomer } from '@/lib/api';
import { db } from '@/lib/db';
import { inviteFor } from '@/lib/reviews';

/**
 * A signed-in customer asks to review one of their own delivered orders, and
 * gets the same private review page the shop would send them on WhatsApp.
 * Scoped to the customer in the query, like every account route.
 */
export const POST = withCustomer('account/review', async (request, customer) => {
  const orderId = text((await body(request)).orderId, 64);
  if (!orderId) return fail('Which order?');
  try {
    const rows = (await db()`
      select status from orders where id = ${orderId} and customer_id = ${customer.id}
    `) as Array<{ status: string }>;
    if (!rows[0]) return fail('That order could not be found.', 404);
    if (rows[0].status !== 'delivered') return fail('You can review your order once it has reached you.', 409);
    const token = await inviteFor(orderId);
    return json({ url: `/review/${token}` });
  } catch (error) {
    return caught('account/review', error);
  }
});
