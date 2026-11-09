import { AI_ENABLED, aiOff } from '@/lib/features';
import { dbError } from '@/lib/db';
import { followups, markChased, setNote, snooze } from '@/lib/followup';

/**
 * Quotes that have gone quiet. Behind the passcode, like everything under /api/admin.
 *
 *   GET                                  the quotes due a follow-up, each with Jev's reading
 *   PATCH { id, action: 'chased' }       the shop sent a chase
 *   PATCH { id, action: 'snooze' }       leave it for a week
 *   PATCH { id, action: 'note', note }   what the customer last said, pasted in
 *
 * GET may call Jev, once per quote whose conversation changed since it was
 * last read, at about $0.00004 a quote.
 */

const noStore = { 'cache-control': 'no-store' };

function failed(where: string, error: unknown) {
  console.error(`[admin/quotes/followup ${where}]`, error instanceof Error ? error.message : error);
  const { status, message } = dbError(error);
  return Response.json({ error: message }, { status });
}

export async function GET(request: Request) {
  if (!AI_ENABLED) return aiOff();
  try {
    // The link in a chase message has to open on the shop's own address,
    // whichever one this admin is being used from.
    return Response.json({ items: await followups(new URL(request.url).origin) }, { headers: noStore });
  } catch (error) { return failed('GET', error); }
}

export async function PATCH(request: Request) {
  if (!AI_ENABLED) return aiOff();
  let input: Record<string, unknown>;
  try { input = (await request.json()) as Record<string, unknown>; } catch { return Response.json({ error: 'Send a change.' }, { status: 400 }); }
  const id = typeof input.id === 'string' ? input.id.slice(0, 64) : '';
  if (!id) return Response.json({ error: 'Which quote?' }, { status: 400 });

  try {
    if (input.action === 'chased') await markChased(id);
    else if (input.action === 'snooze') await snooze(id);
    else if (input.action === 'note') await setNote(id, typeof input.note === 'string' ? input.note : '');
    else return Response.json({ error: `Unknown action: ${String(input.action)}` }, { status: 400 });
    return Response.json({ ok: true }, { headers: noStore });
  } catch (error) { return failed('PATCH', error); }
}
