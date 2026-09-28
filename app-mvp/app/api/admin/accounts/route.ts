import { body, caught, fail, json, text } from '@/lib/api';
import { db } from '@/lib/db';
import { issueResetLink, linkPastOrders, unclaimedRowFor } from '@/lib/customer-auth';

/**
 * Website accounts, and the two things the shop does for them by hand.
 *
 *   GET                              every account, and which have history waiting
 *   POST { action: 'reset', id }     a one-time password reset link to paste
 *   POST { action: 'link', id }      give the account the orders under its number
 *
 * Behind the admin gate in proxy.ts like everything under /api/admin, and the
 * admin cookie is SameSite Strict, so another site cannot make Ope's browser
 * issue a reset link for someone.
 *
 * WHY BY HAND. Both actions need proof that the person asking owns the phone
 * number on the account. Until WhatsApp is connected to the Cloud API the site
 * cannot get that proof itself, and Ope can: a message from that number, in
 * her own WhatsApp, is it.
 */

type Row = Record<string, unknown>;

export async function GET() {
  try {
    const sql = db();
    const rows = await sql`
      select id, name, email, phone, phone_key, password_hash is not null as has_password,
             google_sub is not null as has_google, to_char(created_at, 'YYYY-MM-DD') as created_at
      from customers where email is not null
      order by created_at desc
    ` as Row[];

    const accounts = await Promise.all(rows.map(async (row) => {
      const waiting = row.phone_key ? null : await unclaimedRowFor(String(row.id));
      return {
        id: String(row.id),
        name: String(row.name ?? ''),
        email: String(row.email ?? ''),
        phone: String(row.phone ?? ''),
        hasPassword: Boolean(row.has_password),
        hasGoogle: Boolean(row.has_google),
        createdAt: String(row.created_at ?? ''),
        linked: Boolean(row.phone_key),
        waiting: waiting ? { name: waiting.name, orders: waiting.orders } : null,
      };
    }));

    return json({ accounts });
  } catch (error) {
    return caught('admin/accounts GET', error);
  }
}

export async function POST(request: Request) {
  const input = await body(request);
  const action = text(input.action, 10);
  const id = text(input.id, 64);
  if (!id) return fail('Which account?');

  try {
    const sql = db();
    const [account] = await sql`select id from customers where id = ${id} and email is not null` as Row[];
    if (!account) return fail('That account is not here any more.', 404);

    if (action === 'reset') {
      const link = await issueResetLink(id, new URL(request.url).origin);
      console.info('[admin/accounts] reset link issued for', id);
      return json(link);
    }

    if (action === 'link') {
      const linked = await linkPastOrders(id);
      if (!linked) return fail('There is nothing waiting to link to this account.', 409);
      console.info('[admin/accounts] linked', linked.orders, 'orders to', id);
      return json({ linked: { orders: linked.orders } });
    }

    return fail(`Unknown action: ${action}`);
  } catch (error) {
    return caught(`admin/accounts ${action}`, error);
  }
}
