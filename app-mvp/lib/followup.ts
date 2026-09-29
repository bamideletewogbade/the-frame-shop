/**
 * Which quotes need following up, what the customer said, and what to do.
 *
 * SERVER ONLY. Reached through /api/admin/quotes/followup, behind the passcode.
 *
 * THREE LAYERS, and only the middle one is AI:
 *
 *   1. DUE, in plain SQL. Sent more than two days ago, not chased in the last
 *      three, chased fewer than three times, not snoozed, and not more than
 *      two weeks past its date. A rule, because "has it been 48 hours" is
 *      arithmetic and a model can only get arithmetic wrong.
 *
 *   2. WHAT THEY SAID, read by Jev: four yes/no questions about the
 *      customer's own words (data/followup.ts). Only when there ARE words. A
 *      quote with no reply on record is simply chased; asking a model to read
 *      nothing is how a confident answer appears from nowhere.
 *
 *   3. THE MESSAGE, from a template. Never generated. What the shop says to a
 *      customer about money is written once, by a person, and reused.
 *
 * Jev's reading is cached on the quote with a hash of the text it read, so it
 * is asked again only when a new message arrives or a reply is pasted in.
 */

import { db } from '@/lib/db';
import { askJev } from '@/lib/jev';
import { phoneKey } from '@/lib/phone';
import { getSettings } from '@/lib/settings';
import { money } from '@/data/catalogue';
import { decideFollowup, followupQuestions, type FollowupAction, type Verdict } from '@/data/followup';
import { lagosToday, quoteTotals } from '@/data/admin-store';
import { findQuote } from '@/lib/quotes';

type Row = Record<string, unknown>;
const str = (value: unknown, fallback = '') => (typeof value === 'string' ? value : fallback);
const num = (value: unknown) => (typeof value === 'number' ? value : Number(value ?? 0) || 0);

export type FollowupItem = {
  id: string;
  reference: string;
  customerName: string;
  phone: string;
  title: string;
  totalMinor: number;
  validUntil: string;
  expired: boolean;
  daysSinceSent: number;
  chaseCount: number;
  lastChased: string;
  note: string;
  verdict: Verdict & { by: 'jev' | 'rule' };
  /** What was read, so the shop can check Jev against the words themselves. */
  said: string;
  /** Ready to send: WhatsApp opens with this typed. Empty when the right move is not a chase. */
  message: string;
};

const MAX_TEXT = 3000;

/** The customer's words, oldest first, labelled so Jev can tell who said what. */
async function conversationFor(quote: Row): Promise<{ text: string; fromCustomer: boolean }> {
  const sql = db();
  const lines: string[] = [];
  let fromCustomer = false;

  if (typeof quote.enquiry_id === 'string') {
    const [enquiry] = await sql`select message, transcript from enquiries where id = ${quote.enquiry_id}` as Row[];
    const words = str(enquiry?.transcript) || (str(enquiry?.message) ? `Customer: ${str(enquiry?.message)}` : '');
    if (words.trim()) { lines.push(words.trim()); fromCustomer = true; }
  }

  lines.push(`Shop: Sent quote ${str(quote.reference)}${str(quote.title) ? ` for ${str(quote.title)}` : ''}.`);

  // Whatever the assistant exchanged with this number since the quote was
  // written. Empty today for most quotes, because WhatsApp is not connected.
  const key = phoneKey(str(quote.phone));
  if (key) {
    const messages = await sql`
      select m.direction, m.body from conversation_messages m
      join conversations c on c.id = m.conversation_id
      where c.phone_key = ${key} and m.created_at >= ${str(quote.created_at_raw)}::timestamptz
      order by m.created_at desc limit 12
    ` as Row[];
    for (const message of messages.reverse()) {
      if (message.direction === 'in') fromCustomer = true;
      lines.push(`${message.direction === 'in' ? 'Customer' : 'Shop'}: ${str(message.body)}`);
    }
  }

  const note = str(quote.followup_note).trim();
  if (note) { lines.push(`Customer: ${note}`); fromCustomer = true; }

  const text = lines.join('\n');
  return { text: text.length > MAX_TEXT ? text.slice(text.length - MAX_TEXT) : text, fromCustomer };
}

