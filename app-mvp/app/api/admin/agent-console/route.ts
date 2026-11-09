import { AI_ENABLED, aiOff } from '@/lib/features';
import { body, caught, fail, json, text } from '@/lib/api';
import { handleMessage } from '@/lib/agent';
import { listConversations, recentTurns, recordMessage, setHandledBy } from '@/lib/conversations';
import { signedIn } from '@/lib/session';
import { readDataUrl } from '@/lib/fit';
import { sendText, whatsappConfigured } from '@/lib/whatsapp';
import { db } from '@/lib/db';

/** The number behind a conversation, for sending a staff reply to it. */
async function conversationPhone(conversationId: string): Promise<string | null> {
  const sql = db();
  const rows = await sql`select phone_key from conversations where id = ${conversationId}` as Array<Record<string, unknown>>;
  return rows.length && typeof rows[0].phone_key === 'string' ? rows[0].phone_key : null;
}

/**
 * The agent, without Meta.
 *
 * WHY THIS EXISTS. Nothing about the WhatsApp agent can be tested until a
 * Business account is verified and a phone number is committed, and that is a
 * decision Ope has not been asked to make. This feeds a message through the
 * IDENTICAL pipeline: same conversation state, same tools, same idempotency,
 * same model. The only thing it does not do is hand the reply to Meta.
 *
 * So the agent can be judged, corrected and shown to a client today, and
 * connecting WhatsApp later is a config change rather than the first time
 * anyone finds out whether it works.
 *
 * BEHIND THE ADMIN PASSCODE. It runs the agent and therefore spends money, and
 * it can act as any phone number, which is exactly the thing that must not be
 * available to the public. proxy.ts already gates /api/admin.
 */

export async function POST(request: Request) {
  if (!AI_ENABLED) return aiOff();
  try {
    if (!await signedIn(request)) return fail('Sign in to the admin first.', 401);

    const input = await body(request);

    /**
     * A STAFF REPLY, which is a different thing from a test message.
     *
     * `phone` + `text` plays the CUSTOMER, to try the agent out.
     * `conversationId` + `staffText` speaks AS THE SHOP, which is what the
     * inbox needs once a person has taken a conversation over. Without it,
     * "take over" would mark the conversation and then offer no way to say
     * anything, which is worse than not offering it.
     *
     * It reaches the customer only when WhatsApp is configured. Until then it
     * is recorded so the transcript is complete and the handover is real from
     * the shop's side.
     */
    const conversationId = text(input.conversationId, 64);
    const staffText = text(input.staffText, 1000);

    if (conversationId && staffText) {
      await recordMessage(conversationId, 'out', staffText);

      let delivered = false;
      if (whatsappConfigured()) {
        const phoneKey = await conversationPhone(conversationId);
        if (phoneKey) delivered = await sendText(`234${phoneKey}`, staffText);
      }

      return json({
        sent: true,
        delivered,
        note: delivered ? null : 'Recorded. WhatsApp is not connected, so it has not been delivered.',
        turns: await recentTurns(conversationId, 50),
      });
    }

    const phone = text(input.phone, 24);
    const message = text(input.text, 1000);

    if (!phone) return fail('Which number is this pretending to be?');
    if (!message) return fail('Say something.');

    const reply = await handleMessage({
      phone,
      text: message,
      channel: 'console',
      // Lets the photograph path be exercised without a Meta account: paste a
      // data URL and it takes the same route an inbound WhatsApp image takes.
      image: readDataUrl(input.image) ?? undefined,
      // No external id: the console is for trying the same thing repeatedly,
      // and deduping identical test messages would make it useless.
    });

    if (!reply) {
      return json({ reply: null, note: 'Nothing sent. A person has taken this conversation over, or the assistant is switched off in Settings.' });
    }

    return json({
      reply: reply.text,
      conversationId: reply.conversationId,
      // Shown in the console so it is obvious WHY the agent answered as it did.
      // A wrong answer with the right tool call is a prompt problem; a wrong
      // answer with no tool call is a routing problem.
      usedTools: reply.usedTools,
      image: reply.image ?? null,
      turns: await recentTurns(reply.conversationId, 20),
    });
  } catch (error) {
    return caught('agent-console', error);
  }
}

/** The staff inbox: who is talking, and to whom. */
export async function GET(request: Request) {
  if (!AI_ENABLED) return aiOff();
  try {
    if (!await signedIn(request)) return fail('Sign in to the admin first.', 401);

    const url = new URL(request.url);
    const id = url.searchParams.get('id');
    if (id) return json({ turns: await recentTurns(id, 50) });

    return json({ conversations: await listConversations() });
  } catch (error) {
    return caught('agent-console', error);
  }
}

/** Take a conversation over, or hand it back to the agent. */
export async function PATCH(request: Request) {
  if (!AI_ENABLED) return aiOff();
  try {
    if (!await signedIn(request)) return fail('Sign in to the admin first.', 401);

    const input = await body(request);
    const id = text(input.id, 64);
    const who = text(input.handledBy, 10);

    if (!id) return fail('Which conversation?');
    if (who !== 'agent' && who !== 'human') return fail('handledBy must be agent or human.');

    await setHandledBy(id, who);
    return json({ ok: true, handledBy: who });
  } catch (error) {
    return caught('agent-console', error);
  }
}
