import { AI_ENABLED } from '@/lib/features';
import { overview } from '@/lib/metrics';
import { dbError } from '@/lib/db';
import { complete, configured } from '@/lib/openrouter';
import { money } from '@/data/catalogue';

/**
 * The overview screen's numbers, and a sentence or two about what they mean.
 *
 * THE DIVISION OF LABOUR IS THE WHOLE POINT. Postgres computes every figure.
 * The model is handed those same figures and asked only to say what they mean
 * in plain words. The response carries both, and the screen renders each tile
 * from `metrics` and never from `note`, so a model that hallucinates a number
 * cannot put it anywhere a person would read it as fact.
 *
 * That is the same rule the wall preview follows, where the model returns
 * coordinates and the compositor draws the real piece at the real size.
 *
 * The note is best effort. If the model is unreachable, or the day's AI budget
 * is spent, the screen still shows every number and simply has no paragraph on
 * it. A back office that refuses to load because a language model is down would
 * be an absurd way to lose a morning.
 */

const naira = (minor: number) => money(minor);

function longestWait(hours: number[]) {
  if (!hours.length) return 'nobody is waiting';
  const most = Math.max(...hours);
  if (most < 24) return `${most} hour${most === 1 ? '' : 's'}`;
  const days = Math.round(most / 24);
  return `${days} day${days === 1 ? '' : 's'}`;
}

function shape(data: Awaited<ReturnType<typeof overview>>) {
  const change = data.sales.previous.totalMinor
    ? Math.round(((data.sales.current.totalMinor - data.sales.previous.totalMinor) / data.sales.previous.totalMinor) * 100)
    : null;

  // Deliberately pre-formatted. Handing the model raw kobo integers invites it
  // to do arithmetic on them, and arithmetic is the one thing it must not do
  // here. It receives figures already in naira, as words, and its only job is
  // to arrange them into sentences.
  return {
    month: data.month.label,
    soldThisMonth: naira(data.sales.current.totalMinor),
    soldLastMonth: naira(data.sales.previous.totalMinor),
    changePercent: change,
    ordersThisMonth: data.sales.current.orders,
    ordersLastMonth: data.sales.previous.orders,
    averageOrder: naira(data.sales.current.averageMinor),
    receivedThisMonth: naira(data.received.current.totalMinor),
    owedNow: naira(data.owed.totalMinor),
    owedAcrossOrders: data.owed.orders,
    oldestUnpaidDays: data.owed.oldestDays,
    lateOrders: data.late.length,
    dueInThreeDays: data.dueSoon.length,
    customersWaiting: data.waiting.length,
    // In words, because the model repeats what it is given: handed hours, it
    // wrote "the longest wait at 400 hours", which nobody says about a person.
    longestWait: longestWait(data.waiting.map((entry) => entry.hours)),
    bestSellers: data.topProducts.map((item) => `${item.name}, ${item.qty} sold, ${naira(item.revenueMinor)}`),
    channels: data.channels.map((item) => `${item.channel}: ${item.orders} orders, ${naira(item.revenueMinor)}`),
    enquiriesThisMonth: data.conversion.enquiries,
    enquiriesThatOrdered: data.conversion.ordered,
  };
}

async function note(data: Awaited<ReturnType<typeof overview>>) {
  if (!configured()) return '';

  try {
    const result = await complete({
      feature: 'overview',
      // 220 cut the third sentence off mid-clause. Three sentences of plain
      // English about money runs longer than it looks, because every figure is
      // spelled out with a currency symbol and thousands separators.
      maxTokens: 400,
      timeoutMs: 12_000,
      messages: [
        {
          role: 'system',
          content: `You write a short morning note for Ope, who owns a wall frame shop in Lagos, from figures somebody else has already calculated.

RULES
- Use ONLY the numbers given to you. Never calculate, estimate, round or invent one. If a figure is not in the data, do not mention the subject.
- Three sentences at most. Plain Nigerian business English. No jargon, no greeting, no sign off.
- Lead with whatever most deserves her attention this morning, not with whatever comes first in the data.
- Money owed and late orders matter more than good news. Say the uncomfortable thing first.
- Never give advice about pricing or discounts.
- No em dashes.`,
        },
        { role: 'user', content: JSON.stringify(shape(data)) },
      ],
    });
    const text = result.content.replace(/[—–]/g, ', ').replace(/\s+/g, ' ').trim().slice(0, 600);

    // A note that stops mid-sentence reads as a broken screen rather than a
    // short one, so anything after the last full stop is dropped. Belt and
    // braces alongside the token budget above: the cap can still be reached by
    // a model that decides to be thorough.
    const end = Math.max(text.lastIndexOf('.'), text.lastIndexOf('!'), text.lastIndexOf('?'));
    return end > 40 ? text.slice(0, end + 1) : text;
  } catch (error) {
    console.error('[overview note]', error instanceof Error ? error.message : error);
    return '';
  }
}

export async function GET(request: Request) {
  try {
    // AI off: figures only, never a model call. See lib/features.ts.
    const asked = AI_ENABLED ? new URL(request.url).searchParams.get('note') : 'no';
    const wantsNote = asked !== 'no';
    // Enquiry conversion is only queried when the AI note will use it.
    const data = await overview(new Date(), { forNote: wantsNote });

    // The note costs a model call, so a screen that only wants figures can skip
    // it. The client asks for it once on load and not on every refocus.
    //
    // `note=only` is how the screen gets it: figures first with `note=no`, then
    // the note in a second request. Asking for both in one response held every
    // number on the page behind a model call of up to twelve seconds, and the
    // numbers are the part she opened the screen for.
    if (asked === 'only') {
      return Response.json({ note: await note(data) }, { headers: { 'cache-control': 'no-store' } });
    }

    return Response.json(
      { ...data, note: wantsNote ? await note(data) : '' },
      { headers: { 'cache-control': 'no-store' } },
    );
  } catch (error) {
    console.error('[admin/overview]', error instanceof Error ? error.message : error);
    const { status, message } = dbError(error);
    return Response.json({ error: message }, { status });
  }
}
