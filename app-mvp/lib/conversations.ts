/**
 * Conversation state for channels that have no browser.
 *
 * SERVER ONLY.
 *
 * The website keeps the thread in React state and sends it back on each turn.
 * WhatsApp cannot, so the thread lives here, keyed on the normalised phone
 * number that customers and enquiries already use. One row per person per
 * channel, so the same phone on WhatsApp and on Instagram is two conversations
 * and one customer, which is the right shape: they are different rooms, not
 * different people.
 */

import { db } from '@/lib/db';
import { phoneKey } from '@/lib/phone';

export type Channel = 'whatsapp' | 'instagram' | 'website' | 'console';

export type Conversation = {
  id: string;
  channel: Channel;
  phoneKey: string;
  customerId: string | null;
  handledBy: 'agent' | 'human';
  state: Record<string, unknown>;
};

export type Turn = { direction: 'in' | 'out'; body: string; createdAt: string };

type Row = Record<string, unknown>;
const str = (value: unknown, fallback = '') => (typeof value === 'string' ? value : fallback);

function toConversation(row: Row): Conversation {
  return {
    id: str(row.id),
    channel: str(row.channel, 'whatsapp') as Channel,
    phoneKey: str(row.phone_key),
    customerId: typeof row.customer_id === 'string' ? row.customer_id : null,
    handledBy: str(row.handled_by, 'agent') as 'agent' | 'human',
    state: (row.state ?? {}) as Record<string, unknown>,
  };
}

/**
 * Finds the conversation for a number, creating it on first contact, and links
 * it to a customer record if one exists for that number.
 *
 * THE LINK IS WHERE THE VALUE IS. A returning buyer should be greeted as one,
 * with their orders already known, rather than asked who they are by a shop
 * they have bought from four times.
 */
export async function openConversation(phone: string, channel: Channel = 'whatsapp'): Promise<Conversation> {
  const key = phoneKey(phone);
  if (!key) throw new Error(`Not a usable phone number: ${phone}`);

  const sql = db();

  const existing = await sql`
    select id, channel, phone_key, customer_id, handled_by, state
    from conversations where channel = ${channel} and phone_key = ${key}
  ` as Row[];

  if (existing.length) {
    await sql`update conversations set last_at = now() where id = ${str(existing[0].id)}`;

    /**
     * Re-links whenever the stored id does not resolve to a customer.
     *
     * Covers two cases with one query. Somebody who messaged before creating an
     * account gets connected the moment they have one, without starting a new
     * conversation. And a customer_id left dangling by a reset heals itself
     * instead of leaving the agent unable to recognise somebody it greeted by
     * name ten minutes earlier.
     */
    const stored = str(existing[0].customer_id);
    const resolves = stored
      ? (await sql`select 1 from customers where id = ${stored}` as Row[]).length > 0
      : false;

    if (!resolves) {
      const found = await sql`select id from customers where phone_key = ${key}` as Row[];
      const linked = found.length ? str(found[0].id) : null;
      await sql`update conversations set customer_id = ${linked} where id = ${str(existing[0].id)}`;
      return { ...toConversation(existing[0]), customerId: linked };
    }

    return toConversation(existing[0]);
  }

  const customer = await sql`select id from customers where phone_key = ${key}` as Row[];

  const created = await sql`
    insert into conversations (id, channel, phone_key, customer_id)
    values (${crypto.randomUUID()}, ${channel}, ${key}, ${customer.length ? str(customer[0].id) : null})
    returning id, channel, phone_key, customer_id, handled_by, state
  ` as Row[];

  return toConversation(created[0]);
}

/**
 * Records a message, and says whether it was new.
 *
 * Returns false when `externalId` has been seen before, which is the entire
 * idempotency mechanism: the unique index rejects the insert and the caller
 * stops. Meta redelivers webhooks it does not get a fast 200 for, and without
 * this a retry would run the whole turn again, including any action in it.
 */
export async function recordMessage(
  conversationId: string,
  direction: 'in' | 'out',
  bodyText: string,
  externalId?: string,
): Promise<boolean> {
  const sql = db();
  try {
    await sql`
      insert into conversation_messages (conversation_id, direction, body, external_id)
      values (${conversationId}, ${direction}, ${bodyText.slice(0, 4000)}, ${externalId ?? null})
    `;
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/duplicate key|unique constraint/i.test(message)) return false;
    throw error;
  }
}

/** The recent thread, oldest first, for giving the model context. */
export async function recentTurns(conversationId: string, limit = 12): Promise<Turn[]> {
  const sql = db();
  const rows = await sql`
    select direction, body, to_char(created_at, 'YYYY-MM-DD"T"HH24:MI:SS') as created_at
    from conversation_messages
    where conversation_id = ${conversationId}
    order by created_at desc, id desc
    limit ${limit}
  ` as Row[];

  return rows
    .map((row) => ({
      direction: str(row.direction, 'in') as 'in' | 'out',
      body: str(row.body),
      createdAt: str(row.created_at),
    }))
    .reverse();
}

/** Merges into the existing state rather than replacing it. */
export async function setState(conversationId: string, patch: Record<string, unknown>): Promise<void> {
  const sql = db();
  await sql`
    update conversations
    set state = state || ${JSON.stringify(patch)}::jsonb, last_at = now()
    where id = ${conversationId}
  `;
}

export async function clearState(conversationId: string): Promise<void> {
  const sql = db();
  await sql`update conversations set state = '{}'::jsonb where id = ${conversationId}`;
}

/**
 * Hands the conversation to a person, or takes it back.
 *
 * While this says 'human' the agent must not send anything. It is checked
 * before the model is called at all, not after, so a handed-off conversation
 * costs nothing and cannot be talked over.
 */
export async function setHandledBy(conversationId: string, who: 'agent' | 'human'): Promise<void> {
  const sql = db();
  await sql`update conversations set handled_by = ${who}, last_at = now() where id = ${conversationId}`;
}

/** For the staff inbox: who is waiting, most recent first. */
export async function listConversations(limit = 50) {
  const sql = db();
  const rows = await sql`
    select c.id, c.channel, c.phone_key, c.handled_by,
           to_char(c.last_at, 'YYYY-MM-DD"T"HH24:MI:SS') as last_at,
           cu.name as customer_name,
           (select body from conversation_messages m
             where m.conversation_id = c.id order by m.created_at desc, m.id desc limit 1) as last_message,
           (select count(*) from conversation_messages m where m.conversation_id = c.id) as messages
    from conversations c
    left join customers cu on cu.id = c.customer_id
    order by c.last_at desc
    limit ${limit}
  ` as Row[];

  return rows.map((row) => ({
    id: str(row.id),
    channel: str(row.channel),
    phoneKey: str(row.phone_key),
    handledBy: str(row.handled_by),
    lastAt: str(row.last_at),
    customerName: str(row.customer_name) || null,
    lastMessage: str(row.last_message),
    messages: Number(row.messages ?? 0),
  }));
}