async function hash(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${JSON.stringify(followupQuestions)}\n${text}`));
  return Array.from(new Uint8Array(digest).slice(0, 12), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Jev's reading, from the cache when the text has not changed.
 *
 * The hash covers the questions as well as the text, so rewording a question
 * in data/followup.ts re-reads every quote rather than keeping answers to a
 * question nobody asks any more.
 */
async function readingFor(quote: Row, text: string, fromCustomer: boolean): Promise<Verdict & { by: 'jev' | 'rule' }> {
  if (!fromCustomer) {
    return {
      action: 'chase', by: 'rule', p: {},
      reasons: ['No reply on record since the quote was sent. If they answered on WhatsApp, paste what they said below.'],
    };
  }

  const key = await hash(text);
  const cached = quote.followup as { hash?: string; verdict?: Verdict } | null;
  if (cached?.hash === key && cached.verdict) return { ...cached.verdict, by: 'jev' };

  try {
    const answers = await askJev({
      feature: 'followup',
      state: {
        quote: { title: str(quote.title), sent_days_ago: num(quote.days_since_sent), price_holds_until: str(quote.valid_until) },
        messages: text,
      },
      questions: followupQuestions,
    });
    const verdict = decideFollowup(answers);
    await db()`update quotes set followup = ${JSON.stringify({ hash: key, verdict, at: new Date().toISOString() })}::jsonb
               where id = ${str(quote.id)}`;
    return { ...verdict, by: 'jev' };
  } catch (error) {
    // Not cached: the next load tries again. And not a chase: if the reader is
    // down, a person reads the words rather than the shop chasing blind.
    return {
      action: 'look', by: 'rule', p: {},
      reasons: [`Jev could not read this just now (${error instanceof Error ? error.message : 'unknown error'}). Read what they said before chasing.`],
    };
  }
}

function templateFor(action: FollowupAction, item: Pick<FollowupItem, 'customerName' | 'title' | 'totalMinor' | 'validUntil' | 'expired'>, link: string, shopName: string) {
  const name = item.customerName.split(' ')[0] || 'there';
  // The title as the shop typed it. Lower-casing it would turn "Hotel Vela"
  // into "hotel Vela" in a message to Hotel Vela.
  const what = item.title || 'your frames';
  const until = new Date(`${item.validUntil}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  if (action === 'chase' || action === 'look') {
    return item.expired
      ? `Hello ${name}, this is ${shopName}. The quote we sent for ${what} has passed its date. If you are still interested, we can confirm the price again for you.\n\n${link}`
      : `Hello ${name}, this is ${shopName}, just checking you got the quote for ${what}. It comes to ${money(item.totalMinor)}, and the price holds until ${until}. `
        + `If different sizes or fewer pieces would suit you better, I can change it.\n\n${link}`;
  }
  if (action === 'price') {
    return `Hello ${name}, thank you for telling us. If ${money(item.totalMinor)} is more than you planned for, we can do a smaller size or fewer pieces and send you a new quote. `
      + 'What budget did you have in mind?';
  }
  // reply, wait and close are not chases: the shop answers a question in its
  // own words, leaves the customer alone, or closes the quote.
  return '';
}

export async function followups(origin: string): Promise<FollowupItem[]> {
  const sql = db();
  const rows = await sql`
    select q.id, q.reference, q.token, q.enquiry_id, q.customer_name, q.phone, q.title, q.rooms, q.delivery_minor,
           q.deposit_pct, q.chase_count, q.followup, q.followup_note,
           to_char(q.valid_until, 'YYYY-MM-DD') as valid_until,
           q.created_at::text as created_at_raw,
           floor(extract(epoch from now() - q.sent_at) / 86400)::int as days_since_sent,
           coalesce(to_char(q.last_chased_at at time zone 'Africa/Lagos', 'YYYY-MM-DD'), '') as last_chased
    from quotes q
    where q.status = 'sent'
      and q.sent_at <= now() - interval '48 hours'
      and (q.last_chased_at is null or q.last_chased_at <= now() - interval '72 hours')
      and (q.snoozed_until is null or q.snoozed_until <= now())
      and q.chase_count < 3
      and q.valid_until >= current_date - 14
    order by q.valid_until, q.sent_at
    limit 30
  ` as Row[];
  if (!rows.length) return [];

  const { business } = await getSettings();
  const today = lagosToday();

  return Promise.all(rows.map(async (row) => {
    const quote = await findQuote(str(row.id));
    const totalMinor = quote ? quoteTotals(quote).total : 0;
    const { text, fromCustomer } = await conversationFor(row);
    const verdict = await readingFor(row, text, fromCustomer);
    const item = {
      customerName: str(row.customer_name),
      title: str(row.title),
      totalMinor,
      validUntil: str(row.valid_until),
      expired: str(row.valid_until) < today,
    };

    const chaseCount = num(row.chase_count);
    if (verdict.action === 'chase' && chaseCount >= 2) {
      verdict.reasons = [...verdict.reasons, 'Chased twice already with no answer. One last message, then let it go.'];
    }

    return {
      id: str(row.id),
      reference: str(row.reference),
      phone: str(row.phone),
      daysSinceSent: num(row.days_since_sent),
      chaseCount,
      lastChased: str(row.last_chased),
      note: str(row.followup_note),
      said: fromCustomer ? text : '',
      verdict,
      message: templateFor(verdict.action, item, `${origin}/quote#t=${str(row.token)}`, business.name),
      ...item,
    };
  }));
}

/** The shop sent a chase. Counted, and the quote rests for three days. */
export async function markChased(id: string) {
  await db()`update quotes set chase_count = chase_count + 1, last_chased_at = now(), updated_at = now()
             where id = ${id} and status = 'sent'`;
}

/** "Leave it for now": off the list for a week, then back if still unanswered. */
export async function snooze(id: string, days = 7) {
  await db()`update quotes set snoozed_until = now() + make_interval(days => ${days}), updated_at = now() where id = ${id}`;
}

/** What the customer last said, pasted from WhatsApp. The next load reads it. */
export async function setNote(id: string, note: string) {
  await db()`update quotes set followup_note = ${note.trim().slice(0, 1500)}, updated_at = now() where id = ${id}`;
}
